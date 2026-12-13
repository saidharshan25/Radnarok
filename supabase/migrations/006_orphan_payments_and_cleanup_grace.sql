-- =============================================================================
-- RAGNAROK – THE LAST STAND | SEC-02: Orphan Payments & Cleanup Grace Protection
-- Safe, idempotent, re-runnable migration.
-- 1. Creates public.orphan_payments (admin-only RLS + service_role access) so
--    verified payments whose squad/order row disappeared are never lost.
-- 2. Updates public.cleanup_expired_pending_squads() so any squad with a payment
--    row in status ('created', 'authorized', 'captured', 'paid') is NEVER deleted.
-- =============================================================================

create table if not exists public.orphan_payments (
  id uuid primary key default gen_random_uuid(),
  razorpay_order_id text,
  razorpay_payment_id text not null unique,
  amount integer not null check (amount > 0),
  currency text not null default 'INR',
  source text not null default 'checkout'
    check (source in ('checkout', 'webhook', 'payment_page')),
  reason text not null default 'squad_missing',
  squad_code text,
  squad_id uuid,
  payer_email text,
  payer_phone text,
  raw_notes jsonb,
  resolved boolean not null default false,
  resolution_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_orphan_payments_unresolved
  on public.orphan_payments (resolved, created_at desc);

alter table public.orphan_payments enable row level security;

revoke all on public.orphan_payments from anon;

drop policy if exists "Admin full access on orphan_payments" on public.orphan_payments;
create policy "Admin full access on orphan_payments"
  on public.orphan_payments for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

grant all on public.orphan_payments to service_role;

create or replace function public.cleanup_expired_pending_squads()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  -- Cascades to players and failed/refunded payments; NEVER deletes squads that have
  -- any created/authorized/captured/paid payment row or an active manual payment claim.
  delete from public.squads s
  where s.status = 'pending_payment'
    and s.expires_at < now()
    and s.manual_payment_claimed_at is null
    and coalesce(s.manual_payment_status, 'none') <> 'under_review'
    and not exists (
      select 1
      from public.payments p
      where p.squad_id = s.id
        and p.status in ('created', 'authorized', 'captured', 'paid')
    );

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.cleanup_expired_pending_squads()
  from public, anon, authenticated;
grant execute on function public.cleanup_expired_pending_squads()
  to service_role;
