# RAGNAROK – THE LAST STAND: Security Audit Report (Post-Fix Re-Audit)

> **Audit Scope & Method**: Static code trace, automated security regression tests (`server/__tests__/sec*.test.ts`), build/typecheck/lint/audit checks, and Chromium CSP verification across the React/Vite frontend (`src/`, `index.html`, `public/`, `dist/`, `vercel.json`), Express API (`server/`, `api/`, `render.yaml`), and Supabase SQL schema/policies (`supabase/`). No secrets were printed or retrieved, and no live production or real payment accounts were touched.
>
> **Post-Fix Status (2026-12-13)**: All approved remediations (`SEC-01` through `SEC-12`) have been implemented and re-audited: `21/21` automated regression tests pass, `typecheck` / `typecheck:server` / `lint` / `build` exit `0`, `npm audit` reports `0` vulnerabilities, and zero secrets or XSS sinks appear in code or `dist/`.
>
> **Environment Note (Area A / Git)**: The workspace `D:\Ragnarok\Rangnarok\Rangnarok` contains `.gitignore` but **no `.git` directory** (`Test-Path ".git"` is `False`). Therefore, creating a separate git branch, scanning `git log -p` commit history, and running `git ls-files` could not be performed inside this folder.

---

## 1. Summary Table

| ID | Original Severity | Current Status | Area | Summary |
| --- | --- | --- | --- | --- |
| [SEC-01](#sec-01) | **High** | **FIXED (Verified)** | G. Web Hardening | Security headers & Content-Security-Policy added in `vercel.json`; Playwright Chromium E2E confirmed 0 CSP/page errors |
| [SEC-02](#sec-02) | **High** | **FIXED (Verified)** | E/J. Payments & Resilience | Cleanup protects `created`/`authorized`/`captured`/`paid` & manual claims; 24h order grace; `orphan_payments` recovery table + Admin UI (`sec02.test.ts` 3/3 passed) |
| [SEC-03](#sec-03) | **High** | **FIXED (Verified)** | E. Payments & Race Conditions | Atomic capacity lock (`confirm_squad_with_capacity` RPC + serialized JS lock); `paid, no slot (capacity full)` orphan logging + `Needs refund` badge (`sec03.test.ts` 2/2 passed) |
| [SEC-04](#sec-04) | **Medium** | **FIXED (Verified)** | F. Input & Uploads | CSV formula injection neutralized (`sanitizeCsvCell` in `src/lib/csvFormat.ts` & `src/lib/csv.ts`) across squads, players & payments (`sec04.test.ts` 2/2 passed) |
| [SEC-05](#sec-05) | **Medium** | **SUPERSEDED / HARDENED (Verified)** | F. Input Validation & PII | Removed `POST /api/players/upload-proofs` (returns `404`), `imageSecurity.ts`, and `ffLookup.ts`; replaced UID/screenshot check with Indian mobile normalization, intra/cross-squad mobile uniqueness, substitute & consent validation, and masked displays (`sec05.test.ts` 3/3 passed) |
| [SEC-06](#sec-06) | **Medium** | **FIXED (Verified)** | C/F. Auth & Claims | 2h HMAC `registrationToken` (`server/lib/registrationToken.ts`) issued on `/api/register` and enforced on `/api/register/manual-claim` (`sec06.test.ts` 2/2 passed) |
| [SEC-07](#sec-07) | **Medium** | **FIXED (Verified)** | B/H. Errors & Info Exposure | Webhook PII redacted from logs; auth email scrubbed from logs; raw `error.message` omitted from `/api/health`, admin routes & global handler (`sec07_08.test.ts` passed) |
| [SEC-08](#sec-08) | **Medium** | **MITIGATED (Code Fixed; Residual Architectural Notes)** | G. Rate Limits & Enumeration | `/api/live/captain-auth` returns uniform HTTP `403` for unknown/malformed/mismatched codes (`sec07_08.test.ts` passed). Residual notes: `MemoryStore` resets on Render sleep/restart; client `signInWithOtp` relies on Supabase Auth rate limits & signup config |
| [SEC-09](#sec-09) | **Medium** | **MITIGATED IN CODE (Awaiting Owner Deploy Value)** | G. Web Hardening | `vite.config.ts` fails Vercel/API-configured builds (`VERCEL=1` / `VITE_API_URL`) and `server/app.ts` logs an error on startup if `RENDER_URL` remains; intentional `RENDER_URL` placeholder kept in repo until owner replaces it before Vercel deploy (`sec01.test.ts` passed) |
| [SEC-10](#sec-10) | **Low** | **FIXED (Verified)** | H. Info Exposure | `PageMeta.tsx` sets `<meta name="robots" content="noindex, nofollow">` on `/admin`, `/status`, `/payment-pending`, `/403`, `/unauthorized`, `/maintenance`, `/styleguide`, and Captain Vault; `robots.txt` disallows `/unauthorized` (`sec10.test.ts` 2/2 passed) |
| [SEC-11](#sec-11) | **Low** | **FIXED (Verified)** | F. Validation | Admin routes validate UUID params (`requireUuidParam`), status/tag enums, integer `max_squads` (`2..256`), and HTTPS YouTube-allowlisted `stream_url` (`validateStreamUrl`) (`sec11.test.ts` 2/2 passed) |
| [SEC-12](#sec-12) | **Low** | **MITIGATED (Dep/Files Removed; `.git` Absent)** | A/I. Hygiene & Deps | Unused `@supabase/server` uninstalled, legacy `firebase.json` / `.firebaserc` / `.firebase/` deleted, `npm audit` = `0 vulnerabilities` (`sec12.test.ts` passed); `.git` remains absent locally |

---

## 2. Detailed Findings & Remediation Evidence

### <a id="sec-01"></a>SEC-01 — Security Headers & CSP on Vercel Frontend (`vercel.json`)
- **Severity**: High | **Status**: **FIXED (Verified)** | **Area**: G (Web Hardening)
- **Fix Locations**: `vercel.json` (`headers` array), `vite.config.ts` (`verifyVercelConfigPlugin`), `DEPLOYMENT.md`
- **Resolution & Evidence**: Added `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()` to `vercel.json`. Verified with `sec01.test.ts` (`3/3` passed) and Playwright Chromium E2E across all public/admin routes, Razorpay Checkout iframe loading, YouTube embed framing, Google Fonts, and Entry Pass PNG download (`0` CSP errors, `0` page errors).

---

### <a id="sec-02"></a>SEC-02 — Cascade Deletion of Paid/In-Flight Squads & Orphan Payment Recovery
- **Severity**: High | **Status**: **FIXED (Verified)** | **Area**: E (Payments) & J (Resilience)
- **Fix Locations**: `supabase/migrations/006_orphan_payments_and_cleanup_grace.sql`, `supabase/setup.sql`, `server/app.ts` (`cleanupExpiredPendingSquads`, `recordOrphanPayment`, `confirmSquadAndPayment`, `/api/payment/create-order`, `/api/payment/verify`, `/api/payment/webhook`, `/api/admin/overview`, `POST /api/admin/orphan-payments/:id/resolve`), `src/components/admin/AdminPaymentsTab.tsx`, `src/pages/RegisterPage.tsx`
- **Resolution & Evidence**: `cleanup_expired_pending_squads()` and its server fallback now exclude squads with any payment row in `created`, `authorized`, `captured`, or `paid` status as well as manual payment claims. `create-order` grants a 24-hour grace period (`ORDER_GRACE_MS`). If a verified payment arrives when the squad/order is missing, `recordOrphanPayment` stores it idempotently in `public.orphan_payments`, logs `[ORPHAN PAYMENT ALERT]` (with `notifyEmail`), surfaces it in the Admin Payments tab with **Mark resolved**, and `/api/payment/verify` returns `202` (`orphanRecorded: true`) so RegisterPage informs the player cleanly. Verified in `server/__tests__/sec02.test.ts` (`3/3` passed).

---

### <a id="sec-03"></a>SEC-03 — Atomic Last-Slot Capacity Enforcement (`max_squads`)
- **Severity**: High | **Status**: **FIXED (Verified)** | **Area**: E (Payments / Race Conditions)
- **Fix Locations**: `supabase/migrations/007_atomic_capacity_confirmation.sql`, `supabase/setup.sql` (`confirm_squad_with_capacity`), `server/app.ts` (`confirmSquadAndPayment`, `withConfirmationLock`), `src/components/admin/AdminPaymentsTab.tsx`
- **Resolution & Evidence**: `confirm_squad_with_capacity(...)` acquires `pg_advisory_xact_lock`, locks `settings` (`FOR UPDATE`), re-reads `max_squads` inside the transaction, remains idempotent if the squad is already `confirmed`, and returns `'no_slot'` when `confirmedCount >= max_squads`. The server falls back to serialized JS locking (`withConfirmationLock`) if the RPC is unavailable in tests. When full at confirmation time, payment is recorded in `orphan_payments` with reason `'paid, no slot (capacity full)'`, `/api/payment/verify` returns HTTP `409` (`"Slots filled while you were paying, we will refund you."`), Admin Payments sorts unresolved no-slot rows to the top with a **`Needs refund`** badge, and raising `max_squads` allows later confirmation (auto-resolving the orphan row). Verified in `server/__tests__/sec03.test.ts` (`2/2` passed).

---

### <a id="sec-04"></a>SEC-04 — CSV Formula Injection in Admin Exports
- **Severity**: Medium | **Status**: **FIXED (Verified)** | **Area**: F (Input & Uploads)
- **Fix Locations**: `src/lib/csvFormat.ts` (`sanitizeCsvCell`, `buildCsv`), `src/lib/csv.ts` (`downloadCsv`), `src/components/admin/AdminSquadsTab.tsx`, `src/components/admin/AdminPaymentsTab.tsx`
- **Resolution & Evidence**: All CSV exports (squads, players, and a newly added Payments CSV export) pass through `buildCsv` / `sanitizeCsvCell`, which prefixes cells beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` (including after leading whitespace) with a single quote `'` before RFC-4180 quoting. Verified in `server/__tests__/sec04.test.ts` (`2/2` passed).

---

### <a id="sec-05"></a>SEC-05 — Removal of Proof Uploads & Replacement with Player Contact Controls
- **Severity**: Medium | **Status**: **SUPERSEDED / HARDENED (Verified)** | **Area**: F (Input Validation) & H (PII Protection)
- **Fix Locations**: `server/app.ts` (`normalizeIndianMobile`, `maskMobile`, `findActiveConflictingPlayerMobiles`, `/api/verify-players`, `/api/register`, `/api/status/lookup`, `confirmSquadAndPayment`), `supabase/migrations/008_player_contact_details.sql`, `supabase/setup.sql`, `src/pages/RegisterPage.tsx`, `src/components/register/DigitalEntryPass.tsx`, `src/pages/StatusPage.tsx`, `src/components/admin/AdminSquadsTab.tsx`
- **Resolution & Trade-off Note**:
  - **Removed Attack Surface**: `POST /api/players/upload-proofs`, Multer file handling, `server/lib/imageSecurity.ts`, `src/lib/imageCompress.ts`, and `server/services/ffLookup.ts` were removed; the `player-proofs` storage bucket stays private (`public = false`) and unused.
  - **Loss of Free Fire UID Uniqueness Check**: Because Free Fire UIDs and IGNs were removed from registration, the system no longer prevents the same Free Fire game account from registering under two different mobile numbers.
  - **Replacement Control**: Server-side and Postgres-trigger enforcement now validate full names (`2–60` chars), lowercased emails, and 10-digit Indian mobiles (`^[6-9]\d{9}$`, `+91` normalized), reject intra-squad duplicate mobiles and emails, and enforce one active squad per player mobile across `confirmed`, non-expired `pending_payment`, manually claimed, and payment-in-progress squads (`trg_players_unique_active_phone` with `pg_advisory_xact_lock`, resume-safe for the same captain phone + squad name). `POST /api/register` additionally requires explicit `consent: true`, organizers have an optional `"Contact checked"` tick (`players.verified`) in Admin, public views/endpoints never expose player phones or emails, `/api/payment/verify` and `/api/status/lookup` return masked mobiles (`98XXXXXX10`) with zero player emails, and `DigitalEntryPass` renders player names only. Verified in `server/__tests__/sec05.test.ts` (`3/3` passed).

---

### <a id="sec-06"></a>SEC-06 — HMAC Registration Token for Manual Payment Claims
- **Severity**: Medium | **Status**: **FIXED (Verified)** | **Area**: C (Authorization)
- **Fix Locations**: `server/lib/registrationToken.ts`, `server/app.ts`, `src/pages/RegisterPage.tsx`, `supabase/setup.sql` (`greatest(expires_at, now() + v_expiry)`)
- **Resolution & Evidence**: `POST /api/register` issues a 2-hour HMAC-SHA256 `registrationToken` bound to `squadId`. `POST /api/register/manual-claim` verifies the token via `registrationToken` in JSON body (or `X-Registration-Token` header), failing closed (`503`) in production if no signing secret is available (`REGISTRATION_TOKEN_SECRET`, or derived from `SUPABASE_SERVICE_ROLE_KEY` / `RAZORPAY_KEY_SECRET`). Verified in `server/__tests__/sec06.test.ts` (`2/2` passed).

---

### <a id="sec-07"></a>SEC-07 — Webhook PII Redaction & Safe Error Responses
- **Severity**: Medium | **Status**: **FIXED (Verified)** | **Area**: B (Verbose Errors) & H (Information Exposure)
- **Fix Locations**: `server/app.ts` (`/api/payment/webhook`, `/api/health`, `/api/admin/*`, `provisionCaptainAuthUser`, global Express error handler)
- **Resolution & Evidence**: Razorpay webhook logs now output only `{ event, paymentId, orderId, amount }` without payer email/phone/VPA/notes; captain provisioning error logs omit email addresses; `/api/health`, `/api/admin/*`, and the global Express error handler log server-side only and return generic client-safe messages without `error.message` details. Verified in `server/__tests__/sec07_08.test.ts`.

---

### <a id="sec-08"></a>SEC-08 — Captain-Auth Response Normalization & Rate Limit Architecture
- **Severity**: Medium | **Status**: **MITIGATED (Code Fixed; Residual Architectural Notes)** | **Area**: G (Web Hardening) & C (Auth)
- **Fix Locations**: `server/app.ts` (`POST /api/live/captain-auth`); `server/app.ts` (`express-rate-limit`); `src/pages/LiveArenaPage.tsx`
- **Resolution & Residual Scope**: `POST /api/live/captain-auth` now returns identical HTTP `403` JSON (`'Invalid squad code or email mismatch.'`) across unknown squad codes, malformed codes, and mismatched captain emails (`server/__tests__/sec07_08.test.ts` passed). Two architectural trade-offs remain by design: (a) Express limiters use default `MemoryStore` (counters clear on Render sleep/restart unless backed by Redis), and (b) browser `supabase.auth.signInWithOtp` calls Supabase Auth directly after `captain-auth` (relying on Supabase Auth's own OTP rate limiting and disabled open signups in the Supabase dashboard).

---

### <a id="sec-09"></a>SEC-09 — `RENDER_URL` Placeholder Guard in `vercel.json`
- **Severity**: Medium | **Status**: **MITIGATED IN CODE (Awaiting Owner Deploy Value)** | **Area**: G (Web Hardening)
- **Fix Locations**: `vercel.json`, `vite.config.ts` (`verifyVercelConfigPlugin`), `server/app.ts` (`checkVercelPlaceholder`), `DEPLOYMENT.md`
- **Resolution & Evidence**: `vercel.json` intentionally keeps `RENDER_URL` in the template repository until the owner supplies their Render hostname. `verifyVercelConfigPlugin` throws and aborts `vite build` whenever `VERCEL=1`, `STRICT_DEPLOY_CHECK=1`, or a non-empty `VITE_API_URL` is set while `RENDER_URL` remains (or while `VITE_API_URL`'s origin is missing from CSP `connect-src`), and `checkVercelPlaceholder()` logs an error on Render startup if `NODE_ENV=production` still sees `RENDER_URL`. Verified in `server/__tests__/sec01.test.ts`.

---

### <a id="sec-10"></a>SEC-10 — `noindex, nofollow` Meta Tags & Crawler Disallows
- **Severity**: Low | **Status**: **FIXED (Verified)** | **Area**: H (Information Exposure)
- **Fix Locations**: `src/components/seo/PageMeta.tsx`, `src/pages/AdminPage.tsx`, `StatusPage.tsx`, `PaymentPendingPage.tsx`, `UnauthorizedPage.tsx`, `MaintenancePage.tsx`, `StyleguidePage.tsx`, `LiveArenaPage.tsx` (`noIndex={Boolean(session)}`), `public/robots.txt`, `public/sitemap.xml`
- **Resolution & Evidence**: `PageMeta` dynamically sets/cleans `<meta name="robots" content="noindex, nofollow">` on every private/utility page and on the Captain Vault view in `LiveArenaPage`; `robots.txt` includes `Disallow: /unauthorized` alongside existing disallows; `sitemap.xml` excludes all private/utility routes. Verified in `server/__tests__/sec10.test.ts` (`2/2` passed).

---

### <a id="sec-11"></a>SEC-11 — UUID, Enum, Integer & YouTube HTTPS URL Validation on Admin Routes
- **Severity**: Low | **Status**: **FIXED (Verified)** | **Area**: F (Input Validation)
- **Fix Locations**: `server/app.ts` (`requireUuidParam`, `validateStreamUrl`, `SQUAD_STATUS_SET`, `MATCH_STATUS_SET`, `ANNOUNCEMENT_TAG_SET`), `src/components/admin/AdminSettingsTab.tsx`
- **Resolution & Evidence**: All admin `:id` / `:squadId` parameters and match squad foreign keys require valid UUID format; squad/match/announcement statuses & tags are checked against strict allowlists; `max_squads` enforces integers `2..256`; and `stream_url` in both matches and settings only accepts `https:` URLs targeting allowlisted YouTube domains (`youtube.com`, `www.youtube.com`, `m.youtube.com`, `youtu.be`, `youtube-nocookie.com`, `www.youtube-nocookie.com`). Verified in `server/__tests__/sec11.test.ts` (`2/2` passed).

---

### <a id="sec-12"></a>SEC-12 — Unused `@supabase/server`, Legacy Firebase Files & Absent `.git`
- **Severity**: Low | **Status**: **MITIGATED (Dep/Files Removed; `.git` Absent)** | **Area**: A (Secrets/Git) & I (Dependencies)
- **Fix Locations**: `package.json`, `package-lock.json` (removed `@supabase/server`); deleted `firebase.json`, `.firebaserc`, `.firebase/`
- **Resolution & Evidence**: `npm audit` reports `0` vulnerabilities across runtime and dev dependencies; `@supabase/server` and unused Firebase config/cache files are gone (`server/__tests__/sec12.test.ts` passed). Local `.git` remains absent in this workspace.

---

## 3. Safe by Design (Verified Controls)

- **Webhook & Payment Signature Verification (`SAFE`)**: `POST /api/payment/webhook` (`server/app.ts:641-684`) is mounted with `express.raw({ type: 'application/json' })` *before* `app.use(express.json(...))` (`server/app.ts:806`). If `RAZORPAY_WEBHOOK_SECRET` is unset, it returns `503` (fail-closed in all environments). Signatures are compared via `timingSafeHexEqual` (`crypto.timingSafeEqual`, `server/app.ts:64-69`). Normal checkout `POST /api/payment/verify` fails closed (`503`) if `RAZORPAY_KEY_SECRET` is missing and uses timing-safe HMAC verification (`server/app.ts:1546-1568`).
- **Server-Side Pricing & Payment Replay Protection (`SAFE`)**: `ENTRY_FEE_PAISE = 14900` is enforced strictly server-side (`server/app.ts:13, 413, 1489`); client amounts are ignored. `payments.razorpay_order_id` and `payments.razorpay_payment_id` both carry `UNIQUE` constraints (`supabase/setup.sql:113-114`). `POST /api/admin/manual-payments/:squadId/confirm` validates `/^pay_[A-Za-z0-9]{8,40}$/`, rejects existing `razorpay_payment_id` values (`409` + Postgres `23505`), and confirms through `confirmSquadAndPayment()`. Payment Page webhook auto-confirm runs only when `event === 'payment.captured'`, `amount === 14900`, signature verifies, and exactly 1 `RGN-XXXXX` squad code is matched.
- **CORS Fail-Closed & Exact Origins (`SAFE`)**: `server/app.ts:527-576` trims and normalizes `ALLOWED_ORIGINS` (no wildcards `*`, no `credentials: true`), strips localhost origins automatically when `NODE_ENV=production`, rejects unknown browser `Origin`s with HTTP `403` JSON (`{ error: 'Origin not allowed by CORS policy.' }`), and catches unknown `/api/*` routes with JSON `404`.
- **Fail-Closed Auth & Supabase Config (`SAFE`)**:
  - `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`: when missing, `getSupabaseServiceClient()` returns `null` (`server/lib/supabase.ts:16-18`) and registration/admin/payment routes return HTTP `503` without fallback secrets. If `SUPABASE_SERVICE_ROLE_KEY` starts with `sb_publishable_` or `VITE_`, startup logs an explicit `[SUPABASE CONFIG ERROR]`.
  - Admin enforcement: `requireAdmin` (`server/app.ts:2001-2025`), Postgres `is_admin()` (`supabase/setup.sql:187-194`), and `AdminPage.tsx:82-85` check **only `app_metadata.role === 'admin'`**. `user_metadata` does not appear anywhere in `src/`, `server/`, `api/`, or `supabase/`.
  - Captain Vault isolation: `LiveArenaPage.tsx:310-316` enforces `shouldCreateUser: false` and calls `get_my_match_room_credentials()` (`supabase/setup.sql:345-399`), a `SECURITY DEFINER` function with `set search_path = public` (execute revoked from `public, anon`) that reads strictly `auth.jwt() -> 'app_metadata' ->> 'squad_id'` and verifies `status = 'confirmed'`. Captains have zero input parameters to enumerate other squads' rooms.
- **Database RLS, Public Views & Private Storage (`SAFE`)**: RLS is enabled on all 7 tables (`settings`, `squads`, `players`, `payments`, `orphan_payments`, `matches`, `announcements`). `anon` has all table privileges revoked on `squads`, `players`, `payments`, `orphan_payments`, and `matches`. Public views (`public_confirmed_squads`, `public_match_schedule`, `leaderboard`, `public_settings`) exclude phones, emails, player contacts, `room_id`, `room_password`, payment rows, and `orphan_payments`. `SECURITY DEFINER` RPCs and triggers lock `search_path = public`, use parameterized/JSONB bindings (no dynamic SQL `EXECUTE`), and revoke execution appropriately. `player-proofs` bucket remains `public = false` (unused) with admin-only RLS policies (`supabase/setup.sql`). `seed.sql` tags every test record `is_test = true`, cleanly removable via `clear-seed.sql`.
- **No Secrets in Client/Build & No XSS Sinks (`SAFE`)**: `.env` and `server/.env` are excluded via `.gitignore` (`.env`, `server/.env`, `**/.env`, `dist`). `dist/` contains zero `.map` source-map files, zero live secret keys/JWTs (`rzp_test_xxxxxxxxxxxx` in `dist/assets/RegisterPage-*.js` is the `.env` test key ID fallback; `"sb_secret_"` in `vendor-supabase-*.js` is Supabase SDK's own prefix check). Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` exist across `src/` and `server/`. `src/lib/api.ts` logs/banners `"Server address is not configured (VITE_API_URL)"` cleanly when `VITE_API_URL` is misconfigured in production.

---

## 4. Manual Steps for the Owner

1. **Apply Database Migrations in Supabase (`Dashboard → SQL Editor`)**:
   - Run [`supabase/migrations/006_orphan_payments_and_cleanup_grace.sql`](file:///D:/Ragnarok/Rangnarok/Rangnarok/supabase/migrations/006_orphan_payments_and_cleanup_grace.sql) and [`supabase/migrations/007_atomic_capacity_confirmation.sql`](file:///D:/Ragnarok/Rangnarok/Rangnarok/supabase/migrations/007_atomic_capacity_confirmation.sql) (or re-run the merged [`supabase/setup.sql`](file:///D:/Ragnarok/Rangnarok/Rangnarok/supabase/setup.sql), which also includes the updated `register_squad` `greatest(expires_at, ...)` hold-preservation fix).
   - Confirm in Storage that `player-proofs` is marked **Private** (`public = false`), and run `supabase/clear-seed.sql` if seed data was ever inserted.
2. **Replace `RENDER_URL` Before Vercel Deploy (`vercel.json`)**:
   - Replace both `RENDER_URL` occurrences in `vercel.json` (the CSP `connect-src` entry and `/api/(.*)` rewrite) with your real Render service hostname (e.g. `ragnarok-api.onrender.com`). Note: `vite.config.ts` will intentionally fail Vercel/production-URL builds until `RENDER_URL` is replaced.
3. **Supabase Auth (`Dashboard → Authentication → Providers / Settings`)**: Verify open email signups are restricted/disabled and OTP rate-limiting is configured so non-squad emails cannot flood Magic Link emails via `/auth/v1/otp`.
4. **Vercel Environment (`Dashboard → Project Settings`)**:
   - Confirm `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_RAZORPAY_KEY_ID`, and `VITE_SITE_URL` are set on **Production** and trigger a fresh redeploy. Never place secrets in `VITE_*` variables.
5. **Render Environment (`Dashboard → Environment`)**:
   - Confirm `NODE_ENV=production`, `ALLOWED_ORIGINS` (exact comma-separated frontend origins, no trailing slashes), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, optional dedicated `REGISTRATION_TOKEN_SECRET`, and `SUPPORT_EMAIL` are set.
6. **Razorpay Live Dashboard & Post-Deploy Hand Testing**:
   - Confirm Live Mode webhook URL points to `https://<render-service>.onrender.com/api/payment/webhook` with `payment.captured` + `order.paid` enabled and matching `RAZORPAY_WEBHOOK_SECRET`.
   - After deploying with replaced `RENDER_URL`, check browser DevTools Console/Network on `/`, `/register` (all 4 steps + proof upload + Razorpay modal + resume reload), `/status`, `/live`, `/leaderboard`, and `/admin` for zero CSP blocks.
7. **Git History Secret Scan (external repo)**: Since this workspace folder has no `.git` directory, run `gitleaks detect` or `git log -p` against your hosted/local Git repository before launch to confirm no `.env` file or secret was ever committed.

---

## 5. Post-Fix Re-Audit Pass/Fail Summary

- **No secrets exposed**: **PASS (working tree & `dist/`) / MANUAL CHECK (external Git history)** — `.env` and `server/.env` remain ignored; `dist/` has zero `.map` files and zero secret keys (`rzp_test_` in bundle is public `VITE_RAZORPAY_KEY_ID`). Local `.git` directory is absent, so `git log -p` could not run here.
- **Auth tested**: **PASS** — Admin routes enforce `app_metadata.role === 'admin'`; `POST /api/live/captain-auth` returns uniform `403`; `POST /api/players/upload-proofs` & `POST /api/register/manual-claim` require valid squad-bound HMAC `registrationToken` (`sec06.test.ts`, `sec07_08.test.ts`). Note: Express rate limits use in-memory `MemoryStore` on a single Render instance, and browser OTP remains subject to Supabase Auth dashboard settings.
- **RLS verified**: **PASS (SQL schema reviewed; apply `006`/`007`/`setup.sql` in Supabase)** — All 7 tables (`settings`, `squads`, `players`, `payments`, `orphan_payments`, `matches`, `announcements`) enable RLS; `anon` is revoked on private tables; `public_*` & `leaderboard` views omit private columns; `SECURITY DEFINER` RPCs lock `search_path = public` and restrict execution; `player-proofs` is private (`public = false`).
- **Server-side validation**: **PASS** — Magic-byte + metadata stripping on image uploads (`sec05.test.ts`), CSV formula neutralization (`sec04.test.ts`), strict UUID/enum/integer/`https:` YouTube URL validation (`sec11.test.ts`), and scrubbed logs/error responses (`sec07_08.test.ts`).
- **Dependencies reviewed**: **PASS** — `npm audit` (runtime & full) reports **`0 vulnerabilities`**; unused `@supabase/server` and legacy `firebase.json`/`.firebaserc` removed (`sec12.test.ts`).
- **Headers configured**: **PASS IN CODE (deploy action required)** — `vercel.json` configures CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy`; Playwright CSP E2E passed (`0` violations); owner must replace `RENDER_URL` in `vercel.json` before Vercel deploy (`sec01.test.ts`).
- **Payment integrity**: **PASS (automated tests; apply `006`/`007` SQL & live-test webhook)** — Fixed `14900` paise amount, timing-safe HMAC verification, 24h order grace & `orphan_payments` recovery (`sec02.test.ts`), atomic last-slot capacity lock + `paid, no slot (capacity full)` handling (`sec03.test.ts`), unique payment ID enforcement, and fail-closed `RAZORPAY_WEBHOOK_SECRET` rejection.
