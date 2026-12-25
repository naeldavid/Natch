# API Contracts

## Overview

RESTful API v1 served at `/api/v1/`. All requests/responses use JSON.

Base URL: `https://api.natch.sn/api/v1` (production)

## Authentication

### JWT Bearer Token

```
Authorization: Bearer <supabase_jwt>
```

Token issued by Supabase Auth, contains:
- `sub`: User UUID
- `role`: `customer` | `provider` | `admin`
- `email`: User email
- `exp`: Expiration timestamp

### Service Role (Backend Only)

```
Authorization: Bearer <service_role_key>
```

Used for webhook handlers, admin operations, background jobs.

## Standard Headers

| Header | Required | Description |
|--------|----------|-------------|
| `Authorization` | Yes* | Bearer token |
| `Content-Type` | Yes | `application/json` |
| `Accept` | Yes | `application/json` |
| `Idempotency-Key` | For mutations | Unique key for retry safety |
| `X-Request-ID` | Auto | Request tracing |

*Not required for public endpoints.

## Standard Response Format

### Success

```json
{
  "data": {},
  "meta": {}
}
```

### Error

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message",
    "details": {}
  }
}
```

### Pagination

```json
{
  "data": [],
  "meta": {
    "pagination": {
      "cursor": "opaque_cursor_string",
      "has_more": true,
      "limit": 20
    }
  }
}
```

## Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Request validation failed |
| `UNAUTHENTICATED` | 401 | Missing/invalid token |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `CONFLICT` | 409 | Resource conflict |
| `RATE_LIMITED` | 429 | Too many requests |
| `PAYMENT_FAILED` | 402 | Stripe payment error |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

## Rate Limiting

- Auth endpoints: 10 req/min
- Search: 30 req/min
- Mutations: 60 req/min
- Webhooks: 100 req/min

Headers returned:
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`

## Versioning

URL versioning: `/api/v1/`
Breaking changes → new version.
Non-breaking additions → same version.

---

## Endpoints

### Authentication

#### POST /auth/register

