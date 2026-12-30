# Deployment

Natch is a monorepo with three deployables, each with a different target. This document describes how to build, configure and deploy each, and the order to do things in.

## Deployment targets

| Surface | Target | Why |
|---------|--------|-----|
| **Backend** | Node host (Railway / Render / Fly.io / a VPS) | Long-running Express server with webhook endpoints and a periodic sweep — not a good fit for serverless |
| **Admin dashboard** | Vercel (static SPA) | React/Vite build; `admin-dashboard/vercel.json` configures it |
| **iOS app** | TestFlight / App Store | Native App Store distribution |
| **Database** | Supabase (cloud) or self-managed PostgreSQL | Postgres + Auth + Storage + Realtime + RLS |

> The repository-root `vercel.json` is a monorepo fallback that builds the dashboard. The recommended setup is a Vercel project whose **Root Directory is `admin-dashboard`** (it carries its own `vercel.json`).

## 1. Database (Supabase)

### Option A — Supabase cloud
1. Create a Supabase project.
2. Copy the project URL, anon key and service-role key.
3. Apply migrations (either order works on a fresh project):
   ```bash
   cd backend
   supabase link --project-ref <ref>
   supabase db push
   ```
   Or apply `backend/supabase/migrations/0001…0011` via the SQL editor / `psql`.

### Option B — Local / self-managed PostgreSQL
```bash
createdb natch
psql -d natch -f backend/supabase/tests/setup_auth_shim.sql   # local auth shim
for f in backend/supabase/migrations/0*.sql; do psql -d natch -v ON_ERROR_STOP=1 -f "$f"; done
```
The auth shim emulates `auth.users` + `auth.uid()` for local testing; on Supabase these are provided natively.

### Verify
```bash
cd backend && ./supabase/tests/run_all_tests.sh
```

### Seed / configuration
Migration `0011` seeds launch categories and **non-secret** platform config. The **global commission is intentionally not seeded** — set it after deployment via the admin dashboard (Configuration) or:
```sql
-- only when the business has decided the rate (basis points; 1000 = 10%)
insert into public.platform_config (config_key, config_value, description)
values ('global_commission_bps', '{"value": 1000}', 'Global commission (bps)');
```
`payments_enabled` stays `false` until payment-provider merchant requirements are met.

## 2. Backend

### Environment variables (`backend/.env`)
See `backend/.env.example`. Required to boot:
```
SUPABASE_URL=...
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```
Optional (features degrade gracefully):
```
NODE_ENV=production
PORT=3000
API_URL=https://api.natch.sn
ADMIN_EMAILS=admin@natch.sn          # bootstrap admin promotion on login
CORS_ORIGINS=https://admin.natch.sn,https://app.natch.sn
PAYMENT_DEFAULT_PROVIDER=paydunya
PAYDUNYA_MASTER_KEY=...              # only when merchant-approved
PAYDUNYA_PRIVATE_KEY=...
PAYDUNYA_PUBLIC_KEY=...
PAYDUNYA_TOKEN=...
PAYDUNYA_SANDBOX=false
EMAIL_API_KEY=... EMAIL_FROM=...     # email notifications
APNS_KEY_ID=... APNS_TEAM_ID=... APNS_AUTH_KEY_PATH=...   # push
```

> **Never commit `.env`.** Only `.env.example` is tracked.

### Build & run
```bash
cd backend
npm ci
npm run build          # tsc -p tsconfig.build.json  → dist/
npm start              # node dist/index.js
```
Health check: `GET /health`.

### Deploy (example: Railway/Render)
- Build: `npm ci && npm run build`
- Start: `npm start`
- Set the environment variables above.
- Ensure the host exposes the webhook path `POST /api/v1/payments/webhooks/paydunya` (it reads the raw body).

### First admin
Add the operator email to `ADMIN_EMAILS`; it is promoted to `admin` on next login (and the promotion is audit-logged). Alternatively promote an existing user via SQL.

## 3. Admin dashboard

### Environment (`admin-dashboard/.env`)
```
VITE_API_URL=https://api.natch.sn
```

### Build
```bash
cd admin-dashboard
npm ci
npm run build          # → dist/
```

### Deploy to Vercel
- Project **Root Directory**: `admin-dashboard`
- Framework: Vite (auto-detected; `vercel.json` present)
- Build command: `npm run build` · Output: `dist`
- SPA rewrites are configured in `admin-dashboard/vercel.json`.

## 4. iOS app

### Prerequisites
- Xcode 16+, [XcodeGen](https://github.com/yonaskolb/XcodeGen).
- An Apple Developer account (for TestFlight/App Store + Sign In with Apple).

### Configure
The app reads `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `API_BASE_URL` from its Info.plist (see `ios/Natch/Sources/Core/DI/ServiceContainer.swift` → `Config`). Provide real values via a build-time Info.plist or xcconfig — **do not commit secrets**; the anon key is public-by-design, the service role key must never be embedded.

### Build
```bash
cd ios/Natch
xcodegen generate
open Natch.xcodeproj
```
Then archive and upload via Xcode (TestFlight/App Store).

> **Status caveat:** the build system is fixed, but the iOS **application source requires a data-layer rewrite** before it compiles and runs against this backend (duplicate model declarations, Stripe remnants, models misaligned with the API, mock data, stub screens). See [README](../README.md#ios-application-status) and [ROADMAP](ROADMAP.md). The backend contract is specified in [API.md](API.md).

## CI

`.github/workflows/ci.yml` runs on every push/PR to `main`:
- **backend**: typecheck, lint, tests
- **admin-dashboard**: typecheck, lint, tests, build
- **database**: migrations + RLS + RPC suites against a Postgres service container

iOS is intentionally **not** built or tested in CI: Xcode builds and unit tests run locally on the maintainer's Mac (`cd ios/Natch && xcodebuild -project Natch.xcodeproj -scheme Natch -destination 'platform=iOS Simulator,name=iPhone 17' build test`).

## Post-deployment checklist

- [ ] `/health` returns ok
- [ ] Migrations applied; `run_all_tests.sh` green
- [ ] First admin can log in to the dashboard
- [ ] `GET /platform/config` returns expected public config
- [ ] Global commission **set** (only when the business has decided)
- [ ] Payment provider merchant requirements met & capabilities verified → then enable `payments_enabled`
- [ ] CORS origins locked to production domains
- [ ] Secrets rotated and stored in the host's secret manager
- [ ] Backups / point-in-time recovery enabled on the database