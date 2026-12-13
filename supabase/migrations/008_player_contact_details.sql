-- =============================================================================
-- RAGNAROK – THE LAST STAND | Migration 008: Player Contact Details
-- Replaces Free Fire UID / IGN / screenshot proofs with player contact details
-- (player_name, player_phone, player_email).
-- Idempotent and safe to re-run.
-- =============================================================================

-- 1. Add new player contact columns
alter table public.players
  add column if not exists player_name text,
  add column if not exists player_phone text,
  add column if not exists player_email text;

-- 2. Stop requiring legacy ign and ff_uid columns (preserve columns and existing data)
alter table public.players
  alter column ign drop not null,
  alter column ff_uid drop not null;

-- 3. Drop the unique constraint / unique index on ff_uid safely (no guessing)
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

-- 4. Backfill player_name from legacy ign where player_name is null
update public.players
set player_name = ign
where player_name is null
  and ign is not null;

-- 5. Index player_phone for fast duplicate lookups across active squads
create index if not exists idx_players_player_phone
  on public.players (player_phone)
  where player_phone is not null;

-- 6. Enforce unique player_phone across active squads (and within the same squad)
-- A plain Postgres partial unique index on public.players cannot join public.squads
-- or public.payments or call non-immutable functions such as now(). We therefore
-- pair the btree index above with an advisory-locked trigger check.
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
                and pay.status in ('created', 'authorized', 'captured', 'paid')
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

-- 7. Update register_squad RPC keeping the exact 8-parameter signature
create or replace function public.register_squad(
  p_squad_code text,
  p_squad_name text,
  p_captain_name text,
  p_captain_phone text,
  p_captain_email text,
  p_captain_whatsapp text,
  p_players jsonb,
  p_expiry_minutes integer default 30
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
  v_expiry interval := make_interval(mins => greatest(1, coalesce(p_expiry_minutes, 30)));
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
