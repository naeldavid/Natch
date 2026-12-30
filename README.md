# Natch — Service Marketplace Platform

A production-grade service marketplace for **Senegal** (currency **XOF / FCFA**, language **French**, timezone **Africa/Dakar**, phone code **+221**). Natch connects customers with independent service providers: customers discover services, book appointments and pay through the platform; providers manage services, availability, bookings and earnings; Natch computes a single global commission on every transaction.

## Repository layout

```
Natch/
├── backend/             Node.js + TypeScript (strict) Express REST API + Supabase
│   ├── src/             Modular source (auth, users, providers, services, bookings,
│   │                    payments, reviews, messaging, notifications, admin, platform)
│   └── supabase/
│       ├── migrations/  11 version-controlled SQL migrations (clean-database ready)
│       └── tests/       RLS + booking-RPC test suites (run against local PostgreSQL)
├── admin-dashboard/     React + TypeScript (Vite) administration dashboard
├── ios/                 SwiftUI iOS app (customer + provider experiences)
├── docs/                Architecture, database, API, security, payments, deployment
└── .github/workflows/   CI (backend, dashboard, database) — iOS built & tested locally with Xcode
```

## Technology stack

| Layer | Technology |
|-------|------------|
| iOS app | Swift 5.9, SwiftUI, Swift Concurrency, MVVM + Coordinator, XcodeGen project, native `URLSession` (no third-party runtime SDKs) |
| Backend | Node.js 22+, TypeScript (strict), Express, Zod, Supabase (PostgreSQL + Auth + Storage + Realtime) |
| Database | PostgreSQL 16 / Supabase, row-level security, append-only financial ledger |
| Admin dashboard | React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router, Recharts |
| Payments | Provider-agnostic abstraction; PayDunya adapter + mock adapter (see `docs/PAYMENT_PROVIDERS.md`) |

**Production admin dashboard:** <https://natch-on.vercel.app> (Vercel project `natch`). The backend runs on a long-lived Node host — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — and the iOS app ships via TestFlight / App Store.

## Business model

- **Single global commission** across all providers and categories, expressed in **basis points** (10 000 = 100 %).
- The rate is **unset by default** — an administrator must configure it before any real transaction can be processed. The backend refuses to create payments while it is unset.
- **All money is integer XOF** (no sub-unit). Floating point is never used for financial arithmetic.
- Every payment stores an immutable **commission snapshot**; changing the global rate never modifies historical transactions.
- An **append-only financial ledger** makes the financial state of every transaction reconstructable.

## Current implementation status

This repository is a large, multi-surface product. Status is reported honestly per surface:

| Surface | Status |
|---------|--------|
| **Database** (migrations, RLS, ledger, booking RPCs) | ✅ Complete & verified — 26 RLS tests + 18 RPC tests pass against real PostgreSQL |
| **Backend API** (all modules, payments, commissions, ledger) | ✅ Complete & tested — 70 unit/integration tests; typecheck, lint, build clean |
| **Admin dashboard** (all admin workflows) | ✅ Complete & tested — 22 tests; typecheck, lint, build clean |
| **iOS application** (customer + provider + admin flows, design system, tests) | ✅ Builds, tests & launches — XcodeGen project compiles cleanly, 84 unit tests pass, verified on iPhone 17 Simulator (iOS 27.2) |

### iOS application status

The iOS app is a real SwiftUI application targeting **iOS 18+** (`sn.natch.ios`, French-only, light + dark mode, Dynamic Type and VoiceOver):

