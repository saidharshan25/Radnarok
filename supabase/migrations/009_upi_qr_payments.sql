-- =============================================================================
-- RAGNAROK – THE LAST STAND | Migration 009: Direct UPI QR & Manual UTR Verification
-- Adds UPI UTR tracking columns to public.payments, extends status/source checks,
-- preserves legacy columns/data, keeps register_squad 8-param signature with
-- 48-hour unpaid hold, and protects submitted payments from auto-cleanup.
-- Idempotent and safe to re-run.
-- =============================================================================

-- 1. Extend public.payments with UPI QR & verification audit columns
alter table public.payments
  add column if not exists utr text,
  add column if not exists payer_note text,
  add column if not exists payment_method text not null default 'upi_qr',
  add column if not exists submitted_at timestamptz,
  add column if not exists confirmed_by text,
  add column if not exists confirmed_at timestamptz,
  add column if not exists reject_reason text,
  add column if not exists amount_received integer;

alter table public.payments
  alter column razorpay_order_id drop not null,
  alter column razorpay_payment_id drop not null;

-- Extend status check constraint dynamically (without guessing its existing name)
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
  check (
    status in (
      'created',
      'authorized',
      'captured',
      'paid',
      'failed',
      'refunded',
      'submitted',
      'rejected'
    )
  );

-- Unique case-insensitive UTR across all squads
create unique index if not exists idx_payments_utr_unique
  on public.payments (lower(utr))
  where utr is not null;

-- 2. Extend orphan_payments.source check constraint to allow 'upi_qr'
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

-- 3. Default unpaid squad expiry to 48 hours
alter table public.squads
  alter column expires_at set default (now() + interval '48 hours');

-- 4. Include 'submitted' payments in active-squad check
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

-- 5. Protect squads with submitted payments or under_review status from cleanup
create or replace function public.cleanup_expired_pending_squads()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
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

-- 6. Keep register_squad 8-parameter signature exact; default expiry 48 hours (2880 mins)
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
