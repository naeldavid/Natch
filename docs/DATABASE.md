# Database

PostgreSQL 16 / Supabase. The schema is defined by **13 version-controlled migrations** that apply cleanly to a fresh database and are verified by automated test suites (see [Testing](#testing)).

## Migrations

| # | File | Contents |
|---|------|----------|
| 0001 | `extensions_and_helpers.sql` | uuid-ossp/pgcrypto, `set_updated_at()`, `protect_immutable()` trigger, Realtime publication |
| 0002 | `users_and_profiles.sql` | `users`, `user_profiles`, `booking_addresses`, `is_admin()` |
| 0003 | `providers.sql` | `provider_profiles`, `provider_verification_documents`, `provider_verification_history`, `provider_payment_accounts`, ownership helpers |
| 0004 | `catalog.sql` | `categories` (self-referencing subcategories), `services`, `service_images`, `service_packages`, `service_add_ons`, `service_locations` |
| 0005 | `availability.sql` | `provider_availability` (weekly), `provider_unavailable_dates` |
| 0006 | `bookings.sql` | `bookings`, `booking_selected_options`, `booking_status_history`, booking-number sequence, `compute_available_slots()`, `create_booking_with_capacity_check()`, `increment_completed_bookings()` |
| 0007 | `financial.sql` | `platform_config`, `payments`, `payouts`, `payout_items`, `refunds`, `financial_ledger`, `get_provider_balance()` |
| 0008 | `reviews.sql` | `reviews`, `review_reports`, provider-rating trigger |
| 0009 | `messaging_notifications.sql` | `conversations`, `messages`, `conversation_reads`, `notifications`, `push_tokens` |
| 0010 | `admin_disputes.sql` | `disputes`, `dispute_messages`, `admin_audit_logs`, `favorites`, `recently_viewed` |
| 0011 | `seed.sql` | Senegal launch categories + non-secret platform config (commission deliberately **not** seeded) |
| 0012 | `integrity_fixes.sql` | Strict booking RPC (package/add-on ownership, full-day window), financial race prevention (one active payment per booking, one pending refund per payment, payout idempotency, one open dispute per booking), atomic `create_payout_request` RPC, refund-aware `get_provider_balance`, review-rating triggers on delete |
| 0013 | `fix_available_slots.sql` | Fixes `compute_available_slots` candidate generation: slots were pushed outside the weekly window because `generate_series` offsets were multiplied by the slot duration a second time |

## Core tables

### Identity & profiles
- **`users`** — extends `auth.users` (FK). `role ∈ {customer, provider, admin}`, `is_active`, soft-delete (`deleted_at`), suspension fields. **No password column** — credentials live exclusively in Supabase Auth.
- **`user_profiles`** — 1:1 with users; name, avatar, notification/privacy preferences (JSONB).
- **`booking_addresses`** — saved addresses; at most one default per user (partial unique index).

### Providers
- **`provider_profiles`** — business profile, `verification_status ∈ {unverified, pending_verification, verified, suspended}`, booking rules (`slot_duration_minutes`, `max_concurrent_bookings`), rating aggregates.
- **`provider_verification_documents`** — uploaded identity/business documents with review status.
- **`provider_verification_history`** — append-only record of every verification decision.
- **`provider_payment_accounts`** — payout account at the payment provider. **Natch never holds funds**; the account is marked `ready` only after an administrator confirms onboarding in the provider's merchant console (PayDunya sub-account API is unverified — see [PAYMENT_PROVIDERS.md](PAYMENT_PROVIDERS.md)).

### Catalog
- **`categories`** — hierarchical (self-referencing `parent_id`); `name_fr`, `slug`, icon, sort order.
- **`services`** — `pricing_model ∈ {fixed, hourly, starting_from}`, integer `base_price_xof`, `moderation_status ∈ {draft, pending_review, approved, rejected, suspended}`, French full-text search index. Public discovery sees only `approved` + active + non-deleted.
- **`service_images` / `service_packages` / `service_add_ons` / `service_locations`** — 1:N components; packages and add-ons carry their own integer prices and are snapshotted onto bookings.

### Availability
- **`provider_availability`** — weekly windows (`day_of_week` 0=Monday…6=Sunday, start/end time).
- **`provider_unavailable_dates`** — date-range unavailability.

### Bookings
- **`bookings`** — lifecycle `pending → accepted → confirmed → in_progress → completed`, plus `rejected`, `cancelled`, `refunded`, `disputed`. Integer price snapshot (`base/packages/add_ons/travel/total`). Unique `booking_number` (`NCH-YYYY-n`) and `idempotency_key`.
- **`booking_selected_options`** — chosen packages/add-ons with name + price snapshots.
- **`booking_status_history`** — append-only transition log (immutable trigger).

### Financial (see also [ARCHITECTURE.md](ARCHITECTURE.md#financial-ledger))
- **`platform_config`** — key/value JSONB. Holds `payments_enabled`, `payment_provider`, payout/booking limits, and `global_commission_bps` (**absent until an admin sets it**).
- **`payments`** — one row per payment attempt. Integer `amount_xof`, `commission_bps_snapshot`, `commission_amount_xof`, `provider_amount_xof`, `refunded_amount_xof`. CHECK constraint enforces `amount = commission + provider` for terminal statuses. Idempotency key.
- **`financial_ledger`** — append-only (immutable trigger). Signed integer amounts; captures/refunds are balanced (sum to zero). Idempotency keys.
- **`payouts` / `payout_items`** — provider payouts; a payout is `paid` only after provider-confirmed settlement.
- **`refunds`** — refund requests with status and provider reference.

### Social & messaging
- **`reviews` / `review_reports`** — one review per completed booking; provider responses; reportable.
- **`conversations` / `messages` / `conversation_reads`** — canonical participant ordering (one conversation per pair); read state.
- **`notifications` / `push_tokens`** — in-app notifications; APNs device tokens.

### Admin & safety
- **`disputes` / `dispute_messages`** — dispute lifecycle with resolution + refund decision.
- **`admin_audit_logs`** — append-only audit trail (immutable trigger).
- **`favorites` / `recently_viewed`** — user personalization.

## Row-Level Security

RLS is enabled on **every** table. The enforcement model:

- **Transactional tables are read-only for authenticated users.** Bookings, payments, ledger, payouts, refunds, reviews, messages, notifications, disputes and audit logs have **select** policies only — all writes go through the backend (service role) after explicit authorization checks. This prevents clients from forging prices, statuses, or financial entries even if they bypass the API.
- **User-owned non-financial data** (`user_profiles`, `booking_addresses`, `favorites`, `recently_viewed`, `conversation_reads`, `push_tokens`, notification read-state) allows direct owner writes.
- **Public reads**: approved services, active categories, public reviews, provider marketplace summaries.
- **Admin reads** gated by `is_admin()` (security-definer helper).

This model is verified by the RLS test suite (28 assertions covering customer/provider/admin boundaries, role-escalation resistance, direct-write rejection, and ledger/history/audit immutability).

## Key functions

- **`create_booking_with_capacity_check(...)`** — atomic booking creation. Takes a transaction-level advisory lock on the provider, re-validates capacity/overlap, unavailable dates and working hours, prices the booking **from catalog data (never client input)**, snapshots options, and inserts booking + options + history. Idempotent by key. Raises dedicated SQLSTATEs (`NCH01`–`NCH06`).
- **`compute_available_slots(provider, from, to)`** — candidate slots honoring weekly windows, unavailable dates, existing bookings and capacity.
- **`get_provider_balance(provider)`** — earnings / paid-out / pending / available from the ledger + payouts.
- **`is_admin()`, `provider_id_for_user()`, `user_id_for_provider()`** — security-definer RLS helpers.

## Integer money

All monetary columns are `integer` XOF (the currency has no sub-unit). Commission is stored in basis points. Splits are computed with integer arithmetic and constrained so `amount = commission + provider`. Floating point is never used for financial values.

## Testing

```bash
cd backend
./supabase/tests/run_all_tests.sh
```

The runner recreates clean databases, applies the auth shim (`tests/setup_auth_shim.sql` — emulates `auth.users` + `auth.uid()`), applies all migrations, and runs:

- **`rls_smoke_test.sql`** — 28 assertions on access boundaries and immutability, executed under a dedicated `authenticated` role so RLS is genuinely enforced.
- **`booking_rpc_test.sql`** — 43 assertions on booking creation, pricing, capacity, idempotency, working-hours and unavailable-date enforcement, slot generation (including the 0013 fix), plus migration-0012 integrity regressions (cross-service option rejection, cross-customer idempotency conflicts, past bookings, unique active payment/refund/dispute constraints, atomic payout RPC, refund-aware provider balance).

Both suites pass against real PostgreSQL.