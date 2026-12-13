-- =============================================================================
-- RAGNAROK – THE LAST STAND | Manual Payment Page Fallback Migration
-- Adds settings.use_manual_payment (default false), manual payment claim
-- tracking on squads, 48-hour expiry support in register_squad, and protection
-- against auto-deleting squads that claimed "I've paid".
-- =============================================================================

alter table public.settings
  add column if not exists use_manual_payment boolean not null default false;

alter table public.squads
  add column if not exists manual_payment_claimed_at timestamptz,
  add column if not exists manual_payment_status text not null default 'none'
    check (manual_payment_status in ('none', 'under_review', 'rejected', 'confirmed'));

create index if not exists idx_squads_manual_review
  on public.squads (manual_payment_claimed_at desc)
  where status = 'pending_payment';

create or replace function public.cleanup_expired_pending_squads()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  -- Cascades to players and unpaid payments; never touches paid payments or claimed manual reviews
  delete from public.squads s
  where s.status = 'pending_payment'
    and s.expires_at < now()
    and s.manual_payment_claimed_at is null
    and coalesce(s.manual_payment_status, 'none') <> 'under_review'
    and not exists (
      select 1
      from public.payments p
      where p.squad_id = s.id
        and p.status in ('paid', 'captured')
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
  v_dup_uid text;
  v_expiry interval := make_interval(mins => greatest(1, coalesce(p_expiry_minutes, 30)));
begin
  perform public.cleanup_expired_pending_squads();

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

  select count(*) into v_confirmed_count
  from public.squads sq
  where sq.status = 'confirmed';

  if v_confirmed_count >= coalesce(v_max_squads, 32) then
    raise exception 'CAPACITY_FULL';
  end if;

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

    select p.ff_uid into v_dup_uid
    from public.players p
    where p.squad_id <> v_squad_id
      and p.ff_uid in (
        select elem ->> 'ff_uid'
        from jsonb_array_elements(p_players) as elem
      )
    limit 1;

    if v_dup_uid is not null then
      raise exception 'DUPLICATE_UID:%', v_dup_uid;
    end if;

    update public.squads
    set
      captain_name = p_captain_name,
      captain_email = p_captain_email,
      captain_whatsapp = p_captain_whatsapp,
      expires_at = now() + v_expiry
    where id = v_squad_id;

    delete from public.players p where p.squad_id = v_squad_id;

    insert into public.players (squad_id, ign, ff_uid, role)
    select
      v_squad_id,
      elem ->> 'ign',
      elem ->> 'ff_uid',
      elem ->> 'role'
    from jsonb_array_elements(p_players) as elem;

    return query
    select v_squad_id, v_squad_code, 'pending_payment'::text;
    return;
  end if;

  if exists (
    select 1 from public.squads sq
    where lower(sq.squad_name) = lower(p_squad_name)
  ) then
    raise exception 'DUPLICATE_SQUAD_NAME';
  end if;

  if exists (
    select 1 from public.squads sq
    where sq.captain_phone = p_captain_phone
      and sq.status <> 'cancelled'
  ) then
    raise exception 'DUPLICATE_PHONE';
  end if;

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

  select p.ff_uid into v_dup_uid
  from public.players p
  where p.ff_uid in (
    select elem ->> 'ff_uid'
    from jsonb_array_elements(p_players) as elem
  )
  limit 1;

  if v_dup_uid is not null then
    raise exception 'DUPLICATE_UID:%', v_dup_uid;
  end if;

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

  insert into public.players (squad_id, ign, ff_uid, role)
  select
    v_squad_id,
    elem ->> 'ign',
    elem ->> 'ff_uid',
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
