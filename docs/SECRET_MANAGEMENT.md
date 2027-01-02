# Secret Management

This document describes how secrets are handled in Natch — from development to production. **No secrets are committed to this repository.**

## Principles

1. **Never commit secrets** — `.env`, `.env.local`, `.env.production`, keys, certificates, tokens are all gitignored.
2. **No secrets in code** — Source code contains only placeholders and validation logic.
3. **No secrets in logs** — Structured log redaction removes credentials, PII, document content automatically.
4. **No secrets in CI** — GitHub Actions uses repository secrets, not plaintext in YAML.
5. **No secrets in Docker images** — Multi-stage builds, runtime injection only.
6. **Rotate regularly** — Documented rotation procedures for each secret type.
7. **Least privilege** — Service role keys only in backend, never in frontend/mobile.

## Secret Inventory

### Production Secrets (Injected via Platform Secrets Manager)

| Secret | Used By | Rotation | Notes |
|--------|---------|----------|-------|
| `SUPABASE_SERVICE_ROLE_KEY` | Backend (service role) | 90 days | Supabase Dashboard → Settings → API |
| `SUPABASE_ANON_KEY` | Backend (RLS), Admin Dashboard, iOS | 90 days | Public anon key — low risk if exposed |
| `REDIS_URL` (with password) | Backend (rate limiting) | 90 days | `rediss://:password@host:port` |
| `SENTRY_DSN` | Backend (error reporting) | On breach | Sentry Project Settings |
| `ALERT_WEBHOOK_SECRET` | Backend (alerting) | 180 days | Shared secret for webhook auth |
| `METRICS_TOKEN` | Backend (Prometheus scrape) | 180 days | Long random string (≥32 chars) |
| `APNS_AUTH_KEY_P8` | Backend (APNs push) | 180 days / on revoke | Base64-encoded .p8 or multiline PEM |
| `PAYDUNYA_MASTER_KEY` | Backend (PayDunya) | Per PayDunya policy | PayDunya Merchant Dashboard |
| `PAYDUNYA_PRIVATE_KEY` | Backend (PayDunya) | Per PayDunya policy | |
| `PAYDUNYA_PUBLIC_KEY` | Backend (PayDunya) | Per PayDunya policy | |
| `PAYDUNYA_TOKEN` | Backend (PayDunya) | Per PayDunya policy | |
| `EMAIL_API_KEY` | Backend (future email) | Per provider | SendGrid/Mailgun/etc. |
| `VERIFICATION_DOCUMENT_SIGNING_SECRET` | Backend (local storage driver only) | 180 days | **NOT USED IN PRODUCTION** (Supabase driver) |
| TLS Private Keys | Load Balancer / Ingress | 90 days (Let's Encrypt auto) | Managed by ACME (cert-manager, Caddy) |

### Development Secrets (Local Only)

| Secret | Location | Notes |
|--------|----------|-------|
| `SUPABASE_REMOTE_URL` | `backend/.env` | Personal Supabase project for `dev:local` |
| `SUPABASE_JWT_SECRET` | `backend/.env` | Local gateway JWT signing |
| `SUPABASE_SERVICE_ROLE_KEY` | `backend/.env` | Local Supabase service role |
| `SUPABASE_ANON_KEY` | `backend/.env` | Local Supabase anon key |
| `VERIFICATION_DOCUMENT_SIGNING_SECRET` | `backend/.env` | Local storage driver HMAC (≥32 chars) |
| `STORAGE_LOCAL_DIR` | `backend/.env` | `~/.natch-local-storage` or custom |

> **Rule**: `backend/.env` and `backend/.env.local` are in `.gitignore`. Never commit them.

### CI/CD Secrets (GitHub Repository Secrets)

Configured in GitHub → Settings → Secrets → Actions:

| Secret | Purpose |
|--------|---------|
| `SUPABASE_URL` | Supabase project URL for test DB |
| `SUPABASE_ANON_KEY` | Anon key for test DB |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role for test DB |
| `SUPABASE_JWT_SECRET` | JWT secret for local gateway in CI |
| `REDIS_URL` | Redis for rate limit tests (optional) |

> **No production secrets in CI**. Production deployments use separate environment / secrets manager.

## Git Hygiene

### `.gitignore` (Enforced)

```gitignore
# Environment files
.env
.env.local
.env.*.local

# Secrets
*.pem
*.key
*.p8
*.p12
*.pfx
*.crt
*.cer

# Local storage
.natch-local-storage/

# IDE
.vscode/
.idea/
*.swp
*.swo
```

### Pre-commit / CI Checks

- **Gitleaks**: Runs on every PR and push to `main`. Scans full history. Configured with `.gitleaksignore` for 3 known false positives (test fixtures).
- **Dependency Audit**: `npm audit --audit-level=high` runs in CI.
- **No `.env` in tracked files**: Verified by `git ls-files | grep -E '\.env'`.

### Historical Incident (Documented)

**Commits `7b21e0e`, `5883de8`, `ba8f32e`** (pre-Phase 4) contained a hardcoded default password in `backend/scripts/seed-test-users.mjs`. The current seed script (`seed-test-users.mjs`) **requires** `TEST_USER_PASSWORD` env var and `ALLOW_SEED=1`, only works on localhost/allowlisted hosts, and has **no default password**.

**Remediation**:
1. The historical password was a test-only seed value, never used in production.
2. All test accounts created with that script in CI/local have been rotated/deleted.
3. Gitleaks fingerprints for those commits are in `.gitleaksignore` — the value itself is **never printed** in logs, reports, or this document.
4. Current seed script validates: `ALLOW_SEED=1`, `TEST_USER_PASSWORD` set, host allowlist.

## Rotation Procedures

### Supabase Keys (90 days)

1. Go to Supabase Dashboard → Project → Settings → API.
2. Click "Rotate" on `service_role` key (anon key can also be rotated).
3. Update secret in platform secrets manager (Vault, AWS Secrets Manager, etc.).
4. Deploy backend (rolling restart picks up new key).
5. Verify `/ready` passes, no auth errors in logs.

### Redis Password (90 days)

1. Generate new password in Redis provider dashboard (Upstash/AWS ElastiCache).
2. Update `REDIS_URL` secret in platform secrets manager.
3. Deploy backend (rolling restart).
4. Verify `/ready` shows `rateLimit: up`.

### APNs .p8 Key (180 days or on revoke)

1. Apple Developer Console → Certificates, Identifiers & Profiles → Keys.
2. Revoke old key, create new "Apple Push Notifications service (APNs)" key.
3. Download .p8, note Key ID.
4. Base64-encode: `base64 -i AuthKey_XXXXXXXXXX.p8 | tr -d '\n'`.
5. Update `APNS_AUTH_KEY_P8` and `APNS_KEY_ID` in secrets manager.
6. Deploy backend.
7. Verify push metrics: `natch_push_notifications_total{result="sent"}` increases.

### PayDunya Credentials (Per PayDunya Policy)

1. PayDunya Merchant Dashboard → API Keys.
2. Regenerate Master Key, Private Key, Public Key, Token.
3. Update all four secrets in platform secrets manager.
4. Deploy backend.
5. Test sandbox payment flow end-to-end.

### METRICS_TOKEN / ALERT_WEBHOOK_SECRET (180 days)

1. Generate new: `openssl rand -hex 32`.
2. Update secret in platform secrets manager.
3. Update Prometheus scrape config (token) / Alert webhook config (secret).
4. Deploy backend.

## Emergency Revocation

If a secret is suspected compromised:

1. **Immediate**: Rotate the secret (procedures above).
2. **Audit**: Check logs for unauthorized access (Sentry, SIEM, Supabase audit logs).
3. **Notify**: Security team, stakeholders.
4. **Document**: Incident report with timeline.

## Local Development Setup

```bash
# 1. Copy example
cp backend/.env.example backend/.env

# 2. Fill in YOUR local Supabase project values
#    (Create a free Supabase project at supabase.com)
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_ANON_KEY=<your-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
SUPABASE_JWT_SECRET=<your-jwt-secret>  # 32+ chars random
SUPABASE_REMOTE_URL=https://<your-project>.supabase.co

# 3. Local storage (optional)
STORAGE_DRIVER=local
STORAGE_LOCAL_DIR=~/.natch-local-storage
VERIFICATION_DOCUMENT_SIGNING_SECRET=$(openssl rand -hex 32)

# 4. Start
npm run dev:local
```

> **Never share your `.env`**. Each developer creates their own.

## Secret Scanning in CI

### Gitleaks Configuration

- **Tool**: `gitleaks` v8.30.1 (pinned in CI).
- **Config**: `.gitleaks.toml` (default rules) + `.gitleaksignore` (3 fingerprinted false positives).
- **Runs**: On every PR, push to `main`, and scheduled weekly.
- **Fail**: Job fails on any new finding (exit code 1).

### Fingerprinted Exceptions (`.gitleaksignore`)

| Fingerprint | File | Rule | Reason |
|-------------|------|------|--------|
| `86b03cfe319babd2de410260479dffad5ceb5fbc:backend/supabase/tests/booking_rpc_test.sql:generic-api-key:620` | SQL test fixture | `generic-api-key` | Test constant `idempotency_key = 'REDACTED'` |
| `5883de8a1f9a99ca547624618ffcdfb84f1855b1:backend/scripts/seed-test-users.mjs:generic-api-key:723` | Seed script (historical) | `generic-api-key` | Old test constant `key: 'REDACTED'` |
| `92a8476b3b2bc57a7f07a760b0f984b6d7e24fb9:backend/vitest.setup.ts:generic-api-key:12` | Vitest setup | `generic-api-key` | Test constant `ENCRYPTION_KEY = 'REDACTED'` |

> These are **test fixtures/constants**, not real secrets. The actual values are the string `"REDACTED"`.

## Prohibited Patterns

| Pattern | Example | Why |
|---------|---------|-----|
| Hardcoded passwords | `password = "secret123"` | Gitleaks catches |
| Hardcoded API keys | `const KEY = "sk_live_..."` | Gitleaks catches |
| Private keys in code | `-----BEGIN PRIVATE KEY-----` | Gitleaks catches |
| `.env` committed | `git add backend/.env` | Gitignore + CI check |
| Secrets in Dockerfile | `ENV API_KEY=...` | Multi-stage build + runtime inject |
| Secrets in Kubernetes YAML | `env: - name: KEY value: "x"` | SealedSecrets / ExternalSecrets |

## Verification Checklist (Pre-Deploy)

- [ ] `gitleaks detect --source . --redact` → only 3 known fingerprinted findings
- [ ] `git ls-files | grep -E '\.env'` → empty
- [ ] `grep -r "sk_live_\|pk_live_\|-----BEGIN" --include="*.ts" --include="*.js" --include="*.sql"` → empty
- [ ] All production secrets in platform secrets manager (not in repo, not in CI vars)
- [ ] CI pipeline uses only test/scoped secrets (GitHub Repository Secrets)
- [ ] `npm audit --audit-level=high` passes (dev deps only)

---

*This document is part of the Phase 5 security baseline. Review quarterly.*