-- =============================================================================
-- RAGNAROK – THE LAST STAND | Phase 7 Migration
-- Adds: squads.admin_notes and settings.stream_url (with public_settings update)
-- =============================================================================

alter table public.squads
  add column if not exists admin_notes text;

alter table public.settings
  add column if not exists stream_url text;

-- Update public_settings view so /live can read stream_url set by admin
create or replace view public.public_settings
with (security_invoker = false) as
select
  registration_open,
  max_squads,
  stream_url
from public.settings
where id = 1;

grant select on public.public_settings to anon, authenticated;
