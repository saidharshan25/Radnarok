# RAGNAROK – THE LAST STAND: Security Architecture Map

> Generated during a read-only application security audit. No secrets or credential values are recorded in this document.

## 1. System Architecture

```mermaid
flowchart LR
  User["Visitor / Captain / Admin Browser"] -->|"Static SPA (React 19 + Vite)"| Vercel["Vercel Frontend (ragnarok.velomvisuals.com)"]
  User -->|"HTTPS API calls via VITE_API_URL (JSON)"| Render["Render Express Server (server/index.ts -> server/app.ts)"]
  User -->|"Auth (signInWithPassword / signInWithOtp) & Read Views / Realtime"| SupaAuth["Supabase Project (Auth, PostgREST, Realtime)"]
  User -->|"Checkout Modal / Payment Page"| Razorpay["Razorpay Gateway"]
  Razorpay -->|"POST /api/payment/webhook (HMAC-SHA256 raw body)"| Render
  Render -->|"Service Role Client (SUPABASE_SERVICE_ROLE_KEY)"| SupaDB["Supabase Postgres (+ unused private player-proofs bucket)"]
  Render -->|"Orders API (RAZORPAY_KEY_ID / SECRET)"| Razorpay
```

- **Frontend Hosting**: Vite + React SPA (`src/main.tsx`, `src/App.tsx`), deployed to Vercel (`vercel.json`) with security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) and an `/api/(.*)` safety-net rewrite (containing placeholder `https://RENDER_URL/api/$1`, guarded by Vite build checks on `VERCEL=1` / `VITE_API_URL` and production startup checks in `server/app.ts`). Legacy `firebase.json` / `.firebaserc` have been removed.
- **API Server**: Express 4 (`server/app.ts`) running via `tsx server/index.ts` on Render (Singapore region configured in `render.yaml`), plus serverless wrapper `api/index.ts`.
- **Database, Auth & Storage**: Supabase Postgres (RLS enabled across all tables), Supabase Auth (JWT `app_metadata.role` and `app_metadata.squad_id`), Supabase Realtime (`announcements`, `matches`, `squads`), and legacy private Storage bucket `player-proofs` (kept private and unused).

---

## 2. Frontend Routes (`src/App.tsx`)

| Route | Page Component | Access Level | Notes |
| --- | --- | --- | --- |
| `/` | `HomePage` | Public | Landing page, calls `GET /api/registration/availability` via `EntryStripSection` |
| `/tournament` | `TournamentPage` | Public | Static event details & prize info |
| `/rules` | `RulesPage` | Public | Static tournament rules |
| `/about` | `AboutPage` | Public | Static presenter details |
| `/contact` | `ContactPage` | Public | Static organizer contacts |
| `/terms`, `/privacy`, `/refund-policy` | Legal pages | Public | Static legal drafts |
| `/register` | `RegisterPage` | Public | 4-step registration (captain details, player contact details, review + consent, Checkout / Manual Payment Page flow) |
| `/payment-pending` | `PaymentPendingPage` | Public (`noindex, nofollow` + `robots.txt` disallowed) | Payment-pending state & WhatsApp/status links |
| `/status`, `/status/:squadCode` | `StatusPage` | Public (`noindex, nofollow` + `robots.txt` disallowed) | Requires `squadCode` + `captain_phone` via `POST /api/status/lookup` |
| `/leaderboard` | `LeaderboardPage` | Public | Reads `leaderboard`, `public_match_schedule`, `public_confirmed_squads` |
| `/live` | `LiveArenaPage` | Public + Captain Vault (`noindex, nofollow` when authenticated) | Reads `announcements`, `public_match_schedule`, `public_settings`; Captain login calls `POST /api/live/captain-auth` + `signInWithOtp` (`shouldCreateUser: false`) and RPC `get_my_match_room_credentials` |
| `/admin` | `AdminPage` | Admin (`app_metadata.role === 'admin'`, `noindex, nofollow`) | Supabase email/password login; calls `/api/admin/*` with Bearer JWT |
| `/403`, `/unauthorized`, `/maintenance`, `/styleguide`, `*` | Utility/Error routes | Public (`noindex, nofollow` + `robots.txt` disallowed on utility/error pages) | Error, maintenance, styleguide, 404 |

---

## 3. Express API Endpoints (`server/app.ts`)

