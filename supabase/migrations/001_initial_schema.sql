-- =============================================================================
-- RAGNAROK – THE LAST STAND | Supabase Postgres Migration (Phase 4)
-- Tables: squads, players, payments, matches, settings
-- Views: leaderboard, public_confirmed_squads, public_match_schedule
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. SETTINGS (singleton row id = 1)
-- -----------------------------------------------------------------------------
create table if not exists public.settings (
  id integer primary key default 1 check (id = 1),
  registration_open boolean not null default true,
  max_squads integer not null default 32 check (max_squads > 0),
  updated_at timestamptz not null default now()
);

insert into public.settings (id, registration_open, max_squads)
values (1, true, 32)
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- 2. SQUADS
-- -----------------------------------------------------------------------------
create table if not exists public.squads (
  id uuid primary key default gen_random_uuid(),
  squad_code text not null unique,
  squad_name text not null,
  captain_name text not null,
  captain_phone text not null,
  captain_email text not null,
  captain_whatsapp text not null,
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'confirmed', 'cancelled', 'disqualified')),
  created_at timestamptz not null default now()
);

-- Case-insensitive unique squad name
create unique index if not exists idx_squads_name_ci
  on public.squads (lower(squad_name));

-- Prevent duplicate active captain phone registrations (allows re-register only if cancelled)
create unique index if not exists idx_squads_phone_active
  on public.squads (captain_phone)
  where status <> 'cancelled';

create index if not exists idx_squads_status
  on public.squads (status);

-- -----------------------------------------------------------------------------
-- 3. PLAYERS
-- -----------------------------------------------------------------------------
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  ign text not null,
  ff_uid text not null unique,
  role text not null check (role in ('player', 'substitute')),
  created_at timestamptz not null default now()
);

create index if not exists idx_players_squad_id
  on public.players (squad_id);

-- -----------------------------------------------------------------------------
-- 4. PAYMENTS
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  amount integer not null check (amount > 0),
  status text not null default 'created'
    check (status in ('created', 'authorized', 'captured', 'paid', 'failed', 'refunded')),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_squad_id
  on public.payments (squad_id);

-- -----------------------------------------------------------------------------
-- 5. MATCHES
-- -----------------------------------------------------------------------------
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  round text not null,
  squad_a uuid references public.squads(id) on delete set null,
  squad_b uuid references public.squads(id) on delete set null,
  winner uuid references public.squads(id) on delete set null,
  scheduled_at timestamptz,
  room_id text,
  room_password text,
  stream_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_matches_scheduled_at
  on public.matches (scheduled_at asc);

-- -----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS)
-- -----------------------------------------------------------------------------
alter table public.settings enable row level security;
alter table public.squads enable row level security;
alter table public.players enable row level security;
alter table public.payments enable row level security;
alter table public.matches enable row level security;

-- Helper: checks whether authenticated JWT holds role = 'admin'
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

-- Admin-only full read/write policies across all base tables
drop policy if exists "Admin full access on settings" on public.settings;
create policy "Admin full access on settings"
  on public.settings for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin full access on squads" on public.squads;
create policy "Admin full access on squads"
  on public.squads for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin full access on players" on public.players;
create policy "Admin full access on players"
  on public.players for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin full access on payments" on public.payments;
create policy "Admin full access on payments"
  on public.payments for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin full access on matches" on public.matches;
create policy "Admin full access on matches"
  on public.matches for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 7. PUBLIC-SAFE VIEWS (never expose room_id, room_password, phones, emails)
-- -----------------------------------------------------------------------------

-- Confirmed squad names only
create or replace view public.public_confirmed_squads
with (security_invoker = false) as
select
  id,
  squad_code,
  squad_name,
  created_at
from public.squads
where status = 'confirmed'
order by created_at asc;

-- Public match schedule (excludes room_id and room_password)
create or replace view public.public_match_schedule
with (security_invoker = false) as
select
  m.id,
  m.round,
  m.squad_a,
  sa.squad_name as squad_a_name,
  m.squad_b,
  sb.squad_name as squad_b_name,
  m.winner,
  sw.squad_name as winner_name,
  m.scheduled_at,
  m.stream_url
from public.matches m
left join public.squads sa on sa.id = m.squad_a
left join public.squads sb on sb.id = m.squad_b
left join public.squads sw on sw.id = m.winner
order by m.scheduled_at asc nulls last, m.created_at asc;

-- Leaderboard computed directly from matches
create or replace view public.leaderboard
with (security_invoker = false) as
with match_results as (
  select
    m.squad_a as squad_id,
    case when m.winner is not null then 1 else 0 end as played,
    case when m.winner = m.squad_a then 1 else 0 end as won,
    case when m.winner is not null and m.winner <> m.squad_a then 1 else 0 end as lost
  from public.matches m
  where m.squad_a is not null
  union all
  select
    m.squad_b as squad_id,
    case when m.winner is not null then 1 else 0 end as played,
    case when m.winner = m.squad_b then 1 else 0 end as won,
    case when m.winner is not null and m.winner <> m.squad_b then 1 else 0 end as lost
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
  (coalesce(sum(mr.won), 0) * 3)::integer as points
from public.squads s
left join match_results mr on mr.squad_id = s.id
where s.status = 'confirmed'
group by s.id, s.squad_code, s.squad_name
order by points desc, wins desc, matches_played asc, s.squad_name asc;

-- Public registration settings (capacity & open flag only)
create or replace view public.public_settings
with (security_invoker = false) as
select
  registration_open,
  max_squads
from public.settings
where id = 1;

-- Grant read-only access on safe views to public (anon + authenticated)
grant select on public.public_confirmed_squads to anon, authenticated;
grant select on public.public_match_schedule to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
grant select on public.public_settings to anon, authenticated;