- **Architecture**: MVVM with view models (`@MainActor ObservableObject`) and a central coordinator (`AppRouter`). `ServiceContainer` is the composition root; repositories wrap the REST API; `APIClient` handles envelope decoding, bearer tokens, single-flight refresh, idempotency keys and French error normalisation.
- **Role-based entry**: after login or session restore, `RootView` resolves the destination from the server-authoritative account (`RootExperience.resolve`): `admin` accounts land on the admin dashboard, accounts with a provider profile (`isProvider`) land directly on the provider workspace, and customers land on the marketplace experience. No manual mode switch is needed.
- **Customer experience**: onboarding/auth (email + Apple Sign-In), home, explore/search, service detail, booking flow (slots, packages, add-ons, address), bookings list/detail with lifecycle actions, honest payment states (hosted checkout + polling, never simulated success), reviews, messaging, notifications, favorites, profile/settings.
- **Provider experience**: dashboard, services CRUD + moderation submission, bookings management, availability, earnings/payouts, verification documents, payment account, reviews.
- **Admin experience** (iOS): overview dashboard (`GET /admin/overview` — users, catalog, bookings, finances, disputes), user directory with role filters/search, suspend (with reason) and reactivate, moderation of services (`pending_review` queue, approve/reject/suspend) and provider verifications, bookings oversight with status filters/search, and admin profile/sign-out. All actions are authorized and audit-logged server-side; the iOS UI never grants privileges.
- **Models** mirror the backend DTOs exactly (booking lifecycle `pending → accepted → confirmed → in_progress → completed` + `rejected/cancelled/refunded/disputed`, integer XOF, commission snapshot). No Stripe remnants and no third-party iOS SDKs.
- **Tests**: 84 unit tests (`APIClientTests`, `ViewModelTests`, `ModelDecodingTests`, `FormattingTests`, `RootExperienceTests`) covering transport, auth refresh, envelopes, role-based routing, admin view models and mutations, booking idempotency, payment unavailable states, decoding and XOF/date/phone formatting. All pass on the iOS Simulator.
- **Privacy**: `PrivacyInfo.xcprivacy` declares UserDefaults required-reason access and collected data categories; no tracking.

External dependencies still pending (by design): PayDunya merchant verification, global commission configuration, APNs/email delivery, App Store review assets — tracked in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Quick start