| Method & Path | Caller / Auth | Rate Limiter | Purpose |
| --- | --- | --- | --- |
| `GET /api/health` | Public (`?ping=1` for Render health) | None (exempt) | DB heartbeat + `allowedOriginsCount` |
| `GET /api/registration/availability` | Public | Global JSON/CORS | Returns open status, slot count, deadline, `useManualPayment` |
| `POST /api/verify-players` | Public | `verifyPlayersLimiter` (30 / 10m) | Cleans expired unpaid squads, validates player names, Indian 10-digit mobiles (`+91` normalized), emails, intra-squad & active-squad mobile duplicates (resume-safe) |
| `POST /api/register` | Public | `registerLimiter` (10 / 10m) | Validates input + required player-data consent, runs atomic `register_squad` RPC (or fallback), returns `squadId`, `squadCode` (`TMP-` or `RGN-`), `paymentMode`, and short-lived HMAC `registrationToken` (`server/lib/registrationToken.ts`) |
| `POST /api/register/manual-claim` | Public (`squadId` + `registrationToken`) | `paymentLimiter` (20 / 10m) | Verifies HMAC `registrationToken`, marks pending squad `manual_payment_status = 'under_review'` and extends hold (no proof upload required) |
| `POST /api/payment/create-order` | Public (`squadId` possession) | `paymentLimiter` (20 / 10m) | Enforces `14900` paise on server, creates/reuses Razorpay order, sets 24h grace hold |
| `POST /api/payment/verify` | Public | `paymentLimiter` (20 / 10m) | Verifies HMAC-SHA256 (`order_id\|payment_id` with `RAZORPAY_KEY_SECRET`), runs atomic `confirmSquadAndPayment` (records `orphan_payments` + returns `202`/`409` if missing/full; returns player names + masked mobiles, never player emails) |
| `POST /api/payment/webhook` | Razorpay Webhook (`express.raw` + `x-razorpay-signature`) | None | Verifies HMAC with `RAZORPAY_WEBHOOK_SECRET`; logs PII-redacted metadata; confirms normal orders & unambiguous ₹149 (`14900` paise) Payment Page `RGN-` matches; records orphans if missing/full |
| `GET /api/status/:squadCode` | Public | None | Returns only `{ status }` for valid code pattern |
| `POST /api/status/lookup` | Public (code + phone match) | `lookupLimiter` (25 / 15m) | Returns squad status, squad/captain names, and player name/masked mobile (`98XXXXXX10`)/role if `squadCode` + `captain_phone` match (never player emails or unmasked mobiles) |
| `POST /api/live/captain-auth` | Public | `captainAuthLimiter` (5 / 10m) | Verifies confirmed `squadCode` + matching `captain_email` before browser triggers Magic Link OTP |
| `GET /api/admin/overview` | Admin JWT (`requireAdmin`) | None | Loads all squads, players (`player_name`, `player_phone`, `player_email`, `verified`), payments, `orphanPayments`, matches, announcements, settings |
| `PATCH /api/admin/squads/:id` | Admin JWT (`requireAdmin`) | None | UUID & status enum validated; updates squad status/notes; provisions captain Auth user if confirmed |
| `POST /api/admin/squads/:id/captain-login` | Admin JWT (`requireAdmin`) | None | UUID validated; provisions/links Auth user (`app_metadata.squad_id`) for a single confirmed squad |
| `POST /api/admin/squads/backfill-captain-logins` | Admin JWT (`requireAdmin`) | None | Bulk provisions captain Auth accounts for confirmed non-test squads |
| `PATCH /api/admin/players/:id` | Admin JWT (`requireAdmin`) | None | UUID validated; toggles `players.verified` |
| `POST /api/admin/matches`, `PATCH /api/admin/matches/:id`, `DELETE /api/admin/matches/:id` | Admin JWT (`requireAdmin`) | None | UUID, enum, HTTPS YouTube URL validated; full match schedule, room ID/password, and winner/kills CRUD |
| `POST /api/admin/announcements`, `PATCH /api/admin/announcements/:id`, `DELETE /api/admin/announcements/:id` | Admin JWT (`requireAdmin`) | None | UUID & tag allowlist validated; Announcements CRUD |
| `PATCH /api/admin/settings` | Admin JWT (`requireAdmin`) | None | Integer `max_squads` (`2..256`) & HTTPS YouTube `stream_url` validated; updates settings |
| `POST /api/admin/manual-payments/:squadId/confirm` | Admin JWT (`requireAdmin`) | None | UUID validated; requires unique `pay_...` ID, inserts `paid` row (`14900` paise), invokes `confirmSquadAndPayment` |
| `POST /api/admin/manual-payments/:squadId/reject` | Admin JWT (`requireAdmin`) | None | UUID validated; resets `manual_payment_claimed_at`, sets `manual_payment_status = 'rejected'`, resets 48h window |
| `POST /api/admin/orphan-payments/:id/resolve` | Admin JWT (`requireAdmin`) | None | UUID validated; marks an `orphan_payments` exception (`order_missing`, `squad_missing`, or `paid, no slot (capacity full)`) as resolved |
| `USE /api/*` + Global Error Handler | Internal fallback | N/A | Returns JSON `404` or JSON `4xx/500` instead of Express HTML |

