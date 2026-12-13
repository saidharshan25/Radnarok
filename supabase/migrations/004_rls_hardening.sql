-- =============================================================================
-- RAGNAROK – THE LAST STAND | Phase 8 Security & RLS Hardening
-- =============================================================================

-- 1. Lock search_path on is_admin()
create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin';
$$;

-- 2. Defense-in-depth: ensure anon has zero direct privileges on sensitive base tables
revoke all on public.squads from anon;
revoke all on public.players from anon;
revoke all on public.payments from anon;
revoke all on public.matches from anon;
revoke all on public.settings from anon;

-- 3. Ensure room credential RPC cannot be invoked by anon
revoke execute on function public.get_my_match_room_credentials() from public, anon;
grant execute on function public.get_my_match_room_credentials() to authenticated;
