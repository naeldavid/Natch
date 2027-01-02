# Production Deployment Procedures

This document describes the exact steps required to deploy Natch to production infrastructure. All procedures are documented honestly — external dependencies that cannot be verified in the current environment are explicitly marked.

## Prerequisites (External — Cannot Be Verified Locally)

| Component | Status | Notes |
|-----------|--------|-------|
| Supabase Project (Production) | **EXTERNAL** | Must be provisioned separately. Project URL, anon key, service role key required. |
| Custom Domain & TLS | **EXTERNAL** | `natch.sn`, `admin.natch.sn`, `app.natch.sn` — DNS + TLS certificates via Let's Encrypt or cloud provider. |
| Redis Instance (Shared Rate Limiting) | **EXTERNAL** | Managed Redis (e.g., Upstash, AWS ElastiCache, Azure Cache). `REDIS_URL` with `rediss://` for TLS. |
| PayDunya Merchant Account | **EXTERNAL** | Sandbox verified, production KYC completed. Four credentials: Master Key, Private Key, Public Key, Token. |
| Apple Developer Account (APNs) | **EXTERNAL** | Team ID, Key ID, Bundle ID, .p8 private key. Production push certificate. |
| SMTP / Transactional Email | **EXTERNAL** | Supabase Auth handles verification/reset emails. Custom sender domain configured in Supabase dashboard. |
| Log Drain / SIEM | **EXTERNAL** | Structured JSON logs shipped to Datadog, Logtail, or similar. |
| Metrics Scrape Target | **EXTERNAL** | Prometheus/Grafana or hosted equivalent (Grafana Cloud, Datadog). |
| Alert Webhook | **EXTERNAL** | Slack, PagerDuty, Opsgenie, or generic HTTP endpoint with shared secret. |

## Infrastructure Configuration (Source of Truth)

All business-tunable parameters live in the **database** (`platform_config` table), NOT in environment variables:

| Key | Description | Default (if unset) |
|-----|-------------|---------------------|
| `payments_enabled` | Global payments on/off | `false` |
| `payment_provider` | Active payment adapter | `paydunya` |
| `global_commission_bps` | Platform commission (basis points) | **UNSET — payments blocked until configured** |
| `min_payout_amount_xof` | Minimum provider payout | `5000` |
| `max_booking_advance_days` | Max booking horizon | `90` |
| `cancellation_window_hours` | Free cancellation window | `24` |
| `payment_expiry_minutes` | Payment link TTL | `1440` (24h) |

> **Critical**: The backend refuses to process payments while `global_commission_bps` is unset. An administrator MUST configure it before enabling payments.

## Environment Variables (Production)

Required at container/process start:

```bash
# Application
NODE_ENV=production
PORT=3000
API_URL=https://natch.sn
TRUST_PROXY_HOPS=1

# Supabase (Production project)
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
ADMIN_EMAILS=admin1@example.com,admin2@example.com
CORS_ORIGINS=https://natch.sn,https://admin.natch.sn,https://app.natch.sn

# Redis (Required in production)
REDIS_URL=rediss://:<password>@<host>:<port>
RATE_LIMIT_KEY_PREFIX=natch:rl
RATE_LIMIT_OUTAGE_MODE=closed

# Observability
SENTRY_DSN=https://<key>@o<org>.ingest.sentry.io/<project>
SENTRY_ENVIRONMENT=production
SENTRY_RELEASE=<git-sha>
SENTRY_TRACES_SAMPLE_RATE=0.1
ALERT_WEBHOOK_URL=https://alerts.example.com/webhook
ALERT_WEBHOOK_SECRET=<shared-secret>
METRICS_TOKEN=<long-random-token>
HEALTH_CHECK_TIMEOUT_MS=3000
REQUEST_TIMEOUT_MS=30000
SHUTDOWN_GRACE_MS=10000

# Email (Supabase Auth handles emails; this is for future backend emails)
EMAIL_API_KEY=<sendgrid-or-mailgun-key>
EMAIL_FROM=noreply@natch.sn
EMAIL_REPLY_TO=support@natch.sn

# APNs (Apple Push Notifications)
APNS_KEY_ID=<key-id>
APNS_TEAM_ID=<team-id>
APNS_BUNDLE_ID=sn.natch.app
APNS_AUTH_KEY_P8=<base64-or-multiline-pem>
APNS_USE_SANDBOX=false
APNS_REQUEST_TIMEOUT_MS=5000

# PayDunya (Production credentials)
PAYMENT_DEFAULT_PROVIDER=paydunya
PAYDUNYA_MASTER_KEY=<master-key>
PAYDUNYA_PRIVATE_KEY=<private-key>
PAYDUNYA_PUBLIC_KEY=<public-key>
PAYDUNYA_TOKEN=<token>
PAYDUNYA_SANDBOX=false
PAYDUNYA_REQUEST_TIMEOUT_MS=10000

# Storage
STORAGE_BUCKET_PROVIDER_AVATARS=provider-avatars
STORAGE_BUCKET_SERVICE_IMAGES=service-images
STORAGE_BUCKET_VERIFICATION_DOCS=verification-documents
STORAGE_BUCKET_CHAT_ATTACHMENTS=chat-attachments
STORAGE_DRIVER=supabase
VERIFICATION_DOCUMENT_MAX_BYTES=10485760
VERIFICATION_DOCUMENT_URL_TTL_SECONDS=300
# VERIFICATION_DOCUMENT_SIGNING_SECRET not used in production (Supabase driver)
```

## Database Migrations

1. **Fresh Deploy**: Apply migrations `0001` through `0014` in order to a clean PostgreSQL database.
2. **Upgrade**: Apply only the new migration (`0014` at time of writing). Migration `0014` is idempotent — safe to re-run.
3. **Verification**: Run `./supabase/tests/run_all_tests.sh` against the target database (requires `psql`, `createdb`, `dropdb`).

