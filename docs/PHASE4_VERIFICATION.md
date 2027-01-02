# Phase 4 Verification Report

Date: 2027-01-01. This report records the verification evidence collected
before the Phase 4 commit; the changes described below are included in that
commit. It distinguishes clearly between **unit**, **integration** and
**end-to-end** evidence, and between what was verified locally and what
remains external.

## 1. Test classification

| Suite | Classification | Location | Result |
|-------|----------------|----------|--------|
| Backend Vitest | Unit + HTTP integration (mocked Supabase clients / supertest against Express app) | `backend/src/**/*.test.ts`, `backend/src/api.integration.test.ts` | 76/76 pass, typecheck + lint + build pass |
| Admin dashboard Vitest | Unit (React components, formatters) | `admin-dashboard/src/**/*.test.tsx` | 22/22 pass, typecheck + lint + build pass |
| Seed / launcher / migration-planner | Unit (pure functions, no network) | `backend/scripts/seed-test-users.test.mjs` | 47/47 pass |
| DB RLS suite | Integration against real PostgreSQL (fresh DB per run, RLS enforced under a test role) | `backend/supabase/tests/rls_smoke_test.sql` | 28/28 assertions pass |
| DB RPC suite | Integration against real PostgreSQL (fresh DB per run) | `backend/supabase/tests/booking_rpc_test.sql` | 43/43 assertions pass |
| iOS XCTest | Unit (URLProtocol-mocked transport, view models, decoding) | `ios/Natch/Tests/` | 87/87 pass (local Xcode, iPhone 17 simulator) |
| Natch E2E | **End-to-end** — real isolated stack | `backend/scripts/e2e.mjs` + `backend/scripts/e2e/` | 11/11 journeys pass |

The E2E suite is the only suite here that drives the complete public REST API
through a running backend. It is not a substitute for the smaller suites and
the smaller suites are not presented as E2E coverage.

## 2. End-to-end suite (implemented and executed)

### Architecture

`backend/scripts/e2e.mjs` boots a **fresh, isolated stack per run**:

1. Creates a temporary PostgreSQL database (`natch_e2e_<random>`), applies the
   auth shim, all migrations 0001–0013, grants, and drops `users_id_fkey` so
   remote Supabase Auth UUIDs can be used.
2. Starts PostgREST (dynamic free port) against that database, the local
   Supabase gateway (`/auth/v1` proxies to the configured remote Supabase Auth;
   `/rest/v1` serves the local database with a locally signed service-role
   JWT), and the real Express backend (`NODE_ENV=test`, dynamic port,
   `API_URL` pointed at itself).
3. Creates fresh per-run Auth users via the remote Supabase Auth admin API and
   deletes them in `finally`. Signals (SIGINT/SIGTERM) trigger cleanup;
   `NATCH_E2E_KEEP_DB=true` keeps the database for inspection.
4. Each logical client uses a distinct User-Agent to avoid colliding in the
   in-memory rate limiter. Payments use the dev/test **mock adapter** — no real
   money moves; production payments remain disabled.

### Executed result

```
✓ auth: login, me, refresh, profile, address, public config (4342ms)
✓ provider onboarding: verification, payment account pending, weekly availability (3480ms)
✓ admin setup: commission, config allowlist, category (1536ms)
✓ services: creation, draft privacy, moderation, public catalog (2468ms)
✓ booking: validation, idempotency, ownership, state machine, payment retry (5955ms)
✓ reviews: create, respond, aggregate, report and admin hide (1735ms)
✓ messaging and notifications: participant isolation, read state, push token (2950ms)
✓ refund: paid booking cancellation, pending manual refund, admin confirm, ledger balance (2406ms)
✓ dispute: duplicate rejection, admin review and partial refund resolution (2857ms)
✓ payouts: minimum/insufficient balance, concurrent idempotency, fail/confirm, atomic over-allocation guard (4216ms)
✓ admin reporting, audit trail, suspension/reactivation (4668ms)
E2E PASS: 11/11 journeys succeeded
```

### What the journeys actually assert (highlights)

- **Auth:** wrong password 401, refresh + token rotation, invalid refresh 401,
  invalid `me` 401, profile/addresses/favorites, public config.
- **Provider onboarding:** become provider, verification document + submit,
  admin document approve, verification approve (audited), payment account
  `pending` blocks payment, payout blocked, weekly availability; public slot
  availability returns slots inside the weekly window (this exposed and
  verified the 0013 fix).
