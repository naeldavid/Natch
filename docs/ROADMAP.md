# Roadmap

This roadmap reflects the **actual** state of the repository. It is deliberately honest about what is complete, what is in progress, and what remains — rather than a wish list.

## Status summary

| Area | Status | Evidence |
|------|--------|----------|
| Database schema, migrations, RLS, ledger, booking RPCs | ✅ Complete | 26 RLS + 18 RPC tests pass on real PostgreSQL |
| Backend API (all modules) | ✅ Complete | 70 tests; typecheck/lint/build clean |
| Payment abstraction + commission engine + ledger | ✅ Complete | unit/integration tests; integer arithmetic; unset-by-default commission |
| PayDunya adapter | ⚠️ Implemented, unverified | sandbox run + merchant KYC pending (see PAYMENT_PROVIDERS.md) |
| Admin dashboard | ✅ Complete | 22 tests; typecheck/lint/build clean |
| iOS application | ✅ Complete | Builds cleanly; 69 unit tests pass; launches on iOS Simulator |
| Production payments | ⛔ Disabled by design | until merchant + commission + verification complete |

## Phase 1 — Foundation ✅ (complete)

- [x] Repository audit; removal of Stripe from backend, schema, env and iOS
- [x] Clean, version-controlled database migrations (11) applicable to a fresh DB
- [x] Row-Level Security on every table + RLS test suite
- [x] Modular TypeScript backend (auth, users, providers, services, bookings, payments, reviews, messaging, notifications, admin, platform)
- [x] Provider-agnostic payment abstraction + commission engine + append-only ledger
- [x] Centralized error handling, Zod validation, rate limiting, audit logging
- [x] React/TypeScript admin dashboard with all admin workflows
- [x] CI for backend, dashboard and database; iOS build/tests run locally with Xcode

## Phase 2 — iOS application ✅ (complete)

The SwiftUI app now compiles, passes its 69 unit tests and launches on the iOS Simulator:

- [x] **Consolidate duplicate model declarations** into single canonical definitions
- [x] **Align models with the backend API** — booking lifecycle (`pending/accepted/confirmed/in_progress/completed/rejected/cancelled/refunded/disputed`), payment shape without Stripe fields, provider verification statuses
- [x] **Remove Stripe remnants** from iOS models/services
- [x] **Wire real API calls** — availability slots, payment intents/polling with honest unavailable states, notifications, reviews, messaging
- [x] **Implement provider/settings screens** (dashboard, services, bookings, availability, earnings, verification, payment account, reviews, settings subviews)
- [x] **Role-aware navigation** (customer/provider tabs + router)
- [x] **Compile and test** — 69 unit tests covering transport, view models, decoding, formatting
- [x] **Privacy manifest** (`PrivacyInfo.xcprivacy`)
- [ ] Optional follow-ups: UI automation tests for critical flows, Swift 6 strict concurrency mode, Supabase Realtime for messages/notifications

## Phase 3 — Payment verification 🔧 (external dependency)

- [ ] Senegalese business registration + PayDunya merchant KYC
- [ ] Configure PayDunya credentials securely
- [ ] **Verify each capability against the sandbox** and update PAYMENT_PROVIDERS.md with evidence (collection, refunds, payouts, splits, IPN signature)
- [ ] Decide payout operating model (automated vs manual+audited)
- [ ] Set the global commission (business decision) and enable `payments_enabled`
- [ ] End-to-end sandbox test: booking → payment → commission → ledger → payout → refund

## Phase 4 — Production hardening 🔧

- [ ] Security audit: dependency scanning, secrets scanning, OWASP MASVS (mobile), RLS re-verification under load
- [ ] Move rate limiting to a shared store for multi-instance deployments
- [ ] APNs push delivery implementation + credentials
- [ ] Email delivery integration (resend/sendgrid)
- [ ] Monitoring (error tracking, uptime, performance), alerting
- [ ] Legal/compliance: privacy policy & terms (French), Senegal data-protection, consumer protection, tax (TVA)
- [ ] App Store review prep (demo account, screenshots, age rating, export compliance)

## Phase 5 — Launch 🔧

- [ ] Production Supabase project + backups/PITR
- [ ] Backend deployment (Node host) + dashboard deployment (Vercel)
- [ ] iOS TestFlight beta → App Store release
- [ ] Runbook, rollback plan, incident response

## Definition of done (per feature)

Implementation complete · unit tests written · integration/API tests pass · typecheck/lint/build clean · loading/error/empty states handled · French copy reviewed · documentation updated · security implications reviewed.