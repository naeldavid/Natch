# Disaster Recovery Plan

This document describes the disaster recovery procedures for Natch production infrastructure. All procedures are documented honestly — capabilities that depend on external provider features (Supabase, Redis, DNS) are explicitly marked.

## Recovery Objectives

| Metric | Target | Notes |
|------|--------|-------|
| RPO (Recovery Point Objective) | ≤ 1 hour | Supabase PITR (Point-in-Time Recovery) on Pro plan |
| RTO (Recovery Time Objective) | ≤ 4 hours | Manual steps required; automation partial |
| Data Loss Tolerance | Zero for payments/ledger | Financial data must never be lost |
| Verification Documents | ≤ 24 hours | Re-upload from providers if bucket lost |

> **Critical**: Supabase PITR is only available on **Pro/Team plans**. The free tier does not support PITR. Verify your plan before relying on this.

## Backup Strategy

### Database (Supabase PostgreSQL)

| Backup Type | Frequency | Retention | Recovery Method |
|-------------|-----------|-----------|-----------------|
| Automated PITR | Continuous (WAL) | 7 days (Pro) / 30 days (Team) | Supabase Dashboard → Point-in-Time Recovery |
| Manual `pg_dump` | Daily (cron) | 30 days | `pg_restore` to new DB |
| Migration State | Per deploy | Permanent | Git history (`supabase/migrations/`) |

**Verification**: Run `./supabase/tests/run_all_tests.sh` against restored database to verify integrity.

### Supabase Storage (Verification Documents)

| Backup Type | Frequency | Retention | Recovery Method |
|-------------|-----------|-----------|-----------------|
| Bucket Replication | **NOT CONFIGURED** | N/A | Re-upload from providers (manual) |
| Manual Sync | On demand | N/A | `supabase storage cp` or `rclone` |

> **Warning**: Supabase Storage does **not** have built-in cross-region replication or automated backup. Verification documents are irreplaceable if the bucket is lost — providers must re-upload. Consider implementing a nightly `rclone` sync to S3/GCS as a future improvement.

### Redis (Rate Limiting)

| Backup Type | Frequency | Retention | Recovery Method |
|-------------|-----------|-----------|-----------------|
| AOF/RDB | Provider-dependent | Provider-dependent | Provider restore (Upstash/AWS ElastiCache) |
| Rate Limit Data | **EPHEMERAL** | N/A | **Not recovered** — counters reset on restore |

> Rate limit counters are intentionally ephemeral. A Redis restore resets all counters — this is acceptable (brief rate limit amnesty).

### Application Code & Config

| Component | Backup Method | Recovery |
|-----------|---------------|----------|
| Backend Source | Git (`main` branch) | `git checkout <tag>` |
| Admin Dashboard | Git (`main` branch) | `git checkout <tag>` |
| iOS App | Git + Xcode Archive | App Store Connect |
| Environment Variables | **NOT IN GIT** | Platform secrets manager (Vault, AWS Secrets Manager, etc.) |
| TLS Certificates | Let's Encrypt / ACME | Re-issue via ACME (automated) |

## Disaster Scenarios & Recovery Procedures

### Scenario 1: Database Corruption / Accidental Data Deletion

**Detection**: Application errors, failed health checks, data inconsistency reports.

**Recovery Steps**:
1. **Immediate**: Stop backend traffic (scale to 0 / maintenance mode).
2. **Assess**: Determine time of corruption (`SELECT * FROM financial_ledger ORDER BY created_at DESC LIMIT 10`).
3. **Restore**: Use Supabase PITR to restore to timestamp **before** corruption.
   - Supabase Dashboard → Database → Backups → Point-in-Time Recovery
   - Select target timestamp, initiate restore to new database.
4. **Verify**: Run `./supabase/tests/run_all_tests.sh` against restored DB.
5. **Switch**: Update `SUPABASE_URL` / connection string to restored DB.
6. **Resume**: Scale backend back up.
7. **Notify**: Alert stakeholders, document incident.

**RTO**: ~30–60 minutes (Supabase PITR typically completes in 10–30 min).

### Scenario 2: Supabase Project Outage (Region Down)

**Detection**: `/ready` fails (Auth/DB checks), Supabase status page shows incident.

**Recovery Steps**:
1. **Failover**: If multi-region Supabase (Enterprise), promote read replica.
2. **Otherwise**: Wait for Supabase to restore. No self-service failover on Pro plan.
3. **Communicate**: Status page, in-app banner via platform config.

> **Limitation**: Supabase Pro/Team plans are **single-region**. Multi-region requires Enterprise. Document this risk.

### Scenario 3: Redis Instance Failure

**Detection**: `/ready` shows `rateLimit: down`, rate limit errors in logs, alerts fire.

