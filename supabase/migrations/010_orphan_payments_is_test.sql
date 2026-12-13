-- =============================================================================
-- RAGNAROK – THE LAST STAND | Migration 010: Add is_test to public.orphan_payments
-- Ensures synthetic test rows in orphan_payments can be flagged is_test = true
-- consistently alongside squads, players, and payments.
-- Idempotent and safe to re-run.
-- =============================================================================

alter table public.orphan_payments
  add column if not exists is_test boolean not null default false;
