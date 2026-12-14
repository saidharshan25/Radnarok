-- =============================================================================
-- RAGNAROK – THE LAST STAND | Admin-editable event schedule
-- Adds: settings.registration_deadline, settings.tournament_start_at,
--       settings.match_timings, and exposes them through public_settings.
--
-- Apply this in the Supabase dashboard SQL editor before using the new
-- "Match date & deadline" fields in Admin → Settings.
-- =============================================================================

alter table public.settings
  add column if not exists registration_deadline timestamptz,
  add column if not exists tournament_start_at timestamptz,
  add column if not exists match_timings text;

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

grant select on public.public_settings to anon, authenticated;

-- NOTE: leave registration_deadline NULL to keep using the built-in fallback
-- (18 December 2026, 23:59 IST). Setting a value here overrides it everywhere:
-- the countdown, navbar, footer, home page, tournament page and registration
-- API.
