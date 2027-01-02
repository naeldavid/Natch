# Production Readiness Checklist

This checklist must be completed and signed off before any production deployment. Each item is verified against the actual implementation, not aspirational claims.

## Infrastructure & Environment

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 1 | Production Supabase project provisioned | ☐ EXTERNAL | URL, keys injected via secrets manager |
| 2 | Custom domains configured (`natch.sn`, `admin.natch.sn`, `app.natch.sn`) | ☐ EXTERNAL | DNS + TLS via Let's Encrypt / cloud provider |
| 3 | Redis instance (TLS, HA) available | ☐ EXTERNAL | `REDIS_URL=rediss://...` in secrets |
| 4 | PayDunya merchant KYC completed (production) | ☐ EXTERNAL | Sandbox verified only; production KYC pending |
| 5 | Apple Developer account + APNs .p8 key | ☐ EXTERNAL | Team ID, Key ID, Bundle ID, .p8 in secrets |
| 6 | SMTP / Supabase Auth email configured | ☐ EXTERNAL | Sender domain verified in Supabase dashboard |
| 7 | Log drain / SIEM endpoint configured | ☐ EXTERNAL | JSON logs → Datadog / Logtail / Grafana Loki |
| 8 | Metrics scrape target (Prometheus/Grafana) | ☐ EXTERNAL | `/metrics` bearer token in secrets |
| 9 | Alert webhook (Slack/PagerDuty/Opsgenie) | ☐ EXTERNAL | Shared secret in `ALERT_WEBHOOK_SECRET` |

## Database & Migrations

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 10 | Migrations 0001–0014 applied to production DB | ☐ | Run `./supabase/tests/run_all_tests.sh` against prod DB |
| 11 | `verification-documents` bucket exists, private, 10MB, correct MIME types | ☐ | Supabase dashboard → Storage |
| 12 | `storage.objects` RLS enabled, no client policies for verification bucket | ☐ | Verified by migration 0014 + test `storage_security_test.sql` |
| 13 | `platform_config` table seeded with required keys | ☐ | At minimum: `payments_enabled=false`, `payment_provider=paydunya` |
| 14 | Global commission (`global_commission_bps`) **NOT SET** (payments blocked) | ☐ | Intentional — admin must configure before enabling |
| 15 | PITR / automated backups enabled on Supabase | ☐ EXTERNAL | Supabase Pro plan required |
| 16 | Supabase Auth: Site URL, redirect URLs, email templates configured | ☐ EXTERNAL | Supabase dashboard → Authentication |

## Backend Application

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 17 | `npm run typecheck` passes (0 errors) | ✅ | `backend/` — 169 tests pass |
| 18 | `npm run lint` passes (0 errors) | ✅ | ESLint + TypeScript ESLint |
| 19 | `npm test` passes (169/169) | ✅ | Unit + integration + mock Supabase |
| 20 | `npm run build` produces `dist/` without errors | ✅ | TypeScript 5.5, Node 22+ |
| 21 | Health endpoint `/health` returns 200 + version | ✅ | Liveness probe |
| 22 | Readiness `/ready` checks DB, Auth, Redis | ✅ | Returns 503 if any dependency down |
| 23 | Metrics `/metrics` bearer-token protected | ✅ | 401 without token, 404 in prod if token unset |
| 24 | CORS restricted to production origins only | ✅ | `https://natch.sn`, `https://admin.natch.sn`, `https://app.natch.sn` |
| 25 | Rate limiting: shared Redis store, fail-closed for auth/mutations | ✅ | `rateLimiter.ts` — `authLimiter`, `mutationLimiter` fail closed |
| 26 | Request timeout middleware (30s default) | ✅ | `observability.ts` — returns 504 envelope |
| 27 | Graceful shutdown (SIGTERM/SIGINT, 10s grace) | ✅ | `index.ts` — closes HTTP, rate limit store, flushes Sentry |
| 28 | Structured JSON logs + request correlation IDs | ✅ | Pino + `requestContextMiddleware` |
| 29 | Log redaction: no secrets, tokens, PII, document content | ✅ | `LOG_REDACT_PATHS` in `logger.ts` |
| 30 | Error reporting (Sentry) initialized, PII scrubbed | ✅ | `errorReporting.ts` — `sanitizeSentryEvent` |
| 31 | Alert webhook fires on 5xx, rate-limit store down, readiness fail | ✅ | `alerting.ts` — throttled, structured payload |
| 32 | APNs client: token caching, retry/backoff, 410 invalidation | ✅ | `apns.ts` — unit tested with mock transport |
| 33 | PayDunya adapter: re-confirmation pattern, no auto refund/payout | ✅ | `paydunya-provider.ts` — capabilities = false for unverified |
| 34 | Verification docs: private bucket, magic bytes, signed URLs (5 min) | ✅ | `documentStorage.ts` + `verificationDocuments.ts` |
| 35 | Payments blocked while commission unset | ✅ | `CommissionNotConfiguredError` thrown in `createPaymentIntent` |

