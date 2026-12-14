-- =============================================================================
-- RAGNAROK – THE LAST STAND | Complete Single-Run Supabase Setup Script
-- Paste into Supabase Dashboard -> SQL Editor -> New Query -> Run
-- Safe to run on an empty database (and idempotent if re-run).
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. SETTINGS (singleton row id = 1)
-- -----------------------------------------------------------------------------
create table if not exists public.settings (
  id integer primary key default 1 check (id = 1),
  registration_open boolean not null default true,
  max_squads integer not null default 32 check (max_squads > 0),
  stream_url text,
  use_manual_payment boolean not null default false,
  registration_deadline timestamptz,
  tournament_start_at timestamptz,
  match_timings text,
  updated_at timestamptz not null default now()
);

alter table public.settings
  add column if not exists stream_url text,
  add column if not exists use_manual_payment boolean not null default false,
  add column if not exists registration_deadline timestamptz,
  add column if not exists tournament_start_at timestamptz,
  add column if not exists match_timings text;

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
  admin_notes text,
  captain_auth_user_id uuid,
  expires_at timestamptz not null default (now() + interval '48 hours'),
  manual_payment_claimed_at timestamptz,
  manual_payment_status text not null default 'none'
    check (manual_payment_status in ('none', 'under_review', 'rejected', 'confirmed')),
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.squads
  add column if not exists admin_notes text,
  add column if not exists captain_auth_user_id uuid,
  add column if not exists expires_at timestamptz not null default (now() + interval '48 hours'),
  add column if not exists manual_payment_claimed_at timestamptz,
  add column if not exists manual_payment_status text not null default 'none',
  add column if not exists is_test boolean not null default false;

alter table public.squads
  alter column expires_at set default (now() + interval '48 hours');

create index if not exists idx_squads_code
  on public.squads (squad_code);

create index if not exists idx_squads_pending_expiry
  on public.squads (expires_at)
  where status = 'pending_payment';

create unique index if not exists idx_squads_name_ci
  on public.squads (lower(squad_name));

create unique index if not exists idx_squads_phone_active
  on public.squads (captain_phone)
  where status <> 'cancelled';

create unique index if not exists idx_squads_email_active
  on public.squads (lower(captain_email))
  where status in ('pending_payment', 'confirmed');

create index if not exists idx_squads_status
  on public.squads (status);

-- -----------------------------------------------------------------------------
-- 3. PLAYERS (depends on squads)
-- -----------------------------------------------------------------------------
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  player_name text,
  player_phone text,
  player_email text,
  ign text,
  ff_uid text,
  role text not null check (role in ('player', 'substitute')),
  proof_url text,
  verified boolean not null default false,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.players
  add column if not exists player_name text,
  add column if not exists player_phone text,
  add column if not exists player_email text,
  add column if not exists proof_url text,
  add column if not exists verified boolean not null default false,
  add column if not exists is_test boolean not null default false;

alter table public.players
  alter column ign drop not null,
  alter column ff_uid drop not null;

alter table public.players
  drop constraint if exists players_ff_uid_key;

drop index if exists public.idx_players_ff_uid_unique;

do $$
declare
  v_con record;
  v_idx record;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'players'
      and c.contype = 'u'
      and array_length(c.conkey, 1) = 1
      and exists (
        select 1
        from pg_attribute a
        where a.attrelid = t.oid
          and a.attnum = c.conkey[1]
          and a.attname = 'ff_uid'
      )
  loop
    execute format('alter table public.players drop constraint if exists %I', v_con.conname);
  end loop;

  for v_idx in
    select i.relname as idxname
    from pg_index ix
    join pg_class t on t.oid = ix.indrelid
    join pg_class i on i.oid = ix.indexrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'players'
      and ix.indisunique = true
      and ix.indisprimary = false
      and ix.indnkeyatts = 1
      and exists (
        select 1
        from pg_attribute a
        where a.attrelid = t.oid
          and a.attnum = any(ix.indkey::int2[])
          and a.attname = 'ff_uid'
      )
  loop
    execute format('drop index if exists public.%I', v_idx.idxname);
  end loop;
