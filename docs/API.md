# API

REST API served by the backend at `/api/v1`. Every endpoint listed here is **actually registered and functional** (verified by the integration test suite). This document describes only what exists.

## Conventions

- **Base URL**: `https://<host>/api/v1` (local: `http://localhost:3000/api/v1`).
- **Auth**: `Authorization: Bearer <supabase-access-token>` on protected routes.
- **Response envelope**:
  - Lists → `{ "data": [...], "meta": { "pagination": { "cursor", "hasMore", "limit" } } }`
  - Single resource → `{ "data": {...} }`
  - Error → `{ "error": { "code", "message", "details?" } }`
- **Status codes**: 200 OK, 201 Created, 204 No Content, 400 validation, 401 unauthenticated, 403 forbidden, 404 not found, 409 conflict, 429 rate-limited, 503 feature disabled / commission unset, 500 server error.
- **Idempotency**: mutations accept an `Idempotency-Key` header (booking creation, payment intent, payout request). Replays are safe.
- **Pagination**: cursor-based. Pass `cursor` + `limit` query params; follow `meta.pagination.cursor` while `hasMore` is true.
- **Money**: integer XOF everywhere. Commission in basis points (10 000 = 100 %).

## Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | — | Liveness/version probe |

## Auth — `/auth`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/auth/register` | — | Create account (email/password). Returns `{ session, user }` |
| POST | `/auth/login` | — | Sign in. Returns `{ session, user }`. Bootstrap admins (ADMIN_EMAILS) promoted |
| POST | `/auth/apple` | — | Sign in with Apple (identity token verified against Apple JWKS) |
| POST | `/auth/refresh` | — | Exchange refresh token for a new session |
| POST | `/auth/logout` | Bearer | Revoke session (best-effort) |
| POST | `/auth/password/reset/request` | — | Request password reset email |
| POST | `/auth/password/update` | Bearer | Set a new password (recovery session) |
| POST | `/auth/email/resend-verification` | Bearer | Resend email verification |
| GET | `/auth/me` | Bearer | Current user |

## Users — `/users` (all require auth)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/users/me` | Profile (incl. `isProvider`) |
| PATCH | `/users/me` | Update profile / phone / preferences |
| DELETE | `/users/me` | Soft-delete account (financial records preserved) |
| GET | `/users/me/addresses` | List addresses |
| POST | `/users/me/addresses` | Create address |
| PATCH | `/users/me/addresses/:id` | Update address |
| DELETE | `/users/me/addresses/:id` | Delete address |
| GET | `/users/me/favorites` | List favorites |
| POST | `/users/me/favorites` | Add favorite (`service`/`provider`) |
| DELETE | `/users/me/favorites/:id` | Remove favorite |
| POST | `/users/me/recently-viewed` | Record a viewed service |
| GET | `/users/me/recently-viewed` | List recently viewed |

## Providers — `/providers`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/providers/:id/public` | — | Public marketplace profile |
| POST | `/providers` | Bearer | Become a provider (creates profile) |
| GET | `/providers/me` | Bearer | My provider profile + payment account |
| PATCH | `/providers/me` | Bearer | Update business profile / booking rules |
| GET | `/providers/me/dashboard` | Bearer | Dashboard: requests, today/upcoming, balance, reviews |
| GET | `/providers/me/verification/documents` | Bearer | List verification documents |
| POST | `/providers/me/verification/documents` | Bearer | Submit a document reference |
| POST | `/providers/me/verification/submit` | Bearer | Submit dossier for review (→ pending_verification) |
| GET | `/providers/me/verification/history` | Bearer | Verification decision history |
| GET | `/providers/me/payment-account` | Bearer | Payout account status |
| POST | `/providers/me/payment-account` | Bearer | Submit payout account (→ admin confirmation) |
| GET | `/providers/me/availability/weekly` | Bearer | Weekly schedule |
| POST | `/providers/me/availability/weekly` | Bearer | Add weekly window |
| PATCH | `/providers/me/availability/weekly/:id` | Bearer | Update window |
| DELETE | `/providers/me/availability/weekly/:id` | Bearer | Delete window |
| GET | `/providers/me/availability/unavailable-dates` | Bearer | Unavailable dates |
| POST | `/providers/me/availability/unavailable-dates` | Bearer | Add unavailable range |
| DELETE | `/providers/me/availability/unavailable-dates/:id` | Bearer | Delete unavailable range |
| GET | `/providers/me/availability/slots/:serviceId?from&to` | Bearer | Candidate slots for a service |