---

## 4. Database Schema, Views, Functions & Storage (`supabase/setup.sql`, `migrations/*`)

### Tables (all have `ENABLE ROW LEVEL SECURITY`)
| Table | Sensitive Columns | `anon` Access | `authenticated` Access | `service_role` Access |
| --- | --- | --- | --- | --- |
| `public.settings` | `registration_open`, `max_squads`, `stream_url`, `use_manual_payment` | `SELECT` policy (`true`) + `GRANT SELECT` (`setup.sql:203-208`) | `SELECT` all; `ALL` if `is_admin()` | Full (`ALL`) |
| `public.squads` | `captain_phone`, `captain_email`, `captain_whatsapp`, `admin_notes`, `captain_auth_user_id` | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.players` | `player_name`, `player_phone`, `player_email` (legacy `ign`, `ff_uid`, `proof_url` nullable/unused) | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.payments` | `razorpay_order_id`, `razorpay_payment_id`, `amount` | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.orphan_payments` | `razorpay_payment_id`, `razorpay_order_id`, `reason`, `amount`, `resolved` | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.matches` | `room_id`, `room_password` | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.announcements` | Public tournament notices | `SELECT` policy (`true`) | `SELECT` all; `ALL` if `is_admin()` | Full (`ALL`) |

### Public Views (`security_invoker = false`, granted `SELECT` to `anon, authenticated`)
| View | Exposed Columns | Excluded Private Columns |
| --- | --- | --- |
| `public.public_confirmed_squads` | `id`, `squad_code`, `squad_name`, `created_at` (confirmed only) | Phones, emails, WhatsApp, `admin_notes`, `captain_auth_user_id` |
| `public.public_match_schedule` | `id`, `round`, `match_order`, `status`, `squad_a/b`, names/codes, `winner`, kills, `scheduled_at`, `stream_url` | `room_id`, `room_password` |
| `public.leaderboard` | `squad_id`, `squad_code`, `squad_name`, `matches_played`, `wins`, `losses`, `kills`, `points` (confirmed only) | Phones, emails, player contacts, payment data |
| `public.public_settings` | `registration_open`, `max_squads`, `stream_url` (for `id = 1`) | `use_manual_payment`, `updated_at` |

### Postgres Functions & RPCs
| Function | `SECURITY DEFINER` / `search_path` | Callable By (`GRANT/REVOKE`) | Role |
| --- | --- | --- | --- |
| `public.is_admin()` | `SQL STABLE`, `set search_path = public` (not `SECURITY DEFINER`) | Default `PUBLIC` (`postgres` standard) | Reads `auth.jwt() -> 'app_metadata' ->> 'role' = 'admin'` |
| `public.get_my_match_room_credentials()` | `SECURITY DEFINER`, `set search_path = public` | `authenticated` (`REVOKED` from `public, anon`) | Reads JWT `app_metadata.squad_id`; returns match rooms only for confirmed squad |
| `public.cleanup_expired_pending_squads()` | `SECURITY DEFINER`, `set search_path = public` | `service_role` only (`REVOKED` from `public, anon, authenticated`) | Deletes expired `pending_payment` squads except rows with `created`/`authorized`/`captured`/`paid` payments or manual claims |
| `public.confirm_squad_with_capacity(...)` | `SECURITY DEFINER`, `set search_path = public` | `service_role` only (`REVOKED` from `public, anon, authenticated`) | Acquires `pg_advisory_xact_lock`, locks `settings FOR UPDATE`, checks `max_squads`, confirms squad idempotently or returns `'no_slot'` |
| `public.register_squad(...)` (8 params incl. `p_expiry_minutes`) | `SECURITY DEFINER`, `set search_path = public` | `service_role` only (`REVOKED` from `public, anon, authenticated`) | Atomic cleanup + active-squad player mobile duplicate check + capacity check + squad/player (`player_name`, `player_phone`, `player_email`) insert or resume |
| `public.is_squad_active(uuid)` / `enforce_unique_active_player_phone()` / `enforce_squad_reactivation_player_phones()` | `SECURITY DEFINER` (triggers), `set search_path = public` | `service_role` only (triggers run internally) | Advisory-locked (`pg_advisory_xact_lock`) enforcement ensuring a `player_phone` appears only once across active squads (`confirmed`, non-expired `pending_payment`, manual claim, or payment in progress) |

### Storage Bucket (Unused / Legacy)
- **`player-proofs`**: `public = false`, `file_size_limit = 3145728` (3 MB), `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp']`. Kept private and unused after removing `POST /api/players/upload-proofs`.
- Policies on `storage.objects`: `"Admin read player proofs"` (`SELECT`, `bucket_id = 'player-proofs' AND public.is_admin()`) and `"Admin manage player proofs"` (`ALL`, `bucket_id = 'player-proofs' AND public.is_admin()`). No `anon` or non-admin `authenticated` access.