end $$;

update public.players
set player_name = ign
where player_name is null
  and ign is not null;

create index if not exists idx_players_player_phone
  on public.players (player_phone)
  where player_phone is not null;

create index if not exists idx_players_squad_id
  on public.players (squad_id);

-- -----------------------------------------------------------------------------
-- 4. PAYMENTS (depends on squads)
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  squad_id uuid not null references public.squads(id) on delete cascade,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  utr text,
  payer_note text,
  payment_method text not null default 'upi_qr',
  amount integer not null check (amount > 0),
  amount_received integer,
  status text not null default 'submitted'
    check (status in ('created', 'authorized', 'captured', 'paid', 'failed', 'refunded', 'submitted', 'rejected')),
  submitted_at timestamptz,
  verified_at timestamptz,
  confirmed_by text,
  confirmed_at timestamptz,
  reject_reason text,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.payments
  add column if not exists utr text,
  add column if not exists payer_note text,
  add column if not exists payment_method text not null default 'upi_qr',
  add column if not exists amount_received integer,
  add column if not exists submitted_at timestamptz,
  add column if not exists confirmed_by text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists reject_reason text,
  add column if not exists is_test boolean not null default false;

alter table public.payments
  alter column razorpay_order_id drop not null,
  alter column razorpay_payment_id drop not null;

do $$
declare
  v_con record;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'payments'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%status%'
      and pg_get_constraintdef(c.oid) ilike '%created%'
  loop
    execute format('alter table public.payments drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.payments
  add constraint payments_status_check
  check (status in ('created', 'authorized', 'captured', 'paid', 'failed', 'refunded', 'submitted', 'rejected'));

create unique index if not exists idx_payments_utr_unique
  on public.payments (lower(utr))
  where utr is not null;

create index if not exists idx_payments_squad_id
  on public.payments (squad_id);

-- -----------------------------------------------------------------------------
-- 4B. ORPHAN PAYMENTS (recovery table when verified payment arrives after squad removal or capacity full)
-- -----------------------------------------------------------------------------
create table if not exists public.orphan_payments (
  id uuid primary key default gen_random_uuid(),
  razorpay_order_id text,
  razorpay_payment_id text not null unique,
  amount integer not null check (amount > 0),
  currency text not null default 'INR',
  source text not null default 'upi_qr'
    check (source in ('checkout', 'webhook', 'payment_page', 'upi_qr')),
  reason text not null default 'squad_missing',
  squad_code text,
  squad_id uuid,
  payer_email text,
  payer_phone text,
  raw_notes jsonb,
  resolved boolean not null default false,
  resolution_note text,
  resolved_at timestamptz,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.orphan_payments
  add column if not exists is_test boolean not null default false;

do $$
declare
  v_con record;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'orphan_payments'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%source%'
  loop
    execute format('alter table public.orphan_payments drop constraint if exists %I', v_con.conname);
  end loop;
end $$;

alter table public.orphan_payments
  add constraint orphan_payments_source_check
  check (source in ('checkout', 'webhook', 'payment_page', 'upi_qr'));

create index if not exists idx_orphan_payments_unresolved
  on public.orphan_payments (resolved, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. MATCHES (depends on squads)
-- -----------------------------------------------------------------------------
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  round text not null,
  match_order integer not null default 1,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'live', 'completed')),
  squad_a uuid references public.squads(id) on delete set null,
  squad_b uuid references public.squads(id) on delete set null,
  winner uuid references public.squads(id) on delete set null,
  squad_a_kills integer not null default 0,
  squad_b_kills integer not null default 0,
  scheduled_at timestamptz,
  room_id text,
  room_password text,
  stream_url text,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.matches
  add column if not exists match_order integer not null default 1,
  add column if not exists status text not null default 'scheduled',
  add column if not exists squad_a_kills integer not null default 0,
  add column if not exists squad_b_kills integer not null default 0,
  add column if not exists is_test boolean not null default false;

create index if not exists idx_matches_scheduled_at
  on public.matches (scheduled_at asc);

-- -----------------------------------------------------------------------------
-- 6. ANNOUNCEMENTS
-- -----------------------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  tag text not null default 'INFO' check (tag in ('INFO', 'URGENT', 'MATCH', 'RESULT')),
  pinned boolean not null default false,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.announcements
  add column if not exists is_test boolean not null default false;

-- -----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) ON EVERY TABLE
-- -----------------------------------------------------------------------------
alter table public.settings enable row level security;
alter table public.squads enable row level security;
alter table public.players enable row level security;
alter table public.payments enable row level security;
alter table public.orphan_payments enable row level security;
alter table public.matches enable row level security;
alter table public.announcements enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