- **Services:** create, package/add-ons, draft invisible to anon/invalid
  token/non-owner (404), submit, admin approve (audited), public
  detail/search/featured/popular, second service, `mine`.
- **Booking:** unknown service 404, cross-service package/add-on 400, server
  pricing (15000+5000+2000=22000), idempotent replay, idempotency-key theft
  409, outsider detail 403, customer-accept 403, invalid start/complete 409,
  payment-before-accept 409, payments-disabled 503, double-accept 409, lists
  with role filters.
- **Payments:** intent while account pending 409, direct-DB activation (no
  admin endpoint exists — documented gap), intent idempotency, mock checkout
  HTML, simulated failure → `failed` + booking stays `accepted`, retry,
  simulated success → `succeeded`, commission 2200 / provider 19800, booking
  confirmed, duplicate mock pay 409, sync `applied:false`, outsider payment
  403, balanced 3-entry ledger, provider earnings 19800.
- **Completion + reviews:** start/complete, double complete 409, review create,
  duplicate 409, non-customer 403, provider response, public list, aggregates,
  report + duplicate 409, admin hide → aggregates drop to 0, re-resolve 409.
- **Messaging/notifications:** conversation idempotency, participant isolation,
  messages, read state, outsider denied, notifications, unread counts, push
  token registration (duplicate token conflict).
- **Refunds:** paid booking cancellation with `paydunya` config → pending
  manual refund (adapter refunds unverified → manual path), admin confirm →
  payment `refunded`, 6-entry balanced ledger, wrong-reason 403, restore mock.
- **Disputes:** open, duplicate 409, disputed booking blocks start, admin
  under_review, partial refund 5000, final `cancelled` → payment
  `partially_refunded`, balanced ledger, resolved fields, re-resolve 409.
- **Payouts:** below minimum 400, insufficient 409, 3 concurrent same-key →
  exactly one payout, admin fail → balance restored, confirm → `paid` +
  `payout_settled` ledger, double confirm 409, 5 concurrent distinct keys →
  exactly 3 succeed / 2 conflict (atomic RPC guard), admin overview/analytics/
  financial report/transactions/bookings/users/audit actions, suspend blocks
  existing token (403) and login (401), reactivate restores.

### Genuine bugs found and fixed during E2E

1. **`compute_available_slots` generated slots outside the weekly window**
   (`0006_bookings.sql`): `generate_series` offsets were already minute counts
   but were multiplied by `slot_duration_minutes` again, pushing every candidate
   after the first hours/days outside availability. Fixed in a new migration
   `0013_fix_available_slots.sql` (committed migrations are never edited),
   verified by DB tests R13 (exact 13 slots for the fixture week), R13b (all
   candidates inside window bounds/cadence) and the provider-onboarding E2E
   journey.
2. **Race in iOS single-flight refresh** (`ios/Natch/Sources/Core/APIClient.swift`):
   task lookup and creation were not in one critical section, so two concurrent
   refreshes could both start. Now lookup+create happen under one lock with a
   generation-based cleanup that cannot clear a newer task. Covered by three
   new XCTest cases (concurrent expired-token refresh shares one call;
   concurrent 401s share one refresh and retry; concurrent 401s share one
   failed refresh and clear the session).
3. **Lint errors** in `messaging/service.ts` (unused import) and
   `payments/service.ts` (`let` that is never reassigned) — fixed; backend lint
   now passes.

## 3. Seed / launcher workflow verification

`backend/scripts/dev-local.mjs` (local one-command stack) and
`backend/scripts/seed-test-users.mjs` (demo seed) now export pure, tested
functions; the seed Supabase client is constructed lazily only in `main()`
after validation.

Safety verified by 47 unit tests (`npm run test -- --run` under
`backend/scripts/seed-test-users.test.mjs` via `node --test`):

- Seed target validation rejects: missing/invalid `ALLOW_SEED`, production
  `NODE_ENV`, malformed URLs, embedded credentials, unsupported schemes,
  port 0, zero-padded ports, explicit default ports (http:80/https:443),
  out-of-range and non-numeric ports, untrusted hosts; remote hosts only with
  `SEED_REMOTE_DEV=true` **plus** an exact hostname allowlist.
- Launcher validation (`validateLauncherEnvironment`) rejects production,
  missing `SUPABASE_REMOTE_URL` / `SUPABASE_JWT_SECRET` / service key /
  `TEST_USER_PASSWORD`; `buildSeedEnvironment` forces the exact loopback
  gateway URL and explicit `ALLOW_SEED=true` only after validating that target.
