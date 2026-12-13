-- =============================================================================
-- RAGNAROK – THE LAST STAND | Phase 6 Migration
-- Adds: announcements table, match status/kills, secure captain room RPC,
--       and Supabase Realtime publication setup.
-- =============================================================================

-- 1. Extend matches with optional status & kill counts (safe if re-run)
alter table public.matches
  add column if not exists match_order integer not null default 1,
  add column if not exists status text not null default 'scheduled'
    check (status in ('scheduled', 'live', 'completed')),
  add column if not exists squad_a_kills integer not null default 0,
  add column if not exists squad_b_kills integer not null default 0;

-- Refresh public_match_schedule view (still NEVER exposes room_id or room_password)
create or replace view public.public_match_schedule
with (security_invoker = false) as
select
  m.id,
  m.round,
  m.match_order,
  m.status,
  m.squad_a,
  sa.squad_name as squad_a_name,
  sa.squad_code as squad_a_code,
  m.squad_b,
  sb.squad_name as squad_b_name,
  sb.squad_code as squad_b_code,
  m.winner,
  sw.squad_name as winner_name,
  m.squad_a_kills,
  m.squad_b_kills,
  m.scheduled_at,
  m.stream_url
from public.matches m
left join public.squads sa on sa.id = m.squad_a
left join public.squads sb on sb.id = m.squad_b
left join public.squads sw on sw.id = m.winner
order by m.scheduled_at asc nulls last, m.match_order asc, m.created_at asc;

-- Refresh leaderboard view with kills & placeholder scoring (3 pts/win + 1 pt/kill)
create or replace view public.leaderboard
with (security_invoker = false) as
with match_results as (
  select
    m.squad_a as squad_id,
    case when m.winner is not null then 1 else 0 end as played,
    case when m.winner = m.squad_a then 1 else 0 end as won,
    case when m.winner is not null and m.winner <> m.squad_a then 1 else 0 end as lost,
    coalesce(m.squad_a_kills, 0) as kills
  from public.matches m
  where m.squad_a is not null
  union all
  select
    m.squad_b as squad_id,
    case when m.winner is not null then 1 else 0 end as played,
    case when m.winner = m.squad_b then 1 else 0 end as won,
    case when m.winner is not null and m.winner <> m.squad_b then 1 else 0 end as lost,
    coalesce(m.squad_b_kills, 0) as kills
  from public.matches m
  where m.squad_b is not null
)
select
  s.id as squad_id,
  s.squad_code,
  s.squad_name,
  coalesce(sum(mr.played), 0)::integer as matches_played,
  coalesce(sum(mr.won), 0)::integer as wins,
  coalesce(sum(mr.lost), 0)::integer as losses,
  coalesce(sum(mr.kills), 0)::integer as kills,
  (coalesce(sum(mr.won), 0) * 3 + coalesce(sum(mr.kills), 0))::integer as points
from public.squads s
left join match_results mr on mr.squad_id = s.id
where s.status = 'confirmed'
group by s.id, s.squad_code, s.squad_name
order by points desc, wins desc, kills desc, s.squad_name asc;

grant select on public.public_match_schedule to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;

-- 2. Announcements table (public read, admin write)
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  tag text not null default 'INFO' check (tag in ('INFO', 'URGENT', 'MATCH', 'RESULT')),
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.announcements enable row level security;

drop policy if exists "Public can read announcements" on public.announcements;
create policy "Public can read announcements"
  on public.announcements
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Admin full access on announcements" on public.announcements;
create policy "Admin full access on announcements"
  on public.announcements
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 3. Secure RPC for authenticated captains to read ONLY their own match room credentials
-- Matches the authenticated Supabase Auth JWT email or last-10-digit phone against
-- the confirmed squads in squad_a or squad_b.
create or replace function public.get_my_match_room_credentials()
returns table (
  match_id uuid,
  round text,
  scheduled_at timestamptz,
  squad_a_name text,
  squad_b_name text,
  room_id text,
  room_password text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_phone text;
begin
  if auth.uid() is null then
    return;
  end if;

  v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_phone := right(regexp_replace(coalesce(auth.jwt() ->> 'phone', ''), '\D', '', 'g'), 10);

  return query
  select
    m.id as match_id,
    m.round,
    m.scheduled_at,
    sa.squad_name as squad_a_name,
    sb.squad_name as squad_b_name,
    m.room_id,
    m.room_password
  from public.matches m
  left join public.squads sa on sa.id = m.squad_a
  left join public.squads sb on sb.id = m.squad_b
  where (
    (
      sa.id is not null
      and sa.status = 'confirmed'
      and (
        (v_email <> '' and lower(sa.captain_email) = v_email)
        or (v_phone <> '' and right(regexp_replace(sa.captain_phone, '\D', '', 'g'), 10) = v_phone)
      )
    )
    or (
      sb.id is not null
      and sb.status = 'confirmed'
      and (
        (v_email <> '' and lower(sb.captain_email) = v_email)
        or (v_phone <> '' and right(regexp_replace(sb.captain_phone, '\D', '', 'g'), 10) = v_phone)
      )
    )
  )
  order by m.scheduled_at asc nulls last;
end;
$$;

grant execute on function public.get_my_match_room_credentials() to authenticated;

-- 4. Enable Supabase Realtime on announcements (safe if already added)
do $$
begin
  alter publication supabase_realtime add table public.announcements;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