-- Revoke direct anon privileges on sensitive base tables (defense-in-depth)
revoke all on public.squads from anon;
revoke all on public.players from anon;
revoke all on public.payments from anon;
revoke all on public.orphan_payments from anon;
revoke all on public.matches from anon;

-- Public read-only access to non-sensitive tournament settings (registration_open, max_squads, stream_url)
grant select on public.settings to anon, authenticated;

drop policy if exists "Public can read settings" on public.settings;
create policy "Public can read settings"
  on public.settings for select to anon, authenticated
  using (true);

-- Admin full-access policies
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

drop policy if exists "Admin full access on orphan_payments" on public.orphan_payments;
create policy "Admin full access on orphan_payments"
  on public.orphan_payments for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admin full access on matches" on public.matches;
create policy "Admin full access on matches"
  on public.matches for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Public can read announcements; only admins can create/edit/delete
drop policy if exists "Public can read announcements" on public.announcements;
create policy "Public can read announcements"
  on public.announcements for select to anon, authenticated
  using (true);

drop policy if exists "Admin full access on announcements" on public.announcements;
create policy "Admin full access on announcements"
  on public.announcements for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 8. PUBLIC-SAFE VIEWS (never expose room_id, room_password, phones, emails)
-- -----------------------------------------------------------------------------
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

create or replace view public.public_settings
with (security_invoker = false) as
select
  registration_open,
  max_squads,
  stream_url,
  registration_deadline,
  tournament_start_at,
  match_timings
from public.settings
where id = 1;

grant select on public.public_confirmed_squads to anon, authenticated;
grant select on public.public_match_schedule to anon, authenticated;
grant select on public.leaderboard to anon, authenticated;
grant select on public.public_settings to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9. CAPTAIN-ONLY MATCH ROOM CREDENTIALS RPC
-- -----------------------------------------------------------------------------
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
  v_raw_squad_id text;
  v_squad_id uuid;
begin
  if auth.uid() is null then
    return;
  end if;

  -- Strictly read server-managed app_metadata.squad_id (tamper-proof; never user_metadata)
  v_raw_squad_id := nullif(trim(coalesce(auth.jwt() -> 'app_metadata' ->> 'squad_id', '')), '');
  if v_raw_squad_id is null then
    return;
  end if;

  begin
    v_squad_id := v_raw_squad_id::uuid;
  exception
    when invalid_text_representation then
      return;
  end;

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
  where (sa.id = v_squad_id and sa.status = 'confirmed')
     or (sb.id = v_squad_id and sb.status = 'confirmed')
  order by m.scheduled_at asc nulls last;
end;
$$;

revoke execute on function public.get_my_match_room_credentials() from public, anon;
grant execute on function public.get_my_match_room_credentials() to authenticated;