## Services (catalog) — `/services`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/services/categories` | — | Category tree (with service counts) |
| GET | `/services` | — | Search: `query, categoryId, minPrice, maxPrice, sort, cursor, limit` |
| GET | `/services/featured` | — | Featured services |
| GET | `/services/popular` | — | Popular services |
| GET | `/services/mine` | Bearer | My services (any status) |
| GET | `/services/:id` | — | Service detail (owner sees unapproved) |
| GET | `/services/:id/availability?from&to` | — | Available slots |
| POST | `/services` | Bearer | Create service (→ draft) |
| PATCH | `/services/:id` | Bearer | Update service + components |
| POST | `/services/:id/submit-review` | Bearer | Submit for moderation (→ pending_review) |
| POST | `/services/:id/deactivate` | Bearer | Deactivate (soft) |
| POST | `/services/:id/activate` | Bearer | Reactivate |

## Bookings — `/bookings` (all require auth)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/bookings` | Create booking (server-priced, capacity-checked). Body: `serviceId, scheduledStart, packageIds?, addOnIds?, address?, customerNotes?` |
| GET | `/bookings?role=customer\|provider&status=&cursor&limit` | List my bookings |
| GET | `/bookings/:id` | Booking detail (participants only) |
| PATCH | `/bookings/:id/accept` | Provider accepts (→ accepted, sets payment deadline) |
| PATCH | `/bookings/:id/reject` | Provider rejects (body: `reason?`) |
| PATCH | `/bookings/:id/cancel` | Cancel (body: `reason?`); triggers refund when eligible |
| PATCH | `/bookings/:id/start` | Provider starts (confirmed → in_progress) |
| PATCH | `/bookings/:id/complete` | Provider completes (in_progress → completed) |
| POST | `/bookings/:id/dispute` | Open dispute (body: `reason, description?`) |

## Payments — `/payments`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/payments/intent` | Bearer | Create payment for an **accepted** booking. Body: `bookingId, paymentMethod?`. Returns checkout URL. Refused while payments disabled or commission unset |
| GET | `/payments/:id` | Bearer | Payment detail (participants) |
| POST | `/payments/:id/sync` | Bearer | Re-confirm status with provider |
| POST | `/payments/webhooks/paydunya` | — | PayDunya IPN (raw body). Re-confirms before applying |
| GET | `/payments/mock/checkout/:reference` | — | **Dev/test only** mock checkout page |
| POST | `/payments/mock/:reference/pay\|fail` | — | **Dev/test only** simulate outcome |

## Payouts — `/payouts` (require auth)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/payouts` | My payout history |
| GET | `/payouts/earnings` | Balance + totals (earnings, commission, net, refunded) |
| POST | `/payouts` | Request payout (body: `amountXof`); validated against available balance |

## Refunds — `/refunds` (require auth)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/refunds` | Request refund (body: `paymentId, amountXof?, reason`). Automated when the provider supports it; otherwise pending manual (audited) confirmation |

## Reviews — `/reviews`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/reviews?serviceId=&providerId=&cursor&limit` | — | Public reviews |
| POST | `/reviews` | Bearer | Review a completed booking (body: `bookingId, rating, titleFr?, commentFr?`) |
| GET | `/reviews/mine` | Bearer | My reviews |
| GET | `/reviews/provider` | Bearer | Reviews about me (provider) |
| PATCH | `/reviews/:id/respond` | Bearer | Provider response |
| POST | `/reviews/:id/report` | Bearer | Report a review |
| DELETE | `/reviews/:id` | Bearer | Delete my review |

