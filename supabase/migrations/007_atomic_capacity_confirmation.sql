-- =============================================================================
-- RAGNAROK – THE LAST STAND | SEC-03: Atomic Capacity Lock on Confirmation
-- Safe, idempotent, re-runnable migration.
-- Serializes squad confirmations on public.settings (id = 1 FOR UPDATE),
-- re-reads max_squads inside the lock, prevents exceeding capacity on the last
-- slot, and keeps already-confirmed squads idempotent (never double-counted).
-- =============================================================================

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
  -- Serialize every slot confirmation transaction & lock singleton settings row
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

  -- Mark payment as paid/captured cleanly regardless of capacity/idempotency branch
  update public.payments
  set
    razorpay_payment_id = coalesce(razorpay_payment_id, p_payment_id),
    status = 'paid',
    verified_at = coalesce(verified_at, now())
  where id = v_pay_id;

  -- Idempotent path: already-confirmed squad must not be rejected or double-counted
  if v_sq.status = 'confirmed' then
    return query select 'already_confirmed'::text, v_sq.id, v_sq.squad_code, v_sq.squad_name, v_confirmed_count, v_max_squads;
    return;
  end if;

  if v_sq.status <> 'pending_payment' then
    return query select 'invalid_status'::text, v_sq.id, v_sq.squad_code, v_sq.squad_name, v_confirmed_count, v_max_squads;
    return;
  end if;

  -- Atomic capacity gate inside lock using freshly read max_squads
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