-- -----------------------------------------------------------------------------
-- 9B. CLEANUP EXPIRED PENDING SQUADS + ATOMIC REGISTER / RESUME RPC
-- -----------------------------------------------------------------------------
create or replace function public.is_squad_active(p_squad_id uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.squads sq
    where sq.id = p_squad_id
      and (
        sq.status = 'confirmed'
        or (
          sq.status = 'pending_payment'
          and (
            sq.expires_at >= now()
            or sq.manual_payment_claimed_at is not null
            or coalesce(sq.manual_payment_status, 'none') = 'under_review'
            or exists (
              select 1
              from public.payments pay
              where pay.squad_id = sq.id
                and pay.status in ('created', 'authorized', 'captured', 'paid', 'submitted')
            )
          )
        )
      )
  );
$$;

revoke execute on function public.is_squad_active(uuid)
  from public, anon, authenticated;
grant execute on function public.is_squad_active(uuid)
  to service_role;

create or replace function public.enforce_unique_active_player_phone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
  v_conflict_squad_id uuid;
begin
  v_phone := nullif(trim(coalesce(new.player_phone, '')), '');
  if v_phone is null then
    return new;
  end if;

  if not public.is_squad_active(new.squad_id) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('player_phone:' || v_phone));

  select p.squad_id
  into v_conflict_squad_id
  from public.players p
  where p.player_phone = v_phone
    and p.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid)
    and public.is_squad_active(p.squad_id)
  limit 1;

  if v_conflict_squad_id is not null then
    raise exception 'DUPLICATE_PLAYER_MOBILE:%', v_phone
      using errcode = '23505';
  end if;

  return new;
end;
$$;

revoke execute on function public.enforce_unique_active_player_phone()
  from public, anon, authenticated;
grant execute on function public.enforce_unique_active_player_phone()
  to service_role;

drop trigger if exists trg_players_unique_active_phone on public.players;
create trigger trg_players_unique_active_phone
  before insert or update of player_phone, squad_id on public.players
  for each row
  execute function public.enforce_unique_active_player_phone();

create or replace function public.enforce_squad_reactivation_player_phones()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text;
begin
  if new.status not in ('pending_payment', 'confirmed') then
    return new;
  end if;
  if old.status in ('pending_payment', 'confirmed') then
    return new;
  end if;

  for v_phone in
    select p.player_phone
    from public.players p
    where p.squad_id = new.id
      and nullif(trim(coalesce(p.player_phone, '')), '') is not null
  loop
    perform pg_advisory_xact_lock(hashtext('player_phone:' || v_phone));
    if exists (
      select 1
      from public.players p2
      where p2.player_phone = v_phone
        and p2.squad_id <> new.id
        and public.is_squad_active(p2.squad_id)
    ) then
      raise exception 'DUPLICATE_PLAYER_MOBILE:%', v_phone
        using errcode = '23505';
    end if;
  end loop;

  return new;
end;
$$;

revoke execute on function public.enforce_squad_reactivation_player_phones()
  from public, anon, authenticated;
grant execute on function public.enforce_squad_reactivation_player_phones()
  to service_role;

drop trigger if exists trg_squads_reactivation_player_phones on public.squads;
create trigger trg_squads_reactivation_player_phones
  before update of status on public.squads
  for each row
  execute function public.enforce_squad_reactivation_player_phones();

create or replace function public.cleanup_expired_pending_squads()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  -- Cascades to players and failed/refunded payments; NEVER touches squads with
  -- any created/authorized/captured/paid/submitted payment row or claimed manual review
  delete from public.squads s
  where s.status = 'pending_payment'
    and s.expires_at < now()
    and s.manual_payment_claimed_at is null
    and coalesce(s.manual_payment_status, 'none') <> 'under_review'
    and not exists (
      select 1
      from public.payments p
      where p.squad_id = s.id
        and p.status in ('created', 'authorized', 'captured', 'paid', 'submitted')
    );

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.cleanup_expired_pending_squads()
  from public, anon, authenticated;
grant execute on function public.cleanup_expired_pending_squads()
  to service_role;