**Recovery Steps**:
1. **Immediate**: Backend continues (rate limiter fails closed → 503 on auth/mutations).
2. **Restore**: Provider restores Redis (Upstash/AWS ElastiCache automatic failover).
3. **Verify**: `/ready` returns `rateLimit: up`.
4. **Resume**: Traffic resumes automatically.

> **Note**: Rate limit counters are lost — brief amnesty window. No data loss.

### Scenario 4: Verification Documents Bucket Lost

**Detection**: Download endpoints return 404, upload fails, storage errors in logs.

**Recovery Steps**:
1. **Assess**: Check Supabase Storage dashboard — bucket deleted? Objects gone?
2. **Recreate**: Run migration `0014` (idempotent) to re-provision bucket + policies.
3. **Re-upload**: Contact affected providers → request re-upload of documents.
4. **Audit**: Check `admin_audit_logs` for document metadata (file names, types, checksums) to verify re-uploads.

> **Data Loss**: **Irreversible** for documents uploaded since last manual sync. No automated backup exists.

### Scenario 5: PayDunya Payment Processing Outage

**Detection**: Payment creation fails, webhook retries exhausted, payments stuck in `pending`.

**Recovery Steps**:
1. **Disable Payments**: Set `payments_enabled=false` in `platform_config`.
2. **Manual Reconciliation**: Use PayDunya merchant dashboard to verify transaction statuses.
3. **Manual Resolution**: For stuck payments, admins confirm via `confirmPaymentManually` (audited).
4. **Re-enable**: When PayDunya confirms stability, set `payments_enabled=true`.

> Payments are **disabled by default** (commission unset). Outage impact is limited until payments are explicitly enabled.

### Scenario 6: APNs / Push Notification Outage

**Detection**: Push delivery metrics show spike in `invalid_token` / `failed`, alerts fire.

**Recovery Steps**:
1. **Verify Credentials**: Check `APNS_KEY_ID`, `APNS_TEAM_ID`, `.p8` key not expired.
2. **Check Apple Status**: developer.apple.com/system-status.
3. **Rotate Key**: Generate new .p8 in Apple Developer Console, update secret.
4. **Re-register Tokens**: App will re-register on next launch (handled automatically).

> In-app notifications (Supabase Realtime) continue working — only push is affected.

### Scenario 7: DNS / TLS Certificate Failure

**Detection**: `curl -f https://natch.sn/health` fails, browser shows cert error.

**Recovery Steps**:
1. **DNS**: Check registrar / DNS provider (Cloudflare, AWS Route53) — records correct?
2. **TLS**: Let's Encrypt renewal failed? Check ACME logs (cert-manager, Caddy, nginx).
3. **Force Renewal**: `certbot renew --force-renewal` or equivalent.
4. **Rollback DNS**: If bad deployment, revert DNS to previous IP.

### Scenario 8: Full Region Outage (Cloud Provider)

**Detection**: All services in region unreachable.

**Recovery Steps**:
1. **Infrastructure**: Re-deploy to alternate region (Infrastructure as Code — Terraform/CloudFormation).
2. **Database**: Restore from PITR to new region's Supabase (requires multi-region setup — **not available on Pro**).
3. **DNS**: Update `natch.sn` A/AAAA records to new region LB.
4. **Secrets**: Inject environment variables from secrets manager in new region.

> **Limitation**: True multi-region DR requires Supabase Enterprise + multi-region Redis + IaC. Document as known gap.

## Testing the DR Plan

| Test | Frequency | Method |
|------|-----------|--------|
| PITR Restore | Quarterly | Restore to staging DB, run test suite |
| Redis Failover | Monthly | Trigger provider failover (if supported) |
| Bucket Re-provision | Semi-annual | Drop + re-run migration 0014 |
| DNS Failover | Annual | Update DNS to staging, verify |
| Full Region DR | **NOT TESTED** | Requires multi-region infra (Enterprise) |

## Contact & Escalation

| Role | Primary | Secondary |
|------|---------|-----------|
| Database (Supabase) | Supabase Support (Pro) | On-call Engineer |
| Redis | Provider Support (Upstash/AWS) | On-call Engineer |
| DNS/TLS | Cloudflare / Registrar Support | On-call Engineer |
| Payments | PayDunya Merchant Support | Finance Lead |
| Push (APNs) | Apple Developer Support | Mobile Lead |

## Known Gaps (Honest Assessment)

| Gap | Impact | Mitigation |
|-----|--------|------------|
| No automated Storage backup | Verification docs lost if bucket deleted | Manual `rclone` sync to S3 (future) |
| Single-region Supabase (Pro) | Region outage = total DB outage | Upgrade to Enterprise for multi-region |
| No automated multi-region failover | Region outage = manual DNS + DB restore | Documented runbook, quarterly drill |
| Rate limit data not backed up | Brief amnesty on Redis restore | Acceptable — ephemeral by design |
| PayDunya production unverified | Payments blocked until KYC | Sandbox only; commission unset blocks payments |

---

*Review quarterly. Update after any infrastructure change.*