- Migration planner (`planMigrations`): fresh DB plans all migrations; fully
  recorded DB plans none; incremental upgrades plan only unrecorded files;
  contiguous legacy markers are baselined; **non-contiguous legacy state is
  rejected** with an explicit error instead of being guessed.
- `protectExistingUser` refuses to downgrade admins and refuses to reactivate
  suspended accounts.

## 4. Migration verification (0012, plus 0013)

All checks below ran against real local PostgreSQL 16 (`psql`, `createdb`,
`dropdb`), never against production data.

1. **Fresh install** — `run_all_tests.sh` recreates clean databases, applies
   the auth shim + migrations 0001–0013, and both suites pass (28 RLS + 43 RPC
   assertions). E2E also builds a fresh database with all 13 migrations on
   every run.
2. **Upgrade from an existing 0011 database** — applied 0001–0011, inserted
   realistic data (user, verified provider, approved service, accepted
   booking, pending payment), then applied 0012 and 0013. Result: all
   pre-existing rows preserved (`services=1, bookings=1, payments=1`) and the
   partial unique index then correctly rejects a second active payment for the
   same booking (insert failed).
3. **Repeated execution** — 0012 and 0013 each applied twice on the same
   database (`create or replace`, `if not exists`, `drop trigger if exists`);
   second run only emits `already exists, skipping` notices; all four integrity
   indexes and the delete-rating trigger present afterwards.
4. **Ordering** — files sort `0001…0013`; the dev-local marker table now
   includes 0013, so legacy local databases are baselined correctly and 0013 is
   applied incrementally.
5. **Transactional rollback** — on a fresh 0011-state database, applying 0012
   inside `BEGIN … ROLLBACK` leaves **zero** of the four integrity indexes
   behind (verified by count query), confirming a failed apply leaves the
   previous schema intact. `dev-local` additionally applies each migration with
   `--single-transaction`.
6. **TypeScript compatibility** — `backend/src/types/database.ts` was updated
   for the 0012 objects; backend `typecheck` and the full test suite pass.
7. **RPC behavior** — DB suite covers: cross-service package/add-on rejection,
   duplicate option rejection, cross-customer idempotency conflict
   (`IDEMPOTENCY_KEY_CONFLICT`), past-booking rejection, review-rating
   maintenance on insert/update/delete (0012 triggers), unique active payment
   per booking, new attempt after failure, unique pending refund per payment,
   unique open dispute per booking, atomic payout RPC (creation, payout items,
   idempotency, insufficient balance `INSUFFICIENT_BALANCE`,
   `partially_refunded` payments included in FIFO allocation), and the
   refund-aware `get_provider_balance` (subtracts
   `provider_receivable_reversal` entries).

## 5. Financial reporting findings and fix

PostgREST caps single responses (`max-rows`, default 1000 on Supabase), which
silently under-reported admin financial totals on large datasets.

Fix (all uncommitted in this change):

- New `backend/src/modules/admin/pagination.ts`: `fetchAllPages` pages with
  explicit `.range()` windows, **advances by the number of rows actually
  returned** (survives server caps below the requested page size), and
  propagates query errors instead of returning partial data.
- `getOverview`, `getFinancialReport`, `getAnalytics` aggregate exhaustively
  with deterministic `.order('id')` paging.
- 6 Vitest tests (`backend/src/modules/admin/service.test.ts`) prove totals
  over 2300 payments / 1150 payouts / 2100 services survive page caps, errors
  propagate, and no partial data is returned.
- E2E additionally verifies the admin overview/analytics/financial report and
  transaction list against known fixture totals (3 payments, gross 52000,
  commission 5200, refunded 20000, provider balance 28800).

## 6. PayDunya sandbox readiness

- **Not executed.** No PayDunya merchant account, KYC approval or sandbox
  credentials exist in this environment; `backend/.env` contains placeholder
  values only. `docs/PAYDUNYA_SANDBOX_VERIFICATION.md` documents the complete
  procedure: safety preconditions, enabling sandbox collection, hosted
  checkout, webhook authenticity (re-confirmation pattern; forged IPN cannot
  move money), duplicate delivery, failure/cancellation/expiry paths, **manual**
  refunds and payouts, reconciliation and ledger-consistency SQL checks, and
  exit criteria.
