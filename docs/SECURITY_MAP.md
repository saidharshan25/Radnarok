# RAGNAROK – THE LAST STAND: Security Architecture Map

> Generated during a read-only application security audit. No secrets or credential values are recorded in this document.

## 1. System Architecture

```mermaid
flowchart LR
  User["Visitor / Captain / Admin Browser"] -->|"Static SPA + client QR gen (React 19 + Vite)"| Firebase["Firebase Hosting (tournament.velomvisuals.com / ragnarok-e9fd0.web.app)"]
  User -->|"HTTPS API calls via VITE_API_URL (JSON)"| Render["Render Express Server (server/index.ts -> server/app.ts)"]
  User -->|"Auth (signInWithPassword / signInWithOtp) & Read Views / Realtime"| SupaAuth["Supabase Project (Auth, PostgREST, Realtime)"]
  User -.->|"Direct UPI App Transfer (upi://pay)"| UpiApp["User's UPI App -> Velom Visuals UPI ID"]
  Render -->|"Service Role Client (SUPABASE_SERVICE_ROLE_KEY)"| SupaDB["Supabase Postgres (+ unused private player-proofs bucket)"]
```

- **Frontend Hosting**: Vite + React SPA (`src/main.tsx`, `src/App.tsx`), deployable to either Firebase Hosting (`firebase.json`, `.firebaserc`) or Vercel (`vercel.json`), with security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), `X-Robots-Tag: noindex, nofollow` on admin/utility routes, and an SPA rewrite to `/index.html`. On Firebase Hosting, all `/api/*` requests call the Render Express server directly via `VITE_API_URL`, and `firebase.json` CSP `connect-src` keeps `https://RENDER_URL` guarded by Vite build checks (`STRICT_DEPLOY_CHECK=1` / `FIREBASE_DEPLOY=1` / `VITE_API_URL`) and Render production startup checks (`checkFirebasePlaceholder` in `server/app.ts`). On Vercel, `vercel.json` rewrites `/api/*` to the `api/index.ts` function and the SPA calls the same origin (`VITE_API_SAME_ORIGIN=1`, no `VITE_API_URL`), with same-host origins allowed by the server's CORS guard.
- **API Server**: Express 4 (`server/app.ts`) running via `tsx server/index.ts` on Render (Singapore region configured in `deploy/render.yaml`) and as a Vercel Function via `api/index.ts`.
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
| `/register` | `RegisterPage` | Public | 4-step registration (captain details, player contact details, review + consent, client UPI QR + UTR form) |
| `/payment-pending` | `PaymentPendingPage` | Public (`noindex, nofollow` + `robots.txt` disallowed) | Payment-pending state & WhatsApp/status links |
| `/status`, `/status/:squadCode` | `StatusPage` | Public (`noindex, nofollow` + `robots.txt` disallowed) | Requires `squadCode` + `captain_phone` via `POST /api/status/lookup`; supports paying or resubmitting a rejected UTR via fresh `registrationToken` |
| `/leaderboard` | `LeaderboardPage` | Public | Reads `leaderboard`, `public_match_schedule`, `public_confirmed_squads` |
| `/live` | `LiveArenaPage` | Public + Captain Vault (`noindex, nofollow` when authenticated) | Reads `announcements`, `public_match_schedule`, `public_settings`; Captain login calls `POST /api/live/captain-auth` + `signInWithOtp` (`shouldCreateUser: false`) and RPC `get_my_match_room_credentials` |
| `/admin` | `AdminPage` | Admin (`app_metadata.role === 'admin'`, `noindex, nofollow`) | Supabase email/password login; calls `/api/admin/*` with Bearer JWT |
| `/403`, `/unauthorized`, `/maintenance`, `/styleguide`, `*` | Utility/Error routes | Public (`noindex, nofollow` + `robots.txt` disallowed on utility/error pages) | Error, maintenance, styleguide, 404 |

---

## 3. Express API Endpoints (`server/app.ts`)

