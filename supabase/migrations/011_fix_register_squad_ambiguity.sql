-- 011_fix_register_squad_ambiguity.sql
-- Fixes Postgres error 42702 in the register_squad resume path:
--   column reference "squad_id" is ambiguous
-- RETURNS TABLE declares an OUT column named squad_id, so the unqualified
-- `where squad_id = v_squad_id` in the players DELETE matched both the OUT
-- variable and public.players.squad_id. Qualify the column with an alias.
--
-- Apply in Supabase Dashboard -> SQL Editor -> paste -> Run.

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