- Capability honesty is preserved in code: PayDunya adapter reports
  `refunds=false`, `payouts=false`, `splitPayments=false` (manual, audited
  processes); refunds/payouts E2E paths exercise exactly those manual paths.
  No split or automatic payout support is claimed anywhere.
- Production payments remain disabled (`payments_enabled` seeds `false`;
  commission intentionally unset; mock adapter constructor throws in
  production and is only registered outside production).

## 7. Infrastructure audit findings

Full findings with severities are in [PRODUCTION_AUDIT.md](PRODUCTION_AUDIT.md).
Headline production blockers: backups/PITR unverified, no error
reporting/metrics/alerting (and `/health` is static), storage buckets/policies
not provisioned (verification document upload is metadata-only), PayDunya
sandbox unexecuted, APNs delivery not implemented, no admin endpoint to
activate provider payment accounts, and in-memory per-process rate limiting.
Secret handling, CORS, admin gating, audit logging, E2E-verified suspension
behavior and the seed/launcher safety chain were inspected and are described
there honestly, including what could not be verified locally.

## 8. Files changed in the Phase 4 commit

New:
- `backend/scripts/e2e.mjs`, `backend/scripts/e2e/harness.mjs`,
  `backend/scripts/e2e/journeys-foundation.mjs`,
  `backend/scripts/e2e/journeys-booking.mjs`,
  `backend/scripts/e2e/journeys-financial.mjs`
- `backend/supabase/migrations/0012_integrity_fixes.sql`,
  `backend/supabase/migrations/0013_fix_available_slots.sql`
- `backend/src/modules/admin/pagination.ts`,
  `backend/src/modules/admin/service.test.ts`
- `docs/PAYDUNYA_SANDBOX_VERIFICATION.md`, `docs/PRODUCTION_AUDIT.md`,
  `docs/PHASE4_VERIFICATION.md`

Modified:
- Backend: `package.json` (`test:e2e`), `.env.example` (removed stale
  Stripe/unused vars), `scripts/dev-local.mjs` (0013 marker, exported
  launcher/migration-planner APIs), `scripts/seed-test-users.mjs` (pure
  validation, lazy client), `scripts/seed-test-users.test.mjs` (47 tests),
  `src/modules/**` (admin routes/schemas/service, auth, bookings, messaging,
  notifications, payments service + tests, providers, reviews, services),
  `src/types/database.ts` (0012 objects), `supabase/tests/booking_rpc_test.sql`
  (0012 + 0013 regressions).
- Admin dashboard: `src/lib/api.ts`, `src/lib/auth.tsx`, pages (AuditLogs,
  Bookings, Disputes, Financial, ProviderVerification).
- iOS: `Sources/Core/APIClient.swift` (single-flight refresh fix),
  `Sources/Core/Repositories.swift`, `Tests/APIClientTests.swift` (3 new
  concurrency tests), `Tests/MockURLProtocol.swift` (thread-safe recording).
- CI/docs: `.github/workflows/ci.yml` (iOS job removed — local-only), README,
  docs/DATABASE.md, docs/DEPLOYMENT.md, docs/PAYMENT_PROVIDERS.md,
  docs/SECURITY.md.

## 9. Final verification run (this state)

- Backend: `npm run typecheck` ✓, `npm run lint` ✓, `npm test` 76/76 ✓,
  `npm run build` ✓
- Admin: `npm run typecheck` ✓, `npm run lint` ✓, `npm test` 22/22 ✓,
  `npm run build` ✓
- Database: `./supabase/tests/run_all_tests.sh` ✓ (fresh DBs, 28 RLS + 43 RPC)
- Seed/launcher: `node --test scripts/seed-test-users.test.mjs` 47/47 ✓
- E2E: `npm run test:e2e` 11/11 ✓ (isolated stack, mock payments)
- iOS (local): `xcodebuild … build test` 87/87 ✓ (iPhone 17 simulator)

## 10. Honest limitations

- E2E uses the **mock** payment adapter and the local gateway; it proves API
  and DB behavior, not PayDunya or Apple infrastructure.
- Remote Supabase migrations could not be applied/verified (CLI login/DB
  credentials unavailable); remote migration state must be checked before any
  production deployment.
- APNs, transactional email (Supabase Auth templates), backups, monitoring and
  storage buckets are external configuration not verifiable from this machine.
- No real payment transactions were made anywhere in this work; production
  payments remain disabled.
