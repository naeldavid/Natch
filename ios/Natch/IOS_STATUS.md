# iOS Status

## Status: ✅ Builds, tests and runs

The SwiftUI app (`sn.natch.ios`, iOS 18+, French-only) compiles cleanly, its unit test suite is green, and it launches on the iOS Simulator against the local backend.

## Verified on 2026-12-29

| Check | Command | Result |
|-------|---------|--------|
| Generate project | `xcodegen generate` | ✅ real app + test targets, `Natch` scheme |
| Build | `xcodebuild -project Natch.xcodeproj -scheme Natch -destination 'id=<iPhone 17 Simulator>' build` | ✅ `** BUILD SUCCEEDED **` |
| Unit tests | `xcodebuild … test` | ✅ 69 tests, 0 failures (`APIClientTests` 17, `ViewModelTests` 14, `ModelDecodingTests` 30, `FormattingTests` 8) |
| Launch | `xcrun simctl install booted Natch.app && xcrun simctl launch booted sn.natch.ios` | ✅ onboarding rendered, no crash |
| Privacy manifest | check `Natch.app/PrivacyInfo.xcprivacy` | ✅ bundled |

## Architecture

- **MVVM + Coordinator**: view models are `@MainActor ObservableObject`; navigation is centralised in `AppRouter` (`Sources/Core/AppRouter.swift`) with per-tab paths and modal/full-screen routes.
- **DI**: `ServiceContainer` (`Sources/Core/ServiceContainer.swift`) is the composition root; tests inject a container over a mocked `URLSession`.
- **Keychain**: `KeychainService` uses the system Keychain and falls back to a thread-safe in-memory store when the Keychain is unavailable (unsigned CI simulator builds fail with `errSecMissingEntitlement`); unit tests use the in-memory store explicitly so they run identically on any machine/CI.
- **Networking**: `APIClient` wraps REST endpoints with `{ data }` / `{ data, meta }` envelope decoding, bearer tokens, proactive expiry checks, single-flight refresh (`POST /auth/refresh`), one 401 retry, idempotency keys and French `APIError` normalisation. No third-party iOS SDKs are linked (Supabase is server-side only).
- **Configuration**: `Config/Debug.xcconfig` → `http://localhost:3000/api/v1`; `Config/Release.xcconfig` → `https://api.natch.sn/api/v1`. URLs are escaped with `$()` because `//` starts a comment in xcconfig files.
- **Design system**: adaptive light/dark colours, typography, components, XOF/date/phone formatters, Dynamic Type and VoiceOver labels.
- **Features**:
  - Customer: onboarding/auth (email, Apple), home, explore/search, service detail, booking flow, bookings, detail lifecycle actions, payments (hosted checkout + status polling with honest unavailable states for `FEATURE_DISABLED` / `COMMISSION_NOT_CONFIGURED`), reviews, messaging, notifications, favorites, profile/settings.
  - Provider: dashboard, services CRUD + submission, bookings, availability, earnings/payouts, verification documents, payment account, reviews.
- **Models**: aligned with the backend DTOs (booking lifecycle, integer XOF prices, commission snapshot, payment/refund states). Single canonical declaration per type.

## Test coverage

Tests run against `MockURLProtocol`, with fixtures mirroring the real backend JSON (`Tests/TestFixtures.swift`):

- `APIClientTests` — envelope decoding, error normalisation, payments-disabled detection, validation details, bearer header, proactive refresh, 401 refresh/retry, refresh failure clears session, idempotency keys, query filtering.
- `ViewModelTests` — auth validation/login, booking flow + idempotency key, honest payment unavailable states and success-after-poll, bookings list filters, explore query params, notifications read-all, payouts validation + idempotency.
- `ModelDecodingTests` — every backend DTO decodes from realistic fixtures.
- `FormattingTests` — XOF formatting, dates, phone numbers, string trimming.

## Known limits / next steps

- Local backend is required for live data (`cd backend && npm run dev`); the app shows French network errors when it is unreachable.
- Payments stay disabled until an administrator sets the global commission and PayDunya merchant verification completes.
- Push notifications (APNs) and email delivery are server-side integrations not yet wired.
- App Store assets (screenshots, privacy policy URL, demo account) and TestFlight distribution remain release tasks.
- UI automation tests and Swift 6 language mode adoption are optional follow-ups.
