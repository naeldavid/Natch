# Production Infrastructure Audit (Phase 4)

Scope: repository inspection only. No production project, hosting provider,
Supabase dashboard, Apple developer account, email provider or DNS was
accessed. Items marked **external/unverified** must be checked in the real
production consoles before launch. This audit records current state honestly;
it does not claim production readiness.

## Summary of production blockers

| # | Severity | Finding | Required before production |
|---|----------|---------|----------------------------|
| 1 | Blocker | No backup/PITR configuration or restore drill is verifiable from the repository. | Enable Supabase backups/PITR, define retention, run and record a restore test. |
| 2 | Blocker | No centralized error reporting, metrics, alerting or log drain is configured; `/health` is static (does not probe DB/Auth). | Add error reporting/metrics/alerts, deep health/readiness checks, on-call runbook. |
| 3 | Blocker | Storage buckets and storage RLS policies are not created by migrations; `STORAGE_BUCKET_*` env vars are unused. Provider verification document upload accepts a client-supplied `file_path` string as metadata only. | Provision private buckets, storage policies and signed URL access; validate/move uploads server-side or document a real client upload flow; never trust client paths. |
| 4 | Blocker | PayDunya sandbox verification has not been run; no merchant credentials; webhook signature scheme, refunds, payouts and split support are unverified/manual. | Execute [PAYDUNYA_SANDBOX_VERIFICATION.md](PAYDUNYA_SANDBOX_VERIFICATION.md) with the real merchant account and keep `payments_enabled=false` until passed. |
| 5 | Blocker | Push notifications are not implemented: `APNS_*` config is parsed but `dispatchPush` only logs and skips delivery even when configured. | Implement/verify APNs HTTP/2 provider-token delivery or explicitly ship without push and remove misleading config; test on real devices. |
| 6 | Blocker | No admin API transitions provider payment accounts to `ready`; provider submission leaves them `pending` and payment is then blocked. | Define an audited admin activation workflow (or documented manual operating procedure) and test it; avoid ad-hoc production SQL. |
| 7 | High | Rate limiting is in-memory per process, keyed on IP + User-Agent, and resets on restart. Multi-instance deployments do not share counters; changing User-Agent bypasses the per-client bucket. | Add shared rate-limit store/edge/WAF limits, include authenticated user identity where relevant, and review proxy/trust settings. |
| 8 | High | No production migration deployment automation/permissions; remote Supabase migrations are blocked locally by missing CLI login/DB credentials. | Establish controlled migration procedure with backup, dry-run/staging, and rollback plan. |
| 9 | High | Transactional email (`EMAIL_*`) is parsed but unused by the backend; Supabase Auth email templates/SMTP/redirect URLs are outside the repo and unverified. | Configure and test Supabase Auth SMTP/templates and production redirect URLs; verify reset/verification deliverability. |
| 10 | High | `ADMIN_EMAILS` auto-promotes matching accounts on login; admin MFA/SSO depends on external Supabase settings that are not in the repository. | Keep `ADMIN_EMAILS` minimal/empty after bootstrap, confirm Supabase email confirmation + MFA settings, restrict Supabase dashboard access. |
| 11 | Medium | No `backend/supabase/config.toml` or storage/auth config checked in; Supabase project settings are undocumented. | Document production Supabase settings (auth providers, redirects, JWT expiry, rate limits, storage, backups) in ops runbook. |
| 12 | Medium | CI does not deploy, does not run remote migrations, and does not run the E2E suite (which needs external Supabase Auth + local PostgreSQL/PostgREST). | Add deployment pipeline/smoke tests and decide how E2E runs in a controlled environment. |
| 13 | Medium | `backend/.env.example` previously advertised removed Stripe variables and unused env values. | Cleaned in this change (see below); ensure hosting secret stores do not retain stale/duplicate settings. |

## Detailed findings

### 1. Backend environment variables

`backend/src/config/index.ts` validates required/optional variables with Zod
and fails fast on missing `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`.

- **Application:** `NODE_ENV`, `PORT`, `API_URL`, `CORS_ORIGINS`,
  `ADMIN_EMAILS`.
- **Supabase:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`. `SUPABASE_REMOTE_URL` and
  `SUPABASE_JWT_SECRET` are used by local tooling (`dev:local`, gateway, E2E
  harness), not by the backend runtime.
- **Optional/integration placeholders parsed by config:** `EMAIL_API_KEY`,
  `EMAIL_FROM`, `EMAIL_REPLY_TO`, `APNS_KEY_ID`, `APNS_TEAM_ID`,
  `APNS_BUNDLE_ID`, `APNS_AUTH_KEY_PATH`, `APNS_USE_SANDBOX`,
  `STORAGE_BUCKET_*`.
  - `EMAIL_*`: no email sender implementation found in `src/` (only config
    parsing). Supabase Auth is used for password reset/verification emails.
  - `APNS_*`: `dispatchPush` returns early when unconfigured and only logs
    `push delivery implementation pending credentials verification` when
    configured — no network delivery.
  - `STORAGE_BUCKET_*`: no upload/download/storage policy code uses these
    values.
- **PayDunya:** `PAYMENT_DEFAULT_PROVIDER` default `paydunya`,
  `PAYDUNYA_MASTER_KEY`, `PAYDUNYA_PRIVATE_KEY`, `PAYDUNYA_PUBLIC_KEY`,
  `PAYDUNYA_TOKEN`, `PAYDUNYA_SANDBOX` (default true). Adapter activates only
  when all four keys are present.
- **Business settings are DB-backed:** global commission, payout minimum,
  payment provider, booking/cancellation windows live in `platform_config`.
  `.env.example` was corrected to remove removed Stripe keys and unused
  `JWT_SECRET`, `ENCRYPTION_KEY`, `GLOBAL_COMMISSION_RATE`,
  `MIN_PAYOUT_AMOUNT_XOF`, `MAX_BOOKING_ADVANCE_DAYS`,
  `CANCELLATION_WINDOW_HOURS`, `PLATFORM_*` duplicates. Ensure production
  environment variables come from a secret manager and contain only values the
  code actually reads.

### 2. Supabase configuration, backups, migrations

- Migrations live in `backend/supabase/migrations/0001`–`0013` and are tested
  on fresh local PostgreSQL with an auth shim. There is **no**
  `backend/supabase/config.toml` and no storage bucket/policy migration.
- Auth settings (email confirmation, Apple provider secrets/JWKS, redirect
  URLs, JWT expiry, rate limits, custom SMTP) are external to the repository
  and **unverified**.
- `setup_auth_shim.sql` is only a local test shim; it is not a production auth
  configuration.
- Backups: no backup, PITR, retention or restore script/configuration in the
  repository. Supabase backup status cannot be confirmed from local checks.
- Remote migrations could not be applied or validated because Supabase CLI
  login/DB credentials are unavailable; do not assume the remote database has
  migrations 0012/0013 until verified.
- `dev-local.mjs` now verifies local migration state using
  `public.natch_schema_migrations` and per-migration markers; legacy
  non-contiguous state is rejected rather than guessed. This is local tooling,
  not a production migration approval.

### 3. Monitoring and error reporting

- Logging: `pino` JSON to stdout in test/production (`pino-pretty` in
  development), plus `morgan` request logging forwarded into pino. Request IDs
  (`X-Request-ID`) are generated/propagated.
- No Sentry/OpenTelemetry/Prometheus/metrics endpoint or alerting integration
  in the repository or deployment config.
- `GET /health` returns static `{status:'ok', version, environment}` without
  checking database connectivity, Auth, PostgREST or background sweep health.
- Background sweep: in-process `setInterval` every 10 minutes calls
  `expireStaleBookings`; failures are logged, not alerted. Multi-instance
  deployments run it from each instance (intended idempotent operation).
- Payment webhooks log processed/reason, but there is no dashboard/alert for
  unknown references, repeated failures or stuck pending payments.

### 4. Rate limiting

- Implemented in `backend/src/middleware/rateLimiter.ts` with an in-memory
  `Map`: global `apiLimiter` 120/min/IP+UA, `authLimiter` 10/min on
  register/login/Apple/password reset, `searchLimiter` 30/min, `mutationLimiter`
  60/min on write routes, `webhookLimiter` 100/min.
- Key is `req.ip` + hash of `User-Agent`; `app.set('trust proxy', 1)`.
  Consequences: a client can change its User-Agent to reset its bucket;
  `X-Forwarded-For` handling depends on exactly one trusted proxy hop; counters
  are not shared across instances and reset on process restart.
- No account-lockout or CAPTCHA layer in the backend; login/password-reset rate
  limits are per IP+UA only.

### 5. CORS

- `cors()` is configured with an explicit origin array (`config.corsOrigins`),
  `credentials: true`, and allowed headers `Content-Type`, `Authorization`,
  `Idempotency-Key`, `X-Request-ID`.
- Default production origins are `https://natch.sn`,
  `https://admin.natch.sn`, `https://app.natch.sn`; override with
  `CORS_ORIGINS`. Verify these are the actual production domains and that no
  `*` origin is configured. Mobile clients are not protected by CORS; bearer
  authentication and rate limiting govern them.

### 6. Secret management

- Secrets are environment variables; `.env` is gitignored and untracked
  (verified by repository status / ignore patterns). Client apps receive only
  Supabase anon key and API base URLs, not service-role or PayDunya keys.
- No secret-manager client or secret-scanning CI step exists in the repository;
  production injection/rotation is an external operational requirement.
- PayDunya creation failures log provider response data (not request headers),
  but logs may contain customer PII; establish log access control/retention.
- Local `backend/.env` was used only for tests; its placeholder PayDunya keys
  are not valid credentials. Rotate any real keys before production if they
  were ever shared outside a secret store.

### 7. Admin access

- All `/api/v1/admin/*` routes are mounted under `requireAuth` +
  `requireRole('admin')`. The role comes from the server-side `users.role`
  column; the admin dashboard client cannot self-promote.
- Bootstrap: emails listed in `ADMIN_EMAILS` are promoted to `admin` on login
  and the promotion is written to `admin_audit_logs`. This depends on Supabase
  Auth confirming the email before login. Recommended production posture:
  bootstrap one admin, then remove `ADMIN_EMAILS`, enforce MFA in Supabase
  Auth/SSO, restrict dashboard/project access, and rely on audited admin
  actions. Direct Supabase SQL access bypasses API audit logs and must be
  tightly controlled.
- Suspension/reactivation and privileged mutations are audited and verified in
  E2E; suspension blocks existing tokens (403) and new logins (401).
- No dedicated admin approval route exists for activating provider payment
  accounts (`account_status` -> `ready`), and no admin UI/API for storage
  document preview exists. Treat manual DB edits as an operational risk until a
  reviewed workflow is implemented.

### 8. Storage policies

- No migration creates Supabase Storage buckets or `storage.objects` policies;
  no signed-upload/signed-download endpoint exists in the backend.
- `submitVerificationDocument` accepts `filePath` (string ≤500 chars) from the
  client and stores metadata (`file_name`, `mime_type`, `file_size_bytes`) in
  `provider_verification_documents`. Provider-own/admin RLS governs the table
  rows, but object-level access depends entirely on externally provisioned
  bucket policies.
- Security documentation previously claimed uploads are backend-mediated and
  live in a private bucket. That is **not implemented in this repository**.
  Before production: create private buckets for verification docs (and
  services/avatars/chat attachments as used), enable storage RLS with
  owner/admin scoping, use short-lived signed URLs, validate MIME/size on the
  server, and test that other users cannot read objects.

### 9. APNs and email

- **APNs:** `push_tokens` table and registration endpoint exist and are tested;
  in-app notifications are created, listed, marked read, and E2E-tested.
  Actual APNs delivery is not implemented (`dispatchPush` just logs/skips).
  `APNS_USE_SANDBOX` defaults true unless `"false"` — production must set
  credentials and implement HTTP/2 ES256 provider-token delivery, handling
  invalid-token cleanup and delivery failures.
- **Email:** backend `EMAIL_*` vars are unused; Supabase Auth `resetPasswordForEmail`
  and `resend` are called for password reset/verification emails. Production
  SMTP/templates/sender domain (SPF/DKIM) and redirect URLs must be configured
  and verified in Supabase. There are no booking/payment transactional emails
  from the backend.

### 10. Deployment procedures

- Targets documented in [DEPLOYMENT.md](DEPLOYMENT.md): Node host for backend,
  Vercel for admin dashboard (`admin-dashboard/vercel.json`, root fallback),
  Supabase/PostgreSQL for DB, TestFlight/App Store for iOS.
- CI (`.github/workflows/ci.yml`): backend typecheck/lint/test/build,
  admin-dashboard typecheck/lint/test/build, and database fresh DB RLS/RPC
  suites. iOS is local-only by design. E2E is not in CI.
- No deployment workflow, environment promotion, smoke-test step, rollback
  automation, or remote migration job exists. No `Dockerfile`/`Procfile` for
  backend. Production release currently relies on manual host configuration.
- Local launcher/seed safety: `dev:local` rejects `NODE_ENV=production`, requires
  Supabase exec config and `TEST_USER_PASSWORD`, validates the exact loopback
  seed target, and passes explicit opt-in only after validation. Seed target
  validation rejects production, non-loopback/remote hosts unless
  `SEED_REMOTE_DEV=true` + exact `SEED_REMOTE_HOSTS` allowlist, embedded
  credentials, unsupported schemes, port 0, explicit default ports, and
  malformed ports. 47 seed/launcher/migration-planner tests pass; existing
  remote accounts are protected by `protectExistingUser` (no admin downgrade,
  no reactivation of suspended users).

## What was verified locally vs. what remains external

Verified in this repository/local environment:
- Migrations 0001–0013 fresh install, 0011→0013 upgrade, 0012/0013 re-execution,
  transactional rollback behavior (see [PHASE4_VERIFICATION.md](PHASE4_VERIFICATION.md)).
- DB RLS/RPC suites, backend unit/api integration tests, admin tests, local iOS
  unit tests (including new concurrent refresh single-flight tests), local
  seed/launcher tests, and full isolated HTTP E2E with mock payments.

Unverified / external:
- Supabase cloud production settings, backups, PITR, Auth SMTP/templates,
  storage buckets/policies, dashboard access/MFA.
- PayDunya sandbox and merchant capabilities.
- APNs delivery on real devices, Apple credentials.
- Hosting provider secrets, TLS/DNS, log drain/alerting, WAF/rate limits,
  restore drills, and any real payment transaction.