---

## 5. Environment Variables Inventory

| Variable | Side | Secret? | Local Workspace Status | Usage Locations |
| --- | --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | Client (`dist/`) | No (public URL) | Set in `.env` | `src/lib/supabase.ts` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client (`dist/`) | No (public anon/publishable key) | Set in `.env` | `src/lib/supabase.ts` |
| `VITE_RAZORPAY_KEY_ID` | Client (`dist/`) | No (public key ID) | Built into `dist/` | `src/pages/RegisterPage.tsx` (optional fallback if `orderData.keyId` absent) |
| `VITE_API_URL` | Client (`dist/`) | No | Empty in `.env` | `src/lib/api.ts`, `src/components/ui/ApiConfigBanner.tsx`, `src/components/admin/AdminSettingsTab.tsx` |
| `VITE_SITE_URL` | Client (`dist/`) | No | Unset in `.env` | `src/lib/api.ts`, `src/pages/LiveArenaPage.tsx`, `src/components/admin/AdminSettingsTab.tsx` |
| `PORT` | Server | No | Defaults `3001` | `server/index.ts` (Render injects `PORT`) |
| `NODE_ENV` | Server | No | Defaults `'development'` | `server/app.ts` (CORS behavior) |
| `ALLOWED_ORIGINS` / `ALLOWED_ORIGIN` | Server | No | Unset in `server/.env` | `server/app.ts` |
| `SUPABASE_URL` | Server | No | Set in `server/.env` | `server/lib/supabase.ts`, `server/index.ts` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | **YES** | Set in `server/.env` | `server/lib/supabase.ts`, `server/index.ts` |
| `SUPABASE_JWKS_URL` | Server | No | Set in `server/.env` | Present in `server/.env` (unused by `server/app.ts`; JWTs verified via `supabase.auth.getUser`) |
| `RAZORPAY_KEY_ID` | Server | No | Present in `.env.example` / `render.yaml` | `server/app.ts` (order creation + returned to Checkout) |
| `RAZORPAY_KEY_SECRET` | Server | **YES** | Present in `.env.example` / `render.yaml` | `server/app.ts` (Razorpay client + HMAC-SHA256 payment verify) |
| `RAZORPAY_WEBHOOK_SECRET` | Server | **YES** | Present in `.env.example` / `render.yaml` | `server/app.ts` (HMAC-SHA256 webhook verify) |
| `REGISTRATION_TOKEN_SECRET` | Server | **YES** (optional override) | Unset (falls back to `SUPABASE_SERVICE_ROLE_KEY` / `RAZORPAY_KEY_SECRET`; fails closed in production if none set) | `server/lib/registrationToken.ts` |
| `SUPPORT_EMAIL` | Server | No | Referenced in `DEPLOYMENT.md` / `render.yaml` | `server/app.ts` (orphan payment alert metadata), docs |
| `QA_BASE` | Dev script | No | Optional | `scripts/qa.mjs` |
