# RAGNAROK – THE LAST STAND: Security Audit Report (Post-Fix Re-Audit)

> **Audit Scope & Method**: Static code trace, automated security regression tests (`server/__tests__/sec*.test.ts`), build/typecheck/lint/audit checks, and Chromium CSP verification across the React/Vite frontend (`src/`, `index.html`, `public/`, `dist/`, `firebase.json`), Express API (`server/`, `render.yaml`), and Supabase SQL schema/policies (`supabase/`). No secrets were printed or retrieved, and no live production or real payment accounts were touched.
>
> **Post-Fix Status (2026-12-13)**: All approved remediations (`SEC-01` through `SEC-12`) have been implemented and updated for the player-contact & direct UPI QR payment architecture (`22/22` automated regression tests pass, `typecheck` / `typecheck:server` / `lint` / `build` exit `0`, `npm audit` reports `0` vulnerabilities, and zero secrets or XSS sinks appear in code or `dist/`).
>
> **Environment Note (Area A / Git)**: Managed cleanly on local git feature branches (`feat/player-contact-details`, `feat/upi-qr-payments`) branched from `main`.

---

## 1. Summary Table

| ID | Original Severity | Current Status | Area | Summary |
| --- | --- | --- | --- | --- |
| [SEC-01](#sec-01) | **High** | **FIXED (Verified)** | G. Web Hardening | Security headers, Content-Security-Policy, and route `noindex` added in `firebase.json` (Razorpay domains removed); `sec01.test.ts` passed |
| [SEC-02](#sec-02) | **High** | **FIXED (Verified)** | E/J. Payments & Resilience | Cleanup grants 48h unpaid hold & protects `submitted`/`paid` & `under_review` squads; `orphan_payments` recovery + Admin UI (`sec02.test.ts` passed) |
| [SEC-03](#sec-03) | **High** | **FIXED (Verified)** | E. Payments & Race Conditions | Atomic capacity lock (`confirm_squad_with_capacity` RPC + serialized JS lock) on admin UTR confirm; `paid, no slot (capacity full)` orphan logging + `Needs refund` badge (`sec03.test.ts` passed) |
| [SEC-04](#sec-04) | **Medium** | **FIXED (Verified)** | F. Input & Uploads | CSV formula injection neutralized (`sanitizeCsvCell`, `formatCsvPhoneCell`/`formatCsvTextCell`) across squads, players & UPI UTR CSV exports (`sec04.test.ts` passed) |
| [SEC-05](#sec-05) | **Medium** | **SUPERSEDED / HARDENED (Verified)** | F. Input Validation & PII | Removed `POST /api/players/upload-proofs` (`404`), `imageSecurity.ts`, and `ffLookup.ts`; Indian mobile normalization, active-squad uniqueness, consent validation, masked displays, and zero UTR/payer PII on public/lookup routes (`sec05.test.ts` passed) |
| [SEC-06](#sec-06) | **Medium** | **FIXED (Verified)** | C/F. Auth & Claims | 2h HMAC `registrationToken` (`server/lib/registrationToken.ts`) issued on `/register` and `/status/lookup` (pending squads) and enforced on `POST /api/payment/submit-utr`; UTR format, uniqueness, amount mismatch, admin-only, and idempotency enforced (`sec06.test.ts` passed) |
| [SEC-07](#sec-07) | **Medium** | **FIXED (Verified)** | B/H. Errors & Info Exposure | Removed Razorpay webhook (`404`); auth email scrubbed from logs; raw `error.message` omitted from `/api/health`, admin routes & global handler (`sec07_08.test.ts` passed) |
| [SEC-08](#sec-08) | **Medium** | **MITIGATED (Code Fixed; Residual Architectural Notes)** | G. Rate Limits & Enumeration | `/api/live/captain-auth` returns uniform HTTP `403` for unknown/malformed/mismatched codes (`sec07_08.test.ts` passed). Residual notes: `MemoryStore` resets on Render sleep/restart; client `signInWithOtp` relies on Supabase Auth rate limits & signup config |
| [SEC-09](#sec-09) | **Medium** | **MITIGATED IN CODE (Awaiting Owner Deploy Value)** | G. Web Hardening | `vite.config.ts` fails deploy builds (`STRICT_DEPLOY_CHECK=1` / `FIREBASE_DEPLOY=1` / `VITE_API_URL`) and `server/app.ts` logs an error on startup if `RENDER_URL` remains in `firebase.json` CSP `connect-src` (`sec01.test.ts` passed) |
| [SEC-10](#sec-10) | **Low** | **FIXED (Verified)** | H. Info Exposure | `PageMeta.tsx` sets `<meta name="robots" content="noindex, nofollow">` on `/admin`, `/status`, `/payment-pending`, `/403`, `/unauthorized`, `/maintenance`, `/styleguide`, and Captain Vault; `robots.txt` disallows `/unauthorized` (`sec10.test.ts` 2/2 passed) |
| [SEC-11](#sec-11) | **Low** | **FIXED (Verified)** | F. Validation | Admin routes validate UUID params (`requireUuidParam`), status/tag enums, integer `max_squads` (`2..256`), and HTTPS YouTube-allowlisted `stream_url` (`validateStreamUrl`) (`sec11.test.ts` 2/2 passed) |
| [SEC-12](#sec-12) | **Low** | **FIXED (Verified)** | A/I. Hygiene & Deps | Unused `@supabase/server`, `razorpay`, and `vercel.json` removed; `firebase.json` configured for Firebase Hosting; `npm audit` = `0 vulnerabilities` (`sec12.test.ts` passed) |

---

## 2. Detailed Findings & Remediation Evidence

### <a id="sec-01"></a>SEC-01 — Security Headers & CSP on Firebase Hosting (`firebase.json`)
- **Severity**: High | **Status**: **FIXED (Verified)** | **Area**: G (Web Hardening)
- **Fix Locations**: `firebase.json` (`headers` array), `vite.config.ts` (`verifyFirebaseConfigPlugin`), `DEPLOYMENT.md`
- **Resolution & Evidence**: Added `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `X-Robots-Tag: noindex, nofollow` on admin/utility routes in `firebase.json` (with Razorpay origins removed and SPA rewrite `** -> /index.html` only). Verified with `sec01.test.ts`.

---

### <a id="sec-02"></a>SEC-02 — Cascade Deletion of Submitted/Under-Review Squads & Orphan Payment Recovery
- **Severity**: High | **Status**: **FIXED (Verified)** | **Area**: E (Payments) & J (Resilience)
- **Fix Locations**: `supabase/migrations/006_orphan_payments_and_cleanup_grace.sql`, `supabase/migrations/009_upi_qr_payments.sql`, `supabase/setup.sql`, `server/app.ts` (`cleanupExpiredPendingSquads`, `recordOrphanPayment`, `confirmSquadAndPayment`, `POST /api/payment/submit-utr`, `POST /api/admin/orphan-payments/:id/resolve`), `src/components/admin/AdminPaymentsTab.tsx`, `src/pages/RegisterPage.tsx`
- **Resolution & Evidence**: Unpaid squads hold for 48 hours (`expires_at`); `POST /api/payment/submit-utr` extends `expires_at` by 30 days and marks `manual_payment_status = 'under_review'`. `cleanup_expired_pending_squads()` and its server fallback never delete squads with `submitted`/`created`/`authorized`/`captured`/`paid` payments or `under_review` status. Missing/no-slot edge cases are recorded idempotently in `public.orphan_payments` with `Needs refund` badges and Admin resolution actions. Verified in `server/__tests__/sec02.test.ts`.

---

### <a id="sec-03"></a>SEC-03 — Atomic Last-Slot Capacity Enforcement (`max_squads`)
- **Severity**: High | **Status**: **FIXED (Verified)** | **Area**: E (Payments / Race Conditions)
- **Fix Locations**: `supabase/migrations/007_atomic_capacity_confirmation.sql`, `supabase/migrations/009_upi_qr_payments.sql`, `supabase/setup.sql` (`confirm_squad_with_capacity`), `server/app.ts` (`confirmSquadAndPayment`, `POST /api/admin/payments/:id/confirm`, `withConfirmationLock`), `src/components/admin/AdminPaymentsTab.tsx`
- **Resolution & Evidence**: `confirm_squad_with_capacity(...)` acquires `pg_advisory_xact_lock`, locks `settings` (`FOR UPDATE`), re-reads `max_squads` inside the transaction, remains idempotent if already `confirmed`, and returns `'no_slot'` when `confirmedCount >= max_squads`. The server falls back to serialized JS locking (`withConfirmationLock`) if RPC is unavailable. When capacity is full on admin confirm, the payment is recorded in `orphan_payments` (`source: 'upi_qr'`, reason `'paid, no slot (capacity full)'`), `/api/admin/payments/:id/confirm` returns HTTP `409` with `Needs refund` status, and raising `max_squads` allows later confirmation (auto-resolving the orphan row). Verified in `server/__tests__/sec03.test.ts`.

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

### <a id="sec-06"></a>SEC-06 — HMAC Registration Token, UTR Submission & Admin Payment Verification Controls
- **Severity**: Medium | **Status**: **FIXED (Verified)** | **Area**: C (Authorization) & E (Payment Integrity)
- **Fix Locations**: `server/lib/registrationToken.ts`, `server/app.ts` (`/api/payment/submit-utr`, `/api/status/lookup`, `/api/admin/payments`, `/api/admin/payments/:id/confirm`, `/api/admin/payments/:id/reject`), `src/components/register/UpiPaymentBox.tsx`, `supabase/migrations/009_upi_qr_payments.sql`, `supabase/setup.sql`
- **Resolution & Evidence**: `POST /api/register` and `POST /api/status/lookup` (for `pending_payment` squads only after matching `squadCode + captain_phone`) issue a 2-hour HMAC-SHA256 `registrationToken` bound to `squadId`, failing closed (`503`) in production if no signing secret is set. `POST /api/payment/submit-utr` enforces valid `registrationToken`, validates 12-digit numeric UTR (space-stripped), blocks duplicate UTRs via `idx_payments_utr_unique` (`409` `"This transaction ID is already used by another squad"`), and never leaks UTRs or payer notes on any public/lookup endpoint. Admin confirm/reject require admin JWT (`requireAdminContext`), validate `:id` UUIDs (`sec11.test.ts`), enforce ₹149 amount-match check (`confirm_anyway` + written note required on mismatch), require rejection reasons (`>= 3` chars), stay idempotent, and record `confirmed_by` email + `confirmed_at`. Verified in `server/__tests__/sec06.test.ts`.

---

### <a id="sec-07"></a>SEC-07 — Safe Error Responses & Removed Razorpay Surface
- **Severity**: Medium | **Status**: **FIXED (Verified)** | **Area**: B (Verbose Errors) & H (Information Exposure)
- **Fix Locations**: `server/app.ts` (`/api/health`, `/api/admin/*`, `ensureCaptainAuthUser`, global Express error handler)
- **Resolution & Evidence**: Legacy Razorpay checkout, create-order, verify, webhook, and manual-claim routes are removed (`404` JSON); captain provisioning logs omit email addresses; `/api/health`, `/api/admin/*`, and the global Express error handler log server-side only and return generic client-safe messages without `error.message` details. Verified in `server/__tests__/sec07_08.test.ts`.

---

### <a id="sec-08"></a>SEC-08 — Captain-Auth Response Normalization & Rate Limit Architecture
- **Severity**: Medium | **Status**: **MITIGATED (Code Fixed; Residual Architectural Notes)** | **Area**: G (Web Hardening) & C (Auth)
- **Fix Locations**: `server/app.ts` (`POST /api/live/captain-auth`); `server/app.ts` (`express-rate-limit`); `src/pages/LiveArenaPage.tsx`
- **Resolution & Residual Scope**: `POST /api/live/captain-auth` now returns identical HTTP `403` JSON (`'Invalid squad code or email mismatch.'`) across unknown squad codes, malformed codes, and mismatched captain emails (`server/__tests__/sec07_08.test.ts` passed). Two architectural trade-offs remain by design: (a) Express limiters use default `MemoryStore` (counters clear on Render sleep/restart unless backed by Redis), and (b) browser `supabase.auth.signInWithOtp` calls Supabase Auth directly after `captain-auth` (relying on Supabase Auth's own OTP rate limiting and disabled open signups in the Supabase dashboard).

---

### <a id="sec-09"></a>SEC-09 — `RENDER_URL` Placeholder Guard in `firebase.json`
- **Severity**: Medium | **Status**: **MITIGATED IN CODE (Awaiting Owner Deploy Value)** | **Area**: G (Web Hardening)
- **Fix Locations**: `firebase.json`, `vite.config.ts` (`verifyFirebaseConfigPlugin`), `server/app.ts` (`checkFirebasePlaceholder`), `DEPLOYMENT.md`
- **Resolution & Evidence**: `firebase.json` intentionally keeps `RENDER_URL` in CSP `connect-src` until the owner supplies their Render hostname. `verifyFirebaseConfigPlugin` throws and aborts `vite build` whenever `STRICT_DEPLOY_CHECK=1`, `FIREBASE_DEPLOY=1`, `VERCEL=1`, or a non-empty `VITE_API_URL` is set while `RENDER_URL` remains (or while `VITE_API_URL`'s origin is missing from CSP `connect-src`), and `checkFirebasePlaceholder()` logs an error on Render startup if `NODE_ENV=production` still sees `RENDER_URL`. Verified in `server/__tests__/sec01.test.ts`.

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

### <a id="sec-12"></a>SEC-12 — Unused `@supabase/server`, `razorpay` & `vercel.json` Removed
- **Severity**: Low | **Status**: **FIXED (Verified)** | **Area**: A (Secrets/Git) & I (Dependencies)
- **Fix Locations**: `package.json`, `package-lock.json` (removed `@supabase/server` and `razorpay`); deleted `vercel.json`; added Firebase Hosting config (`firebase.json`, `.firebaserc`)
- **Resolution & Evidence**: `npm audit` reports `0` vulnerabilities across runtime and dev dependencies; `@supabase/server`, `razorpay`, and unneeded `vercel.json` are removed (`server/__tests__/sec12.test.ts` passed). Local git history is tracked on branches from `main`.

---

## 3. Safe by Design (Verified Controls)

- **UPI QR Integrity & UTR Uniqueness (`SAFE`)**: Expected amount (`ENTRY_FEE_PAISE = 14900`, ₹149) is strictly enforced server-side (`server/app.ts`); client QR/UPI links lock `am=149.00&tn=<squad_code>`. `payments.utr` enforces a case-insensitive unique index `idx_payments_utr_unique` (`lower(utr) where utr is not null`). `POST /api/payment/submit-utr` requires a valid squad-bound HMAC `registrationToken`, validates 12-digit numeric UTRs (`/^\d{12}$/`), and blocks duplicate or already-pending submissions (`409`). Admin confirmation requires `app_metadata.role === 'admin'`, explicitly blocks non-₹149 `amount_received` without `confirm_anyway: true` + a written `note`, and routes every confirmation through atomic `confirmSquadAndPayment()`.
- **CORS Fail-Closed & Exact Origins (`SAFE`)**: `server/app.ts:527-576` trims and normalizes `ALLOWED_ORIGINS` (no wildcards `*`, no `credentials: true`), strips localhost origins automatically when `NODE_ENV=production`, rejects unknown browser `Origin`s with HTTP `403` JSON (`{ error: 'Origin not allowed by CORS policy.' }`), and catches unknown `/api/*` routes with JSON `404`.
- **Fail-Closed Auth & Supabase Config (`SAFE`)**:
  - `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`: when missing, `getSupabaseServiceClient()` returns `null` (`server/lib/supabase.ts:16-18`) and registration/admin/payment routes return HTTP `503` without fallback secrets. If `SUPABASE_SERVICE_ROLE_KEY` starts with `sb_publishable_` or `VITE_`, startup logs an explicit `[SUPABASE CONFIG ERROR]`.
  - Admin enforcement: `requireAdmin` (`server/app.ts:2001-2025`), Postgres `is_admin()` (`supabase/setup.sql:187-194`), and `AdminPage.tsx:82-85` check **only `app_metadata.role === 'admin'`**. `user_metadata` does not appear anywhere in `src/`, `server/`, `api/`, or `supabase/`.
  - Captain Vault isolation: `LiveArenaPage.tsx:310-316` enforces `shouldCreateUser: false` and calls `get_my_match_room_credentials()` (`supabase/setup.sql:345-399`), a `SECURITY DEFINER` function with `set search_path = public` (execute revoked from `public, anon`) that reads strictly `auth.jwt() -> 'app_metadata' ->> 'squad_id'` and verifies `status = 'confirmed'`. Captains have zero input parameters to enumerate other squads' rooms.
- **Database RLS, Public Views & Private Storage (`SAFE`)**: RLS is enabled on all 7 tables (`settings`, `squads`, `players`, `payments`, `orphan_payments`, `matches`, `announcements`). `anon` has all table privileges revoked on `squads`, `players`, `payments`, `orphan_payments`, and `matches`. Public views (`public_confirmed_squads`, `public_match_schedule`, `leaderboard`, `public_settings`) exclude phones, emails, player contacts, `room_id`, `room_password`, payment rows, and `orphan_payments`. `SECURITY DEFINER` RPCs and triggers lock `search_path = public`, use parameterized/JSONB bindings (no dynamic SQL `EXECUTE`), and revoke execution appropriately. `player-proofs` bucket remains `public = false` (unused) with admin-only RLS policies (`supabase/setup.sql`). `seed.sql` tags every test record `is_test = true`, cleanly removable via `clear-seed.sql`.
- **No Secrets in Client/Build & No XSS Sinks (`SAFE`)**: `.env` and `server/.env` are excluded via `.gitignore` (`.env`, `server/.env`, `**/.env`, `dist`). `dist/` contains zero `.map` source-map files, zero secret keys/JWTs, and zero third-party payment SDK scripts (`"sb_secret_"` in `vendor-supabase-*.js` is Supabase SDK's own prefix check). Zero occurrences of `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` exist across `src/` and `server/`. `src/lib/api.ts` logs/banners `"Server address is not configured (VITE_API_URL)"` cleanly when `VITE_API_URL` is misconfigured in production.

---

## 4. Manual Steps for the Owner

1. **Apply Database Migrations in Supabase (`Dashboard → SQL Editor`)**:
   - Run `supabase/migrations/009_upi_qr_payments.sql` (or re-run the merged [`supabase/setup.sql`](file:///D:/Rangnarok/supabase/setup.sql)).
   - Set live `UPI_ID` and `UPI_PAYEE_NAME` in `src/config/event.ts` (and optionally add `public/images/upi-qr.png`), never including any bank account number.
2. **Replace `RENDER_URL` Before Firebase Deploy (`firebase.json`)**:
   - Replace `RENDER_URL` in `firebase.json` CSP `connect-src` with your real Render service hostname (e.g. `ragnarok-api.onrender.com`), and build with `VITE_API_URL=https://<your-render-service>.onrender.com`.
3. **Supabase Auth (`Dashboard → Authentication → Providers / Settings`)**: Verify open email signups are restricted/disabled and OTP rate-limiting is configured so non-squad emails cannot flood Magic Link emails via `/auth/v1/otp`.
4. **Firebase & Render Environment Cleanup**:
   - Delete removed variables (`VITE_RAZORPAY_KEY_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `FF_LOOKUP_URL`) from Render & local `.env` files.
   - Verify active frontend build vars (`VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`) and Render vars (`NODE_ENV=production`, `ALLOWED_ORIGINS`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, optional `REGISTRATION_TOKEN_SECRET`, `SUPPORT_EMAIL`).

---

## 5. Post-Fix Re-Audit Pass/Fail Summary

- **No secrets exposed**: **PASS (working tree & `dist/`)** — `.env` and `server/.env` remain ignored; `dist/` has zero `.map` files and zero secret keys.
- **Auth tested**: **PASS** — Admin routes enforce `app_metadata.role === 'admin'`; `POST /api/live/captain-auth` returns uniform `403`; `POST /api/payment/submit-utr` requires valid squad-bound HMAC `registrationToken` (`sec06.test.ts`, `sec07_08.test.ts`).
- **RLS verified**: **PASS (SQL schema reviewed; apply `009`/`setup.sql` in Supabase)** — All 7 tables enable RLS; `anon` is revoked on private tables; `public_*` & `leaderboard` views omit private columns, UTRs, and payer details; `SECURITY DEFINER` RPCs lock `search_path = public`; `player-proofs` stays private and unused.
- **Server-side validation**: **PASS** — Indian mobile normalization & active-squad uniqueness (`sec05.test.ts`), CSV formula neutralization + text-formatted UTRs/mobiles (`sec04.test.ts`), strict UUID/enum/integer/`https:` YouTube URL validation (`sec11.test.ts`), and scrubbed logs/error responses (`sec07_08.test.ts`).
- **Dependencies reviewed**: **PASS** — `npm audit` reports **`0 vulnerabilities`**; `@supabase/server`, `razorpay`, and `vercel.json` are removed (`sec12.test.ts`).
- **Headers configured**: **PASS IN CODE (deploy action required)** — `firebase.json` configures CSP (without Razorpay domains), HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `noindex` rules; owner must replace `RENDER_URL` in CSP `connect-src` before Firebase deploy (`sec01.test.ts`).
- **Payment integrity**: **PASS** — Server-enforced ₹149 (`14900` paise), 48h unpaid hold + 30-day review protection (`sec02.test.ts`), atomic last-slot capacity lock + `paid, no slot (capacity full)` handling (`sec03.test.ts`), global unique 12-digit UTR enforcement, amount mismatch gating, confirm/reject idempotency, and audit attribution (`confirmed_by`, `confirmed_at`, `reject_reason`) (`sec06.test.ts`).