### Prerequisites
- Node.js 22+
- PostgreSQL 16 (or a Supabase project / `supabase start`)
- Xcode 16+ (tested with Xcode 27.3 / iOS 27.2 Simulator) and [XcodeGen](https://github.com/yonaskolb/XcodeGen) for the iOS app

### Backend
```bash
cd backend
cp .env.example .env        # fill in Supabase + (optional) PayDunya values
npm install
npm run db:push             # apply migrations to your Supabase project
npm run dev                 # http://localhost:3000
```

#### Local dev stack without Docker

If Docker / the Supabase CLI is unavailable, `npm run dev:local` runs the full API locally against PostgreSQL + PostgREST while email/password auth stays in Supabase Cloud:

```bash
cd backend
# In .env: SUPABASE_REMOTE_URL=https://<project>.supabase.co
#          SUPABASE_URL=http://127.0.0.1:54321
#          SUPABASE_JWT_SECRET / SUPABASE_SERVICE_ROLE_KEY from the Supabase dashboard
npm run dev:local           # starts PostgREST :3001, gateway :54321, seeds accounts, starts API :3000
```

It requires local PostgreSQL on `:5432` and PostgREST (`brew install postgrest`). It creates/migrates `natch_dev` on first run, and is safe to re-run.

### Test accounts (development only)

`npm run seed:test-users` (also run automatically by `npm run dev:local`) creates/refreshes the three accounts below and an idempotent demo dataset: customer address, verified provider profile with weekly availability, payout account, 6 approved services with photos, 11 bookings covering every key status (pending requests, confirmed today/upcoming, in progress, completed, rejected, cancelled), 6 succeeded payments with ledger entries, payout history (paid, processing, failed), and 3 customer reviews. All accounts share the same password:

| Role | Email | Password |
|------|-------|----------|
| Admin | `admin@natch.sn` | `NatchTest2026!` |
| Client (customer) | `client@natch.sn` | `NatchTest2026!` |
| Prestataire (provider) | `prestataire@natch.sn` | `NatchTest2026!` |

Override the password with `TEST_USER_PASSWORD=... npm run seed:test-users`. Never run this seeding script against production.

### Database tests (local PostgreSQL)
```bash
cd backend
./supabase/tests/run_all_tests.sh   # recreates clean DBs, applies migrations, runs RLS + RPC suites
```

### Admin dashboard
```bash
cd admin-dashboard
cp .env.example .env        # set VITE_API_URL
npm install
npm run dev                 # http://localhost:5173
```

### iOS
```bash
cd ios/Natch
xcodegen generate           # regenerate Natch.xcodeproj from project.yml
open Natch.xcodeproj        # build & run on an iOS 18+ Simulator
```
Debug builds target the local backend (`http://localhost:3000/api/v1`, see `Config/Debug.xcconfig`). Release builds target `https://api.natch.sn/api/v1` — set the `API_BASE_URL` build setting (or `Info.plist` value) to your deployed API host before archiving.

With the local stack running (`cd backend && npm run dev:local`), sign in with the test accounts above to see each role's entry point: `admin@natch.sn` → admin dashboard (Tableau, Utilisateurs, Modération, Réservations, Profil), `prestataire@natch.sn` → provider workspace (dashboard, services with photos, bookings, gains/décaissements), `client@natch.sn` → customer marketplace and bookings. To refresh demo data manually: `cd backend && npm run seed:test-users`.

Build and test locally on macOS with Xcode / `xcodebuild` (iOS is never built in CI):
```bash
cd ios/Natch
xcodebuild -project Natch.xcodeproj -scheme Natch \
  -destination 'platform=iOS Simulator,name=iPhone 17' \
  build test
```

## Engineering standards (2026)

The stack is aligned with current mobile and API engineering practice ([OWASP API Security Top 10 – 2023](https://owasp.org/API-Security/editions/2023/en/0x11-t10/), [Swift data-race safety migration guide](https://github.com/swiftlang/swift-migration-guide), Apple privacy manifests):

**iOS**
- **Swift Concurrency correctness**: UI state is `@MainActor`-isolated, DTOs are `Sendable` value types, and `APIClient` is the only `@unchecked Sendable` boundary (guarded by `NSLock` for tokens and single-flight refresh). Runs in Swift 5 language mode today and is structured to adopt Swift 6 strict concurrency incrementally.
- **Privacy by design**: `PrivacyInfo.xcprivacy` privacy manifest bundled in the app, no third-party trackers/SDKs, tokens stored in the Keychain (never `UserDefaults`), ATS enforced with a dev-only localhost exception, usage strings in French.
- **Resilience & UX**: fail-fast networking (no indefinite `waitsForConnectivity`), French error envelope mapping, honest loading/empty/error/unavailable states, no simulated payment success, Dynamic Type + VoiceOver accessibility labels, adaptive light/dark palette.
- **Deterministic tooling**: `project.yml` + XcodeGen, no committed `Package.resolved` hacks. iOS builds and unit tests are run locally on the maintainer's Mac with Xcode and an iOS Simulator (`xcodebuild`); GitHub Actions intentionally does not build iOS.
- **Store readiness**: privacy manifest, `ITSAppUsesNonExemptEncryption=false`, bundle ID `sn.natch.ios`, iPhone family, versioned build settings; App Store Connect metadata/screenshots and TestFlight remain release tasks.

**Backend & data**
- **API security (OWASP API Top 10)**: object-level authorization in services plus PostgreSQL RLS; function-level authorization (`requireAuth`, admin middleware); property-level allow-listing through Zod schemas; rate limiting and Helmet; idempotency keys on money-moving endpoints; strict error envelope; webhook signatures verified against provider APIs before state changes.
- **Money integrity**: integer XOF arithmetic only, single global commission in basis points (unset by default), immutable commission snapshot per payment, append-only balanced ledger.
- **Operability**: strict TypeScript + ESLint, structured logging (pino) with request IDs and audit log, `/health` endpoint, 12-factor env configuration, versioned `/api/v1` routes, migrations under version control.
- **Delivery**: frequent trunk-based commits, CI gates (typecheck · lint · unit/integration tests · build) for backend and dashboard plus database suites; iOS builds/tests run locally with Xcode; Vercel for the static admin dashboard; a long-running Node host for the API (webhooks/sweeps); Supabase/PostgreSQL for data.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [API](docs/API.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [Payment Providers](docs/PAYMENT_PROVIDERS.md)
- [Security](docs/SECURITY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Roadmap](docs/ROADMAP.md)

## License

Proprietary — All rights reserved.