Register new user.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "securePassword123",
  "first_name": "Jean",
  "last_name": "Dupont",
  "phone": "+221771234567",
  "role": "customer"
}
```

**Response:** 201
```json
{
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "role": "customer",
      "email_verified": false
    },
    "session": {
      "access_token": "jwt",
      "refresh_token": "jwt",
      "expires_in": 3600
    }
  }
}
```

#### POST /auth/login

Email/password login.

**Request:**
```json
{
  "email": "user@example.com",
  "password": "securePassword123"
}
```

**Response:** 200 (same as register)

#### POST /auth/apple

Sign in with Apple.

**Request:**
```json
{
  "identity_token": "apple_identity_token",
  "authorization_code": "apple_auth_code",
  "full_name": {"givenName": "Jean", "familyName": "Dupont"}
}
```

**Response:** 200 (same as register)

#### POST /auth/refresh

Refresh access token.

**Request:**
```json
{
  "refresh_token": "jwt"
}
```

**Response:** 200
```json
{
  "data": {
    "access_token": "jwt",
    "expires_in": 3600
  }
}
```

#### POST /auth/logout

Revoke refresh token.

**Request:**
```json
{
  "refresh_token": "jwt"
}
```

**Response:** 204

#### POST /auth/password/reset/request

Request password reset email.

**Request:**
```json
{
  "email": "user@example.com"
}
```

**Response:** 204

#### POST /auth/password/reset/confirm

Confirm password reset.

**Request:**
```json
{
  "token": "reset_token_from_email",
  "password": "newSecurePassword123"
}
```

**Response:** 204

#### POST /auth/email/verify

Verify email with token.

**Request:**
```json
{
  "token": "verification_token_from_email"
}
```

**Response:** 204

#### POST /auth/phone/verify

Verify phone with OTP.

**Request:**
```json
{
  "phone": "+221771234567",
  "code": "123456"
}
```

**Response:** 204

---

### Users & Profiles

#### GET /users/me

Get current user profile.

**Response:** 200
```json
{
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "role": "customer",
    "email_verified": true,
    "phone": "+221771234567",
    "phone_verified": false,
    "profile": {
      "first_name": "Jean",
      "last_name": "Dupont",
      "avatar_url": "https://...",
      "date_of_birth": "1990-01-01",
      "preferred_language": "fr",
      "timezone": "Africa/Dakar",
      "notification_preferences": {}
    }
  }
}
```

#### PATCH /users/me

Update current user profile.

**Request:**
```json
{
  "first_name": "Jean",
  "last_name": "Dupont",
  "avatar_url": "https://...",
  "date_of_birth": "1990-01-01",
  "notification_preferences": {
    "push": true,
    "email": false
  }
}
```

**Response:** 200 (updated profile)

#### DELETE /users/me

Delete account (soft delete).

**Response:** 204

#### GET /users/me/addresses

List saved addresses.

**Response:** 200
```json
{
  "data": [
    {
      "id": "uuid",
      "label": "home",
      "recipient_name": "Jean Dupont",
      "phone": "+221771234567",
      "address_line_1": "123 Rue de la Paix",
      "city": "Dakar",
      "region": "Dakar",
      "postal_code": "10000",
      "country": "SN",
      "latitude": 14.7167,
      "longitude": -17.4677,
      "is_default": true
    }
  ]
}
```

#### POST /users/me/addresses

Create address.

**Request:** (address object without id)

**Response:** 201 (created address)

#### PATCH /users/me/addresses/{id}

Update address.

**Response:** 200 (updated address)

#### DELETE /users/me/addresses/{id}

Delete address.

**Response:** 204

---

### Provider Profile (Provider Role)

#### GET /provider/me

Get provider profile.

**Response:** 200
```json
{
  "data": {
    "user_id": "uuid",
    "business_name": "Dupont Services",
    "description": "Plomberie et électricité",
    "verification_status": "verified",
    "average_rating": 4.8,
    "total_reviews": 42,
    "total_completed_bookings": 156,
    "response_time_minutes": 15,
    "is_available": true,
    "coverage_radius_km": 30,
    "base_location": {"latitude": 14.7167, "longitude": -17.4677},
    "payment_account": {
      "onboarding_complete": true,
      "charges_enabled": true,
      "payouts_enabled": true
    }
  }
}
```

#### PATCH /provider/me

Update provider profile.

**Request:**
```json
{
  "business_name": "Dupont Services",
  "description": "Plomberie, électricité, climatisation",
  "coverage_radius_km": 50,
  "base_latitude": 14.7167,
  "base_longitude": -17.4677
}
```

#### POST /provider/me/verification/documents

Upload verification document.

**Request:** multipart/form-data
- `document_type`: `id_card` | `business_license` | `insurance` | `certification`
- `file`: binary

**Response:** 201
```json
{
  "data": {
    "id": "uuid",
    "document_type": "id_card",
    "file_url": "https://...",
    "status": "pending"
  }
}
```

#### GET /provider/me/verification/documents

List verification documents.

#### POST /provider/me/payment-account/onboarding

Create PayDunya sub-account onboarding link.

**Response:** 200
```json
{
  "data": {
    "onboarding_url": "https://app.paydunya.com/onboarding/...",
    "expires_at": "2026-12-23T10:00:00Z"
  }
}
```

#### GET /provider/me/payment-account

Get PayDunya payment account status.

**Response:** 200
```json
{
  "data": {
    "onboarding_complete": true,
    "charges_enabled": true,
    "payouts_enabled": true,
    "paydunya_subaccount_id": "sub_xxx"
  }
}
```

---

### Categories

#### GET /categories

List all active categories (tree structure).

**Query:**
- `include_inactive`: boolean (admin only)

**Response:** 200
```json
{
  "data": [
    {
      "id": "uuid",
      "name_fr": "Services à domicile",
      "slug": "home-services",
      "description_fr": "Entretien, réparation, nettoyage",
      "icon_name": "house.fill",
      "image_url": "https://...",
      "display_order": 1,
      "subcategories": [
        {"id": "uuid", "name_fr": "Plomberie", "slug": "plumbing", ...}
      ]
    }
  ]
}
```

#### GET /categories/{id}

Get category details.

#### POST /categories (Admin)

Create category.

#### PATCH /categories/{id} (Admin)

Update category.

#### DELETE /categories/{id} (Admin)

Delete category.

---

### Services

#### GET /services

Search and filter services.

**Query:**
- `q`: search text
- `category_id`: UUID
- `subcategory_id`: UUID
- `provider_id`: UUID
- `min_price`: integer (XOF)
- `max_price`: integer (XOF)
- `rating`: 1-5
- `latitude`: decimal
- `longitude`: decimal
- `radius_km`: integer (default 50)
- `sort`: `relevance` | `price_asc` | `price_desc` | `rating` | `distance` | `newest`
- `cursor`: pagination cursor
- `limit`: 1-50 (default 20)

**Response:** 200 (paginated)
```json
{
  "data": [
    {
      "id": "uuid",
      "provider": {
        "id": "uuid",
        "business_name": "Dupont Services",
        "avatar_url": "https://...",
        "verification_status": "verified",
        "average_rating": 4.8,
        "total_reviews": 42,
        "distance_km": 2.3
      },
      "category": {"id": "uuid", "name_fr": "Plomberie", "slug": "plumbing"},
      "title_fr": "Réparation fuite d'eau",
      "description_fr": "Intervention rapide pour fuites...",
      "pricing_model": "fixed",
      "base_price_xof": 15000,
      "estimated_duration_minutes": 60,
      "primary_image_url": "https://...",
      "is_favorite": false
    }
  ],
  "meta": {"pagination": {"cursor": "...", "has_more": true, "limit": 20}}
}
```

#### GET /services/{id}

Get service details.

**Response:** 200
```json
{
  "data": {
    "id": "uuid",
    "provider": {
      "id": "uuid",
      "business_name": "Dupont Services",
      "avatar_url": "https://...",
      "verification_status": "verified",
      "average_rating": 4.8,
      "total_reviews": 42,
      "total_completed_bookings": 156,
      "response_time_minutes": 15,
      "description": "Électricien certifié avec 10 ans d'expérience..."
    },
    "category": {"id": "uuid", "name_fr": "Plomberie", "slug": "plumbing"},
    "subcategory": {"id": "uuid", "name_fr": "Réparation fuites", "slug": "leak-repair"},
    "title_fr": "Réparation fuite d'eau",
    "description_fr": "Intervention rapide pour fuites d'eau...",
    "pricing_model": "fixed",
    "base_price_xof": 15000,
    "hourly_rate_xof": null,
    "estimated_duration_minutes": 60,
    "images": [
      {"id": "uuid", "image_url": "https://...", "is_primary": true}
    ],
    "options": [
      {"id": "uuid", "name_fr": "Pièces de rechange", "additional_price_xof": 5000, "is_required": false}
    ],
    "locations": [
      {
        "location_type": "provider_travels",
        "city": "Dakar",
        "travel_fee_xof": 2000,
        "max_travel_distance_km": 30
      }
    ],
    "availability": {
      "weekly_schedule": [
        {"day_of_week": 1, "slots": [{"start": "08:00", "end": "18:00"}]}
      ],
      "unavailable_dates": ["2026-12-25", "2026-01-01"]
    },
    "cancellation_policy": "Free cancellation 24h before",
    "reviews_summary": {
      "average_rating": 4.8,
      "total": 42,
      "distribution": {"5": 35, "4": 5, "3": 2, "2": 0, "1": 0}
    },
    "is_favorite": false
  }
}
```

#### POST /services (Provider)

Create service.

**Request:**
```json
{
  "category_id": "uuid",
  "subcategory_id": "uuid",
  "title_fr": "Réparation fuite d'eau",
  "description_fr": "Intervention rapide...",
  "pricing_model": "fixed",
  "base_price_xof": 15000,
  "estimated_duration_minutes": 60,
  "options": [
    {"name_fr": "Pièces de rechange", "additional_price_xof": 5000, "is_required": false}
  ],
  "locations": [
    {"location_type": "provider_travels", "city": "Dakar", "travel_fee_xof": 2000, "max_travel_distance_km": 30}
  ],
  "weekly_availability": [
    {"day_of_week": 1, "start_time": "08:00", "end_time": "18:00"}
  ]
}
```

**Response:** 201 (created service)

#### PATCH /services/{id} (Provider)

Update service.

#### DELETE /services/{id} (Provider)

Soft delete service.

#### POST /services/{id}/images (Provider)

Upload service image.

**Request:** multipart/form-data
- `file`: binary
- `is_primary`: boolean

#### DELETE /services/{id}/images/{image_id} (Provider)

Delete service image.

---

### Provider Availability

#### GET /provider/me/availability

Get provider availability.

**Response:** 200
```json
{
  "data": {
    "weekly_schedule": [
      {"day_of_week": 1, "start_time": "08:00", "end_time": "18:00"},
      {"day_of_week": 2, "start_time": "08:00", "end_time": "18:00"}
    ],
    "unavailable_dates": [
      {"id": "uuid", "start_date": "2026-12-25", "end_date": "2026-12-25", "reason": "Férié"}
    ],
    "buffer_minutes": 15,
    "max_booking_advance_days": 90
  }
}
```

#### POST /provider/me/availability/weekly

Add weekly availability slot.

**Request:**
```json
{
  "day_of_week": 1,
  "start_time": "08:00",
  "end_time": "18:00"
}
```

#### DELETE /provider/me/availability/weekly/{id}

Remove weekly slot.

#### POST /provider/me/availability/unavailable-dates

Add unavailable date range.

**Request:**
```json
{
  "start_date": "2026-12-25",
  "end_date": "2026-12-26",
  "reason": "Congés"
}
```

#### DELETE /provider/me/availability/unavailable-dates/{id}

Remove unavailable dates.

---

### Bookings

#### GET /bookings

List bookings (customer or provider).

**Query:**
- `status`: comma-separated statuses
- `role`: `customer` | `provider` (default: current user role)
- `cursor`, `limit`

**Response:** 200 (paginated)
```json
{
  "data": [
    {
      "id": "uuid",
      "booking_number": "NCH-2026-001234",
      "service": {
        "id": "uuid",
        "title_fr": "Réparation fuite d'eau",
        "primary_image_url": "https://..."
      },
      "customer": {"id": "uuid", "name": "Jean Dupont", "phone": "+221771234567"},
      "provider": {"id": "uuid", "business_name": "Dupont Services", "avatar_url": "https://..."},
      "status": "confirmed",
      "scheduled_start_at": "2026-12-23T10:00:00Z",
      "scheduled_end_at": "2026-12-23T11:00:00Z",
      "address": {"address_line_1": "123 Rue de la Paix", "city": "Dakar"},
      "total_amount_xof": 15000,
      "can_cancel": true,
      "can_reschedule": true
    }
  ]
}
```

#### GET /bookings/{id}

Get booking details.

**Response:** 200
```json
{
  "data": {
    "id": "uuid",
    "booking_number": "NCH-2026-001234",
    "service": {...},
    "customer": {...},
    "provider": {...},
    "status": "confirmed",
    "scheduled_start_at": "2026-12-23T10:00:00Z",
    "scheduled_end_at": "2026-12-23T11:00:00Z",
    "actual_start_at": null,
    "actual_end_at": null,
    "address": {...},
    "customer_notes": "Porte bleue, 2ème étage",
    "provider_notes": null,
    "cancellation_policy": "Free cancellation 24h before",
    "payment": {
      "id": "uuid",
      "amount_xof": 15000,
      "status": "succeeded",
      "paid_at": "2026-12-22T15:30:00Z"
    },
    "status_history": [
      {"from_status": "pending", "to_status": "confirmed", "changed_by": "provider", "created_at": "..."}
    ],
    "conversation_id": "uuid"
  }
}
```

#### POST /bookings (Customer)

Create booking request.

**Request:**
```json
{
  "service_id": "uuid",
  "scheduled_start_at": "2026-12-23T10:00:00Z",
  "address_id": "uuid", // or new address object
  "customer_notes": "Porte bleue, 2ème étage",
  "selected_options": ["option_uuid_1"],
  "idempotency_key": "unique_client_key"
}
```

**Response:** 201
```json
{
  "data": {
    "id": "uuid",
    "booking_number": "NCH-2026-001234",
    "status": "pending",
    "scheduled_start_at": "2026-12-23T10:00:00Z",
    "scheduled_end_at": "2026-12-23T11:00:00Z",
    "payment_intent": {
      "client_secret": "pi_xxx_secret_xxx",
      "amount_xof": 15000
    }
  }
}
```

#### PATCH /bookings/{id}/confirm (Provider)

Confirm booking.

**Request:**
```json
{
  "provider_notes": "Je serai là à 10h"
}
```

**Response:** 200 (updated booking)

#### PATCH /bookings/{id}/cancel

Cancel booking.

**Request:**
```json
{
  "reason": "Client a annulé"
}
```

**Response:** 200 (updated booking)

#### PATCH /bookings/{id}/reschedule

Reschedule booking.

**Request:**
```json
{
  "new_start_at": "2026-12-23T14:00:00Z",
  "reason": "Report demandé par le client"
}
```

**Response:** 200 (updated booking)

#### PATCH /bookings/{id}/start (Provider)

Mark booking as in progress.

**Response:** 200

#### PATCH /bookings/{id}/complete (Provider)

Mark booking as completed.

**Response:** 200

---

### Payments

#### POST /payments/intent

Create PayDunya invoice for booking.

**Request:**
```json
{
  "booking_id": "uuid",
  "payment_method_type": "orange_money", // orange_money, wave, card, bank_transfer
  "idempotency_key": "unique_key"
}
```

**Response:** 200
```json
{
  "data": {
    "payment_id": "uuid",
    "paydunya_invoice_token": "token_xxx",
    "paydunya_invoice_url": "https://app.paydunya.com/checkout/token_xxx",
    "amount_xof": 15000
  }
}
```

#### GET /payments/{id}

Get payment details.

#### POST /payments/{id}/refund (Admin/Provider with permission)

Request refund.

**Request:**
```json
{
  "amount_xof": 15000,
  "reason": "customer_request"
}
```

---

### Payouts (Provider)

#### GET /provider/me/payouts

List payouts.

**Query:** `status`, `cursor`, `limit`

**Response:** 200 (paginated)
```json
{
  "data": [
    {
      "id": "uuid",
      "booking_number": "NCH-2026-001234",
      "amount_xof": 13500,
      "status": "paid",
      "initiated_at": "2026-12-22T15:30:00Z",
      "paid_at": "2026-12-22T15:35:00Z"
    }
  ]
}
```

#### GET /provider/me/earnings

Get earnings summary.

**Response:** 200
```json
{
  "data": {
    "total_earnings_xof": 1250000,
    "pending_payouts_xof": 45000,
    "available_balance_xof": 1205000,
    "this_month_xof": 180000,
    "last_payout_at": "2026-12-20T10:00:00Z"
  }
}
```

---

### Messages

#### GET /conversations

List conversations.

**Response:** 200 (paginated)
```json
{
  "data": [
    {
      "id": "uuid",
      "booking": {"id": "uuid", "booking_number": "NCH-2026-001234"},
      "participants": [
        {"id": "uuid", "name": "Jean Dupont", "avatar_url": "https://...", "role": "customer"},
        {"id": "uuid", "name": "Dupont Services", "avatar_url": "https://...", "role": "provider"}
      ],
      "last_message": {
        "content": "Bonjour, je confirme pour demain 10h",
        "sender_id": "uuid",
        "created_at": "2026-12-22T15:30:00Z"
      },
      "unread_count": 2,
      "updated_at": "2026-12-22T15:30:00Z"
    }
  ]
}
```

#### GET /conversations/{id}/messages

Get messages (paginated, newest first).

#### POST /conversations/{id}/messages

Send message.

**Request:**
```json
{
  "content": "Bonjour, je serai là à 10h",
  "message_type": "text",
  "reply_to_message_id": "uuid"
}
```

**Response:** 201 (created message)

#### POST /conversations/{id}/messages/image

Send image message.

**Request:** multipart/form-data with `file`

#### PATCH /conversations/{id}/read

Mark conversation as read.

---

### Notifications

#### GET /notifications

List notifications.

**Query:** `unread_only`, `cursor`, `limit`

#### PATCH /notifications/{id}/read

Mark as read.

#### PATCH /notifications/read-all

Mark all as read.

---

### Reviews

#### GET /services/{id}/reviews

List reviews for service.

#### POST /bookings/{id}/review (Customer)

Create review.

**Request:**
```json
{
  "rating": 5,
  "comment_fr": "Excellent service, très professionnel !"
}
```

#### PATCH /reviews/{id}/respond (Provider)

Respond to review.

**Request:**
```json
{
  "provider_response_fr": "Merci pour votre avis !"
}
```

---

### Favorites

#### GET /favorites

List favorites.

**Query:** `type`: `services` | `providers`

#### POST /favorites/services/{id}

Add service to favorites.

#### DELETE /favorites/services/{id}

Remove service from favorites.

#### POST /favorites/providers/{id}

Add provider to favorites.

#### DELETE /favorites/providers/{id}

Remove provider from favorites.

---

### Reports

#### POST /reports

Submit report.

**Request:**
```json
{
  "reported_user_id": "uuid",
  "reported_service_id": "uuid",
  "reason": "fraud",
  "description": "Service non réalisé malgré paiement",
  "evidence_urls": ["https://..."]
}
```

---

### Support

#### POST /support/tickets

Create support ticket.

**Request:**
```json
{
  "subject": "Problème de paiement",
  "description": "Mon paiement a échoué mais j'ai été débité",
  "category": "billing"
}
```

#### GET /support/tickets

List user tickets.

---

### Admin Endpoints (Admin Role Required)

#### GET /admin/dashboard/stats

Platform statistics.

**Response:** 200
```json
{
  "data": {
    "users": {"total": 1250, "customers": 1100, "providers": 150, "new_this_month": 85},
    "bookings": {"total": 3420, "completed": 2980, "pending": 120, "cancelled": 320},
    "revenue": {
      "gmv_xof": 125000000,
      "platform_commission_xof": 12500000,
      "provider_payouts_xof": 112500000,
      "this_month_gmv_xof": 15000000
    },
    "providers": {"verified": 95, "pending": 25, "suspended": 5}
  }
}
```

#### GET /admin/users

List users (paginated, filterable).

#### PATCH /admin/users/{id}/suspend

Suspend user.

#### PATCH /admin/users/{id}/reactivate

Reactivate user.

#### GET /admin/providers/verification-queue

Providers pending verification.

#### PATCH /admin/providers/{id}/verify

Verify provider.

**Request:**
```json
{
  "action": "approve" | "reject",
  "rejection_reason": "Documents incomplets"
}
```

#### GET /admin/services

All services (moderation).

#### PATCH /admin/services/{id}/feature

Feature/unfeature service.

#### DELETE /admin/services/{id}

Remove service.

#### GET /admin/transactions

All transactions (paginated).

#### GET /admin/commissions

Commission records.

#### PATCH /admin/settings/commission

Update global commission rate.

**Request:**
```json
{
  "rate": 0.1200,
  "reason": "Ajustement annuel"
}
```

#### GET /admin/payouts

All payouts.

#### POST /admin/payouts/{id}/retry

Retry failed payout.

#### GET /admin/disputes

All disputes.

#### PATCH /admin/disputes/{id}/resolve

Resolve dispute.

#### GET /admin/audit-logs

Audit logs (paginated).

---

## Webhooks

### PayDunya Webhook

**Endpoint:** `POST /webhooks/paydunya`

**Headers:**
- `Paydunya-Signature`: HMAC SHA256 signature

**Events Handled:**
- `invoice.created`
- `invoice.paid`
- `invoice.failed`
- `invoice.cancelled`
- `split.completed`

### Supabase Webhooks (Database)

- `user.created` → Send welcome email
- `booking.created` → Notify provider
- `booking.confirmed` → Notify customer
- `message.created` → Push notification

---

## WebSocket (Supabase Realtime)

### Channels

- `bookings:{booking_id}` - Booking status updates
- `conversations:{conversation_id}` - New messages
- `provider:{provider_id}:availability` - Availability changes
- `notifications:{user_id}` - Real-time notifications
- `admin:alerts` - Admin notifications

### Event Format

```json
{
  "type": "INSERT" | "UPDATE" | "DELETE",
  "table": "bookings",
  "record": {...},
  "old_record": {...}
}
```

---

## SDKs

### iOS (Swift)

Generated from OpenAPI spec using `swift-openapi-generator`.

### Admin Dashboard (TypeScript)

Generated using `openapi-typescript` + `orval` for React Query hooks.