create or replace function public.register_squad(
  p_squad_code text,
  p_squad_name text,
  p_captain_name text,
  p_captain_phone text,
  p_captain_email text,
  p_captain_whatsapp text,
  p_players jsonb,
  p_expiry_minutes integer default 2880
)
returns table (
  squad_id uuid,
  squad_code text,
  status text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reg_open boolean;
  v_max_squads integer;
  v_confirmed_count integer;
  v_squad_id uuid;
  v_squad_code text;
  v_dup_mobile text;
  v_expiry interval := make_interval(mins => greatest(1, coalesce(p_expiry_minutes, 2880)));
begin
  -- 0. Release expired pending_payment squads (> 30 min) before checking duplicates
  perform public.cleanup_expired_pending_squads();

  -- 1. Check tournament settings (ensure default row exists if missing)
  insert into public.settings (id, registration_open, max_squads)
  values (1, true, 32)
  on conflict (id) do nothing;

  select s.registration_open, s.max_squads
  into v_reg_open, v_max_squads
  from public.settings s
  where s.id = 1
  for share;

  if not coalesce(v_reg_open, true) then
    raise exception 'REGISTRATION_PAUSED';
  end if;

  -- Pending squads do NOT count toward max_squads; only confirmed squads do
  select count(*) into v_confirmed_count
  from public.squads sq
  where sq.status = 'confirmed';

  if v_confirmed_count >= coalesce(v_max_squads, 32) then
    raise exception 'CAPACITY_FULL';
  end if;

  -- Reject duplicate player mobile inside the same submitted squad
  select m.mobile into v_dup_mobile
  from (
    select
      case
        when length(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')) = 12
          and regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g') like '91%'
        then substr(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g'), 3)
        else regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')
      end as mobile
    from jsonb_array_elements(p_players) as elem
  ) m
  where m.mobile <> ''
  group by m.mobile
  having count(*) > 1
  limit 1;

  if v_dup_mobile is not null then
    raise exception 'DUPLICATE_PLAYER_MOBILE:%', v_dup_mobile;
  end if;

  -- 2. Resume check: same captain phone + same squad name with active pending_payment
  select sq.id, sq.squad_code
  into v_squad_id, v_squad_code
  from public.squads sq
  where sq.status = 'pending_payment'
    and sq.expires_at >= now()
    and sq.captain_phone = p_captain_phone
    and lower(sq.squad_name) = lower(p_squad_name)
  limit 1
  for update;

  if v_squad_id is not null then
    -- Ensure submitted email doesn't belong to a DIFFERENT non-expired pending/confirmed squad
    if exists (
      select 1 from public.squads sq
      where sq.id <> v_squad_id
        and lower(sq.captain_email) = lower(p_captain_email)
        and (
          sq.status = 'confirmed'
          or (sq.status = 'pending_payment' and sq.expires_at >= now())
        )
    ) then
      raise exception 'DUPLICATE_EMAIL';
    end if;

    -- Ensure none of the submitted player mobiles belong to a DIFFERENT active squad
    select p.player_phone into v_dup_mobile
    from public.players p
    where p.squad_id <> v_squad_id
      and public.is_squad_active(p.squad_id)
      and p.player_phone in (
        select
          case
            when length(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')) = 12
              and regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g') like '91%'
            then substr(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g'), 3)
            else regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')
          end
        from jsonb_array_elements(p_players) as elem
      )
    limit 1;

    if v_dup_mobile is not null then
      raise exception 'DUPLICATE_PLAYER_MOBILE:%', v_dup_mobile;
    end if;

    update public.squads
    set
      captain_name = p_captain_name,
      captain_email = p_captain_email,
      captain_whatsapp = p_captain_whatsapp,
      expires_at = greatest(expires_at, now() + v_expiry)
    where id = v_squad_id;

    delete from public.players p where p.squad_id = v_squad_id;

    insert into public.players (squad_id, player_name, player_phone, player_email, role)
    select
      v_squad_id,
      trim(elem ->> 'name'),
      case
        when length(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')) = 12
          and regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g') like '91%'
        then substr(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g'), 3)
        else regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')
      end,
      lower(trim(elem ->> 'email')),
      elem ->> 'role'
    from jsonb_array_elements(p_players) as elem;

    return query
    select v_squad_id, v_squad_code, 'pending_payment'::text;
    return;
  end if;

  -- 3. Check duplicate squad name (case-insensitive)
  if exists (
    select 1 from public.squads sq
    where lower(sq.squad_name) = lower(p_squad_name)
  ) then
    raise exception 'DUPLICATE_SQUAD_NAME';
  end if;

  -- 4. Check duplicate active captain phone
  if exists (
    select 1 from public.squads sq
    where sq.captain_phone = p_captain_phone
      and sq.status <> 'cancelled'
  ) then
    raise exception 'DUPLICATE_PHONE';
  end if;

  -- 4B. Check duplicate captain email across non-expired pending_payment + confirmed squads
  if exists (
    select 1 from public.squads sq
    where lower(sq.captain_email) = lower(p_captain_email)
      and (
        sq.status = 'confirmed'
        or (sq.status = 'pending_payment' and sq.expires_at >= now())
      )
  ) then
    raise exception 'DUPLICATE_EMAIL';
  end if;

  -- 5. Check duplicate player mobile across active squads
  select p.player_phone into v_dup_mobile
  from public.players p
  where public.is_squad_active(p.squad_id)
    and p.player_phone in (
      select
        case
          when length(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')) = 12
            and regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g') like '91%'
          then substr(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g'), 3)
          else regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')
        end
      from jsonb_array_elements(p_players) as elem
    )
  limit 1;

  if v_dup_mobile is not null then
    raise exception 'DUPLICATE_PLAYER_MOBILE:%', v_dup_mobile;
  end if;

  -- 6. Atomic insert into squads + players (30-minute expiry window)
  insert into public.squads (
    squad_code,
    squad_name,
    captain_name,
    captain_phone,
    captain_email,
    captain_whatsapp,
    status,
    expires_at
  )
  values (
    p_squad_code,
    p_squad_name,
    p_captain_name,
    p_captain_phone,
    p_captain_email,
    p_captain_whatsapp,
    'pending_payment',
    now() + v_expiry
  )
  returning id into v_squad_id;

  insert into public.players (squad_id, player_name, player_phone, player_email, role)
  select
    v_squad_id,
    trim(elem ->> 'name'),
    case
      when length(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')) = 12
        and regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g') like '91%'
      then substr(regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g'), 3)
      else regexp_replace(coalesce(elem ->> 'mobile', ''), '\D', '', 'g')
    end,
    lower(trim(elem ->> 'email')),
    elem ->> 'role'
  from jsonb_array_elements(p_players) as elem;

  return query
  select v_squad_id, p_squad_code, 'pending_payment'::text;
end;
$$;

revoke execute on function public.register_squad(text, text, text, text, text, text, jsonb, integer)
  from public, anon, authenticated;
grant execute on function public.register_squad(text, text, text, text, text, text, jsonb, integer)
  to service_role;

create or replace function public.confirm_squad_with_capacity(
  p_squad_id uuid,
  p_order_id text,
  p_payment_id text,
  p_payment_row_id uuid default null,
  p_candidate_codes text[] default array[]::text[]
)
returns table (
  outcome text,
  squad_id uuid,
  squad_code text,
  squad_name text,
  confirmed_count integer,
  max_squads integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max_squads integer;
  v_confirmed_count integer;
  v_sq record;
  v_pay_id uuid;
  v_pay_amount integer;
  v_new_code text;
  v_cand text;
begin
  perform pg_advisory_xact_lock(hashtext('ragnarok_confirm_slot'));

  insert into public.settings (id, registration_open, max_squads)
  values (1, true, 32)
  on conflict (id) do nothing;

  select coalesce(s.max_squads, 32)
  into v_max_squads
  from public.settings s
  where s.id = 1
  for update;

  if p_payment_row_id is not null then
    select p.id, p.amount
    into v_pay_id, v_pay_amount
    from public.payments p
    where p.id = p_payment_row_id
    for update;
  else
    select p.id, p.amount
    into v_pay_id, v_pay_amount
    from public.payments p
    where p.razorpay_order_id = p_order_id
    for update;
  end if;

  if v_pay_id is null then
    return query select 'order_missing'::text, p_squad_id, null::text, null::text, 0, v_max_squads;
    return;
  end if;

  if v_pay_amount <> 14900 then
    raise exception 'UNEXPECTED_AMOUNT:%', v_pay_amount;
  end if;

  select sq.id, sq.squad_code, sq.squad_name, sq.status
  into v_sq
  from public.squads sq
  where sq.id = p_squad_id
  for update;

  if not found then
    return query select 'squad_missing'::text, p_squad_id, null::text, null::text, 0, v_max_squads;
    return;
  end if;

  select count(*)::integer
  into v_confirmed_count
  from public.squads sq
  where sq.status = 'confirmed';

  update public.payments
  set
    razorpay_payment_id = coalesce(razorpay_payment_id, p_payment_id),
    status = 'paid',
    verified_at = coalesce(verified_at, now())
  where id = v_pay_id;

  if v_sq.status = 'confirmed' then
    return query select 'already_confirmed'::text, v_sq.id, v_sq.squad_code, v_sq.squad_name, v_confirmed_count, v_max_squads;
    return;
  end if;

  if v_sq.status <> 'pending_payment' then
    return query select 'invalid_status'::text, v_sq.id, v_sq.squad_code, v_sq.squad_name, v_confirmed_count, v_max_squads;
    return;
  end if;

  if v_confirmed_count >= v_max_squads then
    return query select 'no_slot'::text, v_sq.id, v_sq.squad_code, v_sq.squad_name, v_confirmed_count, v_max_squads;
    return;
  end if;

  if v_sq.squad_code like 'RGN-%' then
    update public.squads
    set status = 'confirmed'
    where id = v_sq.id;
    v_new_code := v_sq.squad_code;
  else
    foreach v_cand in array p_candidate_codes loop
      begin
        update public.squads
        set
          status = 'confirmed',
          squad_code = v_cand
        where id = v_sq.id;
        v_new_code := v_cand;
        exit;
      exception
        when unique_violation then
          v_new_code := null;
      end;
    end loop;

    if v_new_code is null then
      v_new_code := 'RGN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
      update public.squads
      set
        status = 'confirmed',
        squad_code = v_new_code
      where id = v_sq.id;
    end if;
  end if;

  return query
  select
    'confirmed'::text,
    v_sq.id,
    v_new_code,
    v_sq.squad_name,
    v_confirmed_count + 1,
    v_max_squads;
end;
$$;

revoke execute on function public.confirm_squad_with_capacity(uuid, text, text, uuid, text[])
  from public, anon, authenticated;
grant execute on function public.confirm_squad_with_capacity(uuid, text, text, uuid, text[])
  to service_role;

-- -----------------------------------------------------------------------------
-- 10. PRIVATE STORAGE BUCKET "player-proofs" & RLS POLICIES
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'player-proofs',
  'player-proofs',
  false,
  3145728,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Admin read player proofs" on storage.objects;
create policy "Admin read player proofs"
  on storage.objects for select to authenticated
  using (bucket_id = 'player-proofs' and public.is_admin());

drop policy if exists "Admin manage player proofs" on storage.objects;
create policy "Admin manage player proofs"
  on storage.objects for all to authenticated
  using (bucket_id = 'player-proofs' and public.is_admin())
  with check (bucket_id = 'player-proofs' and public.is_admin());

-- -----------------------------------------------------------------------------
-- 11. SERVICE ROLE API GRANTS
-- -----------------------------------------------------------------------------
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- -----------------------------------------------------------------------------
-- 12. REALTIME PUBLICATION
-- -----------------------------------------------------------------------------
do $$
begin
  alter publication supabase_realtime add table public.announcements;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