## Messaging — `/messaging` (require auth)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/messaging/conversations` | My conversations (with unread counts) |
| POST | `/messaging/conversations` | Get-or-create (body: `otherUserId, bookingId?`) |
| GET | `/messaging/conversations/:conversationId/participant` | Other participant summary |
| GET | `/messaging/conversations/:conversationId/messages` | Message history |
| POST | `/messaging/conversations/:conversationId/messages` | Send (body: `content` or `attachmentUrl`) |
| POST | `/messaging/conversations/:conversationId/read` | Mark read |

## Notifications — `/notifications` (require auth)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/notifications?cursor&limit&unread` | List notifications |
| GET | `/notifications/unread-count` | Unread count |
| POST | `/notifications/:id/read` | Mark one read |
| POST | `/notifications/read-all` | Mark all read |
| POST | `/notifications/push-token` | Register APNs token (body: `token, platform?`) |

## Admin — `/admin` (require auth + admin role)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/admin/overview` | Platform counts + financial totals |
| GET | `/admin/analytics?days` | Booking/volume/commission series + popular categories |
| GET | `/admin/users?role&status&query&cursor&limit` | List users |
| GET | `/admin/users/:id` | User detail |
| POST | `/admin/users/:id/suspend` | Suspend (body: `reason`) — audited |
| POST | `/admin/users/:id/reactivate` | Reactivate — audited |
| GET | `/admin/providers?status&query&cursor&limit` | List providers |
| GET | `/admin/providers/:id/verification` | Provider + documents + history |
| POST | `/admin/providers/:id/verification/documents/:documentId` | Review a document (body: `decision, note?`) |
| POST | `/admin/providers/:id/verification` | Verification decision (body: `decision: approve\|reject\|suspend, reason?`) — audited |
| GET | `/admin/services?status&query&cursor&limit` | Moderation queue |
| POST | `/admin/services/:id/moderate` | Moderate (body: `decision: approved\|rejected\|suspended, note?`) — audited |
| POST | `/admin/categories` | Create category — audited |
| PATCH | `/admin/categories/:id` | Update category — audited |
| DELETE | `/admin/categories/:id` | Delete category — audited |
| GET | `/admin/bookings?status&query&cursor&limit` | All bookings |
| GET | `/admin/financial/transactions?status&cursor&limit` | Payments |
| GET | `/admin/financial/report?from&to` | Financial report |
| GET | `/admin/financial/payouts?status&cursor&limit` | Payouts |
| POST | `/admin/financial/payouts/:id/confirm` | Confirm payout settled (body: `providerReference?`) — audited |
| POST | `/admin/financial/payouts/:id/fail` | Mark payout failed (body: `reason`) — audited |
| GET | `/admin/financial/refunds?status` | Refunds |
| POST | `/admin/financial/refunds/:id/confirm` | Confirm refund executed (body: `providerReference?`) — audited |
| POST | `/admin/financial/payments/:id/sync` | Re-confirm a payment — audited |
| GET | `/admin/config` | All platform config |
| PUT | `/admin/config/commission` | Set global commission (body: `commissionBps` 0–10000) — audited |
| PUT | `/admin/config/:key` | Update an allowed config key — audited |
| GET | `/admin/disputes?status` | Disputes |
| PATCH | `/admin/disputes/:id/status` | Set `under_review`/`closed` — audited |
| POST | `/admin/disputes/:id/resolve` | Resolve (body: `resolution, resolutionType, refundAmountXof?, finalBookingStatus?`) — audited |
| GET | `/admin/review-reports` | Pending review reports |
| POST | `/admin/review-reports/:id/resolve` | Resolve report (body: `action, hideReview?`) — audited |
| GET | `/admin/audit-logs?cursor&limit` | Audit trail |
| POST | `/admin/maintenance/expire-bookings` | Run expiry sweep |

## Platform — `/platform`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/platform/config` | — | Public, non-secret configuration (payments flag, currency, limits) |

## Notes

- The **commission rate is unset by default**. `POST /payments/intent` returns **503 `COMMISSION_NOT_CONFIGURED`** until an admin sets it via `PUT /admin/config/commission`.
- `POST /payments/intent` returns **503 `FEATURE_DISABLED`** while `payments_enabled` is false.
- Webhook endpoints are mounted **before** the JSON body parser so signatures can be verified against the raw bytes.