# Security

Security is a core requirement of Natch. This document describes the protections that are **actually implemented**, and maps each mandatory guarantee to its enforcement point.

## Defense in depth

Natch layers four independent controls. A flaw in one does not compromise the system:

1. **Edge validation** — Zod schemas reject malformed input before any logic runs.
2. **Authentication & role checks** — `requireAuth` / `requireRole` middleware on every protected route.
3. **Service-level authorization** — every service function validates resource ownership and state transitions against the database.
4. **Row-Level Security** — the database itself enforces access, so even a buggy API call cannot leak or mutate data it should not touch.

## Authentication

- **Supabase Auth** is the sole source of truth for credentials. The public schema **never stores password hashes** (the earlier `password_hash` column design was removed).
- **Apple Sign-In** verifies the identity token for real: Apple's JWKS public keys are fetched, the RS256 signature is checked with `node:crypto`, and `iss`/`aud`/`exp` claims are validated. No invented verification.
- **Sessions**: access + refresh tokens; the backend issues sessions and supports refresh.
- **Account deletion** is a soft delete that preserves financial records (legal/accounting obligation) while anonymizing personal profile fields and deactivating the account.

## Authorization model

- Roles: `customer` | `admin` in `users.role`. "Provider" is **not** a role — it is the existence of a `provider_profiles` row, so one account can be both customer and provider without role-switching.
- `requireRole('admin')` gates every `/admin` route.
- **Ownership is validated in every service**: a customer can only read/act on their own bookings, payments, refunds, reviews; a provider only on their own bookings, services, availability, payouts, ledger.

### Mandatory guarantees → enforcement

| Guarantee | Enforcement |
|-----------|-------------|
| A customer cannot access another customer's private bookings | RLS `bookings_select_participants` (customer_id / provider owner / admin) + service ownership check |
| A customer cannot modify provider earnings | Earnings derive from the append-only ledger; no user write path exists (ledger is immutable + read-only under RLS) |
| A customer cannot modify commission percentages | `platform_config` has no user write policy; only `PUT /admin/config/commission` (admin role) changes it, and it is audit-logged |
| A customer cannot mark payments as successful | Terminal payment statuses are written **only** after provider re-confirmation or an audited admin action; RLS gives users no write path to `payments` |
| A customer cannot trigger unauthorized payouts | `POST /payouts` requires a verified provider profile, validates against the available balance, and creates a *pending* payout — settlement requires provider confirmation or audited admin action |
| A customer cannot approve their own provider verification | Verification decisions are admin-only (`/admin/providers/:id/verification`); providers can only submit documents |
| A provider cannot access another provider's private data | RLS policies key on `user_id_for_provider(provider_id)`; service ownership checks |
| A provider cannot modify another provider's services | Service ownership validated in `updateService`/`moderateService`; RLS `services_select_owner_or_admin` |
| A provider cannot access unrelated customer information | Bookings/payments RLS limit to participants; customer PII is not exposed beyond what a booking requires |
| A provider cannot manipulate financial ledger entries | `financial_ledger` is immutable (DB trigger blocks UPDATE/DELETE) and read-only under RLS for everyone |
| A provider cannot confirm payments manually | No user write path to `payments`; confirmation is provider-re-confirmation or audited admin action only |
| Only authorized admins perform admin operations | `requireRole('admin')` on every `/admin` route + `is_admin()` in RLS |
| Service-role keys / payment secrets never reach clients | Secrets live only in backend env; iOS/dashboard receive only scoped JWTs and never the service role or provider keys |

## Financial integrity

- **Integer XOF only.** No floating point in money. Commission in basis points.
- **Split invariant**: a DB CHECK constraint enforces `amount = commission + provider` for terminal payment statuses.
- **Immutable ledger**: append-only with an UPDATE/DELETE-blocking trigger. Corrections are reversal entries, never edits.
- **Balanced entries**: captures and refunds write sets of entries that sum to zero, so the ledger is self-consistent and reconstructable.
- **Commission snapshot**: each payment stores the basis points used; changing the global rate never alters history.
- **Idempotency**: payments, ledger entries, refunds and payouts carry unique idempotency keys; replays are no-ops.
- **Conditional (compare-and-set) state updates**: payment/booking transitions use `.eq('status', …)` guards so concurrent or duplicate webhook deliveries cannot double-apply financial effects.
- **Commission unset ⇒ no payments**: the backend refuses to create payments until an administrator configures the global commission.

## Webhook security

- Webhook endpoints are mounted **before** the JSON body parser so signatures can be verified against the **raw bytes**.
- PayDunya's IPN signature scheme is **unverified**, so the design does not rely on it: **every terminal status is re-confirmed with the provider API** before any state or ledger change. A forged or replayed webhook can never move money or state.
- Webhook processing is rate-limited and returns 200 for well-formed payloads (to stop provider retries) while logging unknown references.

## Audit logging

Every privileged admin mutation writes an immutable `admin_audit_logs` row: actor, role, action, resource, before/after values, IP, user agent. Covered actions include commission changes, verification decisions, moderation, suspensions, and manual financial confirmations (payout settled / refund executed). The table is append-only (DB trigger).

## Input validation & hardening

- **Zod validation** on every route body/query/params; invalid input → 400 with field-level details.
- **Helmet** security headers; **CORS** restricted to configured origins.
- **Rate limiting** per class (auth, search, mutation, webhook, global API).
- **Request IDs** propagated for traceability.
- **File uploads** are NOT yet backend-mediated in this repository: no storage buckets or storage RLS policies are created by migrations, and verification documents currently store a client-supplied `file_path` as metadata. Bucket provisioning, storage policies and signed-URL access must be implemented before production (see [PRODUCTION_AUDIT.md](PRODUCTION_AUDIT.md)).

## Secrets management

- All secrets (Supabase service role, PayDunya keys, JWT-related values) are read from environment variables, validated at boot by a Zod schema, and **never committed** (`.env` is gitignored; only `.env.example` is tracked).
- Secret config values are flagged `is_secret` and excluded from public reads (RLS + explicit API allowlist).
- The mock payment adapter **cannot run in production** (constructor guard), preventing accidental simulation of real payments.

## Known limitations (honest)

- **Rate limiting is in-memory** (per-instance). A multi-instance deployment should move to a shared store (e.g. Redis).
- **APNs push delivery** is an integration point; credentials are not configured in this environment, so push is skipped (in-app notifications are unaffected) and never claimed as delivered.
- **Storage buckets/policies are not provisioned** in this repository; verification document uploads are metadata-only (see the input-validation section above and [PRODUCTION_AUDIT.md](PRODUCTION_AUDIT.md)).
- **PayDunya capabilities are unverified** (see [PAYMENT_PROVIDERS.md](PAYMENT_PROVIDERS.md)); refunds/payouts/splits run as manual, audited processes until verified.
- A production hardening pass (penetration testing, dependency auditing, secrets scanning, OWASP MASVS checklist for the mobile app) remains before launch — tracked in the [ROADMAP](ROADMAP.md).