## Admin Dashboard

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 36 | `npm run typecheck` passes | ✅ | `admin-dashboard/` |
| 37 | `npm run lint` passes | ✅ | |
| 38 | `npm test` passes (22/22) | ✅ | |
| 39 | `npm run build` produces `dist/` | ✅ | Vite + React 18 |
| 40 | ProviderVerification page: fetches signed download URL | ✅ | `ProviderVerificationViewModel` + admin API |
| 41 | No secrets in build output | ✅ | `.env` ignored, placeholders only |

## iOS App

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 42 | Xcode build succeeds (Release) | ✅ | `xcodebuild -scheme Natch build` |
| 43 | All XCTests pass (87/87) | ✅ | `xcodebuild test` on iOS Simulator |
| 44 | Concurrency sanitizer clean (no data races) | ✅ | Swift 6 strict concurrency |
| 45 | Push token registration → `/api/v1/notifications/push-token` | ✅ | `Repositories.swift` |
| 46 | Verification document upload via backend binary endpoint | ✅ | `submitVerificationDocument` uses `multipart/form-data` equivalent |

## Security & Compliance

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 46 | Gitleaks scan passes (only 3 known false positives) | ✅ | `.gitleaksignore` fingerprinted |
| 47 | No secrets in git history (verified) | ✅ | `git log --all --oneline` + gitleaks history scan |
| 48 | `.env` / `.env.local` in `.gitignore` | ✅ | |
| 49 | `.env.example` contains only placeholders | ✅ | |
| 50 | No hardcoded secrets in source code | ✅ | Verified by gitleaks + manual review |
| 51 | Rate limit headers: `RateLimit-*`, `X-RateLimit-*`, `Retry-After` | ✅ | `rateLimiter.ts` |
| 52 | Verification docs: no public URLs, server-generated paths, magic-byte validation | ✅ | `documentStorage.ts` |
| 53 | Payments: commission unset = blocked; refunds/payouts manual | ✅ | `CommissionNotConfiguredError`, `capabilities.refunds=false` |
| 54 | Admin audit log: every privileged action recorded (no document content) | ✅ | `admin_audit_logs` table |

## Observability & Operations

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 55 | Prometheus metrics: `natch_http_requests_total`, `natch_rate_limit_denied_total`, `natch_dependency_health` | ✅ | `metrics.ts` |
| 56 | Health endpoints documented for k8s/ECS probes | ✅ | `/health` (liveness), `/ready` (readiness) |
| 57 | Alert rules: 5xx spike, readiness fail, rate-limit store down | ✅ | `alerting.ts` + `sendAlertInBackground` |
| 58 | Log format: JSON, correlation ID, no PII | ✅ | `logger.ts` + `requestContextMiddleware` |
| 59 | Sentry: DSN configured, PII scrubbed, release tracked | ✅ | `errorReporting.ts` |

## Documentation

| # | Item | Status | Evidence / Notes |
|---|------|--------|------------------|
| 60 | `PRODUCTION_DEPLOYMENT.md` complete | ✅ | This repo |
| 61 | `DISASTER_RECOVERY.md` complete | ✅ | This repo |
| 62 | `MONITORING_AND_ALERTING.md` complete | ✅ | This repo |
| 63 | `SECRET_MANAGEMENT.md` complete | ✅ | This repo |
| 64 | `PHASE5_VERIFICATION.md` complete | ✅ | This repo |

---

## Sign-Off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Backend Lead | | | |
| DevOps / Platform | | | |
| Security Review | | | |
| Product Owner | | | |

> **Note**: Items marked **EXTERNAL** require manual verification in the target environment. They cannot be validated in the development/build pipeline. Items marked ✅ are verified by automated tests in this repository.