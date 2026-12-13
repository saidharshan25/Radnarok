# RAGNAROK Backend & Supabase Local Setup

## 1. Apply the Supabase SQL Migration
1. Open your Supabase Dashboard → **SQL Editor** → **New Query**.
2. Paste and run [supabase/migrations/001_initial_schema.sql](../supabase/migrations/001_initial_schema.sql).
3. Verify tables (`squads`, `players`, `payments`, `matches`, `settings`) and views (`leaderboard`, `public_confirmed_squads`, `public_match_schedule`, `public_settings`) were created.

## 2. Configure Environment Variables
1. Copy `.env.example` to `.env`:
   ```powershell
   Copy-Item .env.example .env
   ```
2. Fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (found under Supabase → Project Settings → API).
   - **Security note**: Never expose `SUPABASE_SERVICE_ROLE_KEY` with a `VITE_` prefix.

## 3. Run Locally
Open two terminals in `d:\Rangnarok`:
- Terminal 1 (Express API on `http://localhost:3001`):
  ```powershell
  npm run dev:api
  ```
- Terminal 2 (Vite frontend on `http://localhost:5173`, proxies `/api/*` to `3001`):
  ```powershell
  npm run dev
  ```

## 4. Test Endpoints
- Health: `GET http://localhost:3001/api/health`
- Register squad: `POST http://localhost:3001/api/register`
- Check status: `GET http://localhost:3001/api/status/RGN-4F7K2`