> Migration `0014` provisions the private `verification-documents` Supabase Storage bucket with size/MIME restrictions and enables RLS on `storage.objects` with **no client policies** — only the backend service role can access objects.

## Deployment Steps

### 1. Prepare Artifacts

```bash
# Backend
cd backend
npm ci
npm run build        # TypeScript -> dist/
npm run typecheck
npm run lint
npm test             # 169 tests must pass

# Admin Dashboard
cd ../admin-dashboard
npm ci
npm run build        # Vite -> dist/
npm run typecheck
npm run lint
npm test             # 22 tests must pass
```

### 2. Database

```bash
# On target PostgreSQL (Supabase or self-hosted)
# Fresh:
psql -d <target_db> -f supabase/tests/setup_auth_shim.sql
for f in supabase/migrations/0*.sql; do psql -d <target_db> -f "$f"; done

# Upgrade (idempotent):
psql -d <target_db> -f supabase/migrations/0014_private_verification_documents.sql
```

### 3. Supabase Storage & Auth

- Verify bucket `verification-documents` exists, is **private**, size limit `10MB`, MIME types: `image/jpeg`, `image/png`, `image/webp`, `application/pdf`.
- Confirm `storage.objects` RLS enabled, **no policies** for `verification-documents` bucket.
- Configure Supabase Auth: Site URL, redirect URLs, email templates (verification, password reset), SMTP sender domain.
- Enable Realtime for `notifications` table (for in-app delivery).

### 4. Deploy Backend

```bash
# Container/VM with Node.js 22+
# Environment variables injected via platform secrets manager
NODE_ENV=production node dist/index.js

# Health checks:
curl -f https://natch.sn/health          # Liveness (200)
curl -f https://natch.sn/ready           # Readiness (200 when DB/Auth/Redis up)
curl -H "Authorization: Bearer <METRICS_TOKEN>" https://natch.sn/metrics  # Prometheus scrape
```

### 5. Deploy Admin Dashboard

Static files served via CDN (Cloudflare Pages, Vercel, Netlify, or nginx + CloudFront):

```bash
# Build output in admin-dashboard/dist/
# Configure SPA fallback to /index.html
# Set CSP headers appropriate for React app
```

### 6. iOS App Store

- Archive via Xcode 15+ with `Natch` scheme.
- Upload to App Store Connect.
- Configure push notifications entitlement with production APNs certificate.
- TestFlight → App Store review.

## Post-Deploy Verification (Smoke Tests)

| Test | Command | Expected |
|------|---------|----------|
| Health | `curl -f https://natch.sn/health` | `{"status":"ok"}` |
| Readiness | `curl -f https://natch.sn/ready` | `{"ready":true,"checks":{"database":"up","auth":"up","rateLimit":"up"}}` |
| Metrics | `curl -H "Auth: Bearer <TOKEN>" https://natch.sn/metrics` | Prometheus format, `natch_http_requests_total` present |
| CORS | `curl -H "Origin: https://app.natch.sn" -H "Access-Control-Request-Method: POST" -X OPTIONS https://natch.sn/api/v1/auth/login` | `204` with `Access-Control-Allow-Origin: https://app.natch.sn` |
| Rate Limit | `for i in {1..15}; do curl -s -o /dev/null -w "%{http_code}\n" https://natch.sn/api/v1/auth/login; done` | First 10: `400`/`401`, Next 5: `429` |
| Auth Login | `curl -X POST https://natch.sn/api/v1/auth/login -d '{"email":"test@test.sn","password":"x"}'` | `401` (invalid creds) not `500` |
| Storage (Admin) | `curl -H "Auth: Bearer <ADMIN_TOKEN>" https://natch.sn/api/v1/admin/providers/<id>/verification/documents/<docId>/download` | Signed URL returned, not public URL |

## Rollback Procedure

1. **Backend**: Deploy previous Docker image / release artifact. Database migrations are backward-compatible (additive only). If migration `0014` causes issues, it can be reverted by dropping the `checksum_sha256` column and the `verification-documents` bucket (data loss for uploaded documents).
2. **Admin Dashboard**: Revert CDN to previous build. No database changes.
3. **Database**: Point-in-time recovery (PITR) via Supabase/PostgreSQL backup. See `DISASTER_RECOVERY.md`.

## Known Limitations / Unverified External Dependencies

| Area | Status | Mitigation |
|------|--------|------------|
| PayDunya Production | **UNVERIFIED** | Sandbox only. Production KYC required. Payments disabled until commission configured. |
| APNs Delivery | **UNVERIFIED** | No Apple Developer account in build env. Code paths tested with mock transport. |
| Supabase PITR/Backups | **EXTERNAL** | Assumed available on paid Supabase plan. Not tested. |
| SMTP Delivery | **EXTERNAL** | Supabase Auth handles emails. Custom sender requires domain verification in Supabase dashboard. |
| Redis HA | **EXTERNAL** | Managed Redis assumed. Failover behavior not tested. |
| Log/Metric Retention | **EXTERNAL** | Configured in observability platform. |

## Security Notes

- No secrets in repo. `.env` ignored. `.env.example` contains placeholders only.
- Gitleaks scan passes (3 historical false positives in test fixtures, fingerprinted in `.gitleaksignore`).
- Rate limiting: shared Redis store, fail-closed for auth/mutations.
- Verification documents: private bucket, server-generated paths, magic-byte validation, signed URLs (5 min TTL).
- Payments: commission unset = blocked. Refunds/payouts manual until PayDunya capabilities verified.
- CORS: strict production origins only.

---

*Last updated: Phase 5 implementation. Review before each production deploy.*