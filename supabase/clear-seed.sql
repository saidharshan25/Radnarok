-- =============================================================================
-- RAGNAROK – THE LAST STAND | Clear Seed Data (removes ONLY is_test = true rows)
-- Safe to run in Supabase SQL Editor at any time without touching real data.
-- =============================================================================

begin;

delete from public.matches where is_test = true;
delete from public.orphan_payments where is_test = true;
delete from public.payments where is_test = true;
delete from public.players where is_test = true;
delete from public.squads where is_test = true;
delete from public.announcements where is_test = true;

commit;