| Method & Path | Caller / Auth | Rate Limiter | Purpose |
| --- | --- | --- | --- |
| `GET /api/health` | Public (`?ping=1` for Render health) | None (exempt) | DB heartbeat + `allowedOriginsCount` |
| `GET /api/registration/availability` | Public | Global JSON/CORS | Returns open status, slot count, and deadline |
| `POST /api/verify-players` | Public | `verifyPlayersLimiter` (30 / 10m) | Cleans expired unpaid squads, validates player names, Indian 10-digit mobiles (`+91` normalized), emails, intra-squad & active-squad mobile duplicates (resume-safe) |
| `POST /api/register` | Public | `registerLimiter` (10 / 10m) | Validates input + required player-data consent, runs atomic `register_squad` RPC (or fallback) with 48h unpaid hold, returns `squadId`, `squadCode` (`RGN-`), `paymentMode: 'upi_qr'`, and short-lived HMAC `registrationToken` (`server/lib/registrationToken.ts`) |
| `POST /api/payment/submit-utr` | Public (`squadId` + `registrationToken`) | `paymentLimiter` (20 / 10m) | Verifies HMAC `registrationToken`, validates 12-digit numeric UTR (space-stripped), enforces global UTR uniqueness, inserts `upi_qr` `submitted` payment row (`14900` paise expected), sets `manual_payment_status = 'under_review'`, and extends hold by 30 days |
| `GET /api/status/:squadCode` | Public | None | Returns only `{ status }` for valid code pattern (never phones, emails, UTRs, or payer notes) |
| `POST /api/status/lookup` | Public (code + phone match) | `lookupLimiter` (25 / 15m) | Returns squad status, squad/captain names, `rejectReason` (if rejected), fresh `registrationToken` (if `pending_payment`), and player name/masked mobile (`98XXXXXX10`)/role (never player emails, unmasked mobiles, UTRs, or payer notes) |
| `POST /api/live/captain-auth` | Public | `captainAuthLimiter` (5 / 10m) | Verifies confirmed `squadCode` + matching `captain_email` before browser triggers Magic Link OTP |
| `GET /api/admin/overview` | Admin JWT (`requireAdmin`) | None | Loads all squads, players (`player_name`, `player_phone`, `player_email`, `verified`), payments, `orphanPayments`, matches, announcements, settings |
| `GET /api/admin/payments` | Admin JWT (`requireAdmin`) | None | Lists pending (`submitted`) and all payments with `utrReused`, `noSlotLeft`, and `staleOver24h` warnings, plus `orphanPayments` |
| `PATCH /api/admin/squads/:id` | Admin JWT (`requireAdmin`) | None | UUID & status enum validated; updates squad status/notes; provisions captain Auth user if confirmed |
| `POST /api/admin/squads/:id/captain-login` | Admin JWT (`requireAdmin`) | None | UUID validated; provisions/links Auth user (`app_metadata.squad_id`) for a single confirmed squad |
| `POST /api/admin/squads/backfill-captain-logins` | Admin JWT (`requireAdmin`) | None | Bulk provisions captain Auth accounts for confirmed non-test squads |
| `PATCH /api/admin/players/:id` | Admin JWT (`requireAdmin`) | None | UUID validated; toggles `players.verified` ("Contact checked") |
| `POST /api/admin/matches`, `PATCH /api/admin/matches/:id`, `DELETE /api/admin/matches/:id` | Admin JWT (`requireAdmin`) | None | UUID, enum, HTTPS YouTube URL validated; full match schedule, room ID/password, and winner/kills CRUD |
| `POST /api/admin/announcements`, `PATCH /api/admin/announcements/:id`, `DELETE /api/admin/announcements/:id` | Admin JWT (`requireAdmin`) | None | UUID & tag allowlist validated; Announcements CRUD |
| `PATCH /api/admin/settings` | Admin JWT (`requireAdmin`) | None | Integer `max_squads` (`2..256`) & HTTPS YouTube `stream_url` validated; updates settings |
| `POST /api/admin/payments/:id/confirm` | Admin JWT (`requireAdminContext`) | None | UUID validated; idempotent; checks `amount_received` (default `149`; mismatch requires `confirm_anyway: true` + `note`); invokes `confirmSquadAndPayment` (records `paid, no slot (capacity full)` in `orphan_payments` on `409`), stores `confirmed_by` email & `confirmed_at`; if the squad was already admitted from the Squads tab, records the receipt (`status = paid`, `manual_payment_status = confirmed`) without consuming another slot |
| `POST /api/admin/payments/:id/reject` | Admin JWT (`requireAdminContext`) | None | UUID validated; idempotent; requires `reason` (`>= 3` chars); stores `reject_reason`, `confirmed_by` email, `confirmed_at`; resets squad to `manual_payment_status = 'rejected'` + 48h window so captain can resubmit UTR |
| `POST /api/admin/orphan-payments/:id/resolve` | Admin JWT (`requireAdmin`) | None | UUID validated; marks an `orphan_payments` exception (`order_missing`, `squad_missing`, or `paid, no slot (capacity full)`) as resolved |
| `USE /api/*` + Global Error Handler | Internal fallback | N/A | Returns JSON `404` or JSON `4xx/500` instead of Express HTML |

---

## 4. Database Schema, Views, Functions & Storage (`supabase/setup.sql`, `migrations/*`)

### Tables (all have `ENABLE ROW LEVEL SECURITY`)
| Table | Sensitive Columns | `anon` Access | `authenticated` Access | `service_role` Access |
| --- | --- | --- | --- | --- |
| `public.settings` | `registration_open`, `max_squads`, `stream_url` | `SELECT` policy (`true`) + `GRANT SELECT` (`setup.sql`) | `SELECT` all; `ALL` if `is_admin()` | Full (`ALL`) |
| `public.squads` | `captain_phone`, `captain_email`, `captain_whatsapp`, `admin_notes`, `captain_auth_user_id` | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.players` | `player_name`, `player_phone`, `player_email` (legacy `ign`, `ff_uid`, `proof_url` nullable/unused) | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.payments` | `utr`, `payer_note`, `payment_method`, `amount`, `amount_received`, `status`, `submitted_at`, `confirmed_by`, `confirmed_at`, `reject_reason` (legacy Razorpay columns nullable/unused) | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
| `public.orphan_payments` | `razorpay_payment_id` (`UTR:...` or legacy id), `razorpay_order_id`, `source`, `reason`, `amount`, `resolved` | None (`REVOKE ALL`) | `ALL` if `is_admin()` | Full (`ALL`) |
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
| `public.cleanup_expired_pending_squads()` | `SECURITY DEFINER`, `set search_path = public` | `service_role` only (`REVOKED` from `public, anon, authenticated`) | Deletes unpaid `pending_payment` squads older than `48h` (`expires_at < now()`), protecting rows with `submitted`/`created`/`authorized`/`captured`/`paid` payments or `under_review` flags |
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
| `VITE_API_URL` | Client (`dist/`) | No | Empty in `.env` | `src/lib/api.ts`, `src/components/ui/ApiConfigBanner.tsx`, `src/components/admin/AdminSettingsTab.tsx` |
| `VITE_SITE_URL` | Client (`dist/`) | No | Unset in `.env` | `src/lib/api.ts`, `src/pages/LiveArenaPage.tsx`, `src/components/admin/AdminSettingsTab.tsx` |
| `PORT` | Server | No | Defaults `3001` | `server/index.ts` (Render injects `PORT`) |
| `NODE_ENV` | Server | No | Defaults `'development'` | `server/app.ts` (CORS behavior) |
| `ALLOWED_ORIGINS` / `ALLOWED_ORIGIN` | Server | No | Unset in `server/.env` | `server/app.ts` |
| `SUPABASE_URL` | Server | No | Set in `server/.env` | `server/lib/supabase.ts`, `server/index.ts` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | **YES** | Set in `server/.env` | `server/lib/supabase.ts`, `server/index.ts` |
| `SUPABASE_JWKS_URL` | Server | No | Set in `server/.env` | Present in `server/.env` (unused by `server/app.ts`; JWTs verified via `supabase.auth.getUser`) |
| `REGISTRATION_TOKEN_SECRET` | Server | **YES** (optional override) | Unset (falls back to derived HMAC key from `SUPABASE_SERVICE_ROLE_KEY`; fails closed in production if none set) | `server/lib/registrationToken.ts` |
| `SUPPORT_EMAIL` | Server | No | Referenced in `DEPLOYMENT.md` / `render.yaml` | `server/app.ts` (orphan payment alert metadata), docs |
| `QA_BASE` | Dev script | No | Optional | `scripts/qa.mjs` |

> Legacy Razorpay variables (`VITE_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_PAGE_URL`) have been removed.
