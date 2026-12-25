# Architecture Document

## Overview

Natch is a three-tier service marketplace platform consisting of:
1. **iOS Application** - Customer and provider facing native app
2. **Backend API** - Business logic, authentication, payments, data persistence
3. **Admin Dashboard** - Administrative interface for platform management

## System Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   iOS App       │     │  Admin Dashboard │     │  External APIs  │
│  (Swift/SwiftUI)│     │   (React/TS)     │     │  (Stripe, etc.) │
└────────┬────────┘     └────────┬────────┘     └────────┬────────┘
         │                       │                       │
         └───────────────────────┼───────────────────────┘
                                 │
                    ┌────────────▼────────────┐
                    │     Backend API         │
                    │   (Node.js/TypeScript)  │
                    │     + Supabase          │
                    └────────────┬────────────┘
                                 │
                    ┌────────────▼────────────┐
                    │    PostgreSQL           │
                    │   (via Supabase)        │
                    └─────────────────────────┘
```

## iOS Application Architecture

### MVVM + Coordinators Pattern

```
View Layer (SwiftUI)
    │
    ▼
ViewModel Layer (ObservableObject + @MainActor)
    │
    ▼
UseCase/Service Layer (Domain Logic)
    │
    ▼
Repository Layer (Data Access)
    │
    ▼
Data Sources (Supabase, Local SwiftData, Stripe)
```

### Key Components

- **Views**: Pure SwiftUI, state-driven, no business logic
- **ViewModels**: @MainActor, handle UI state, coordinate use cases
- **UseCases**: Single-responsibility business logic, testable
- **Repositories**: Abstract data access, implement protocols
- **Models**: SwiftData for local, Codable for API
- **Coordinators**: Navigation flow management

### Dependency Injection

Using protocol-based DI with a container:

```swift
protocol ServiceProvider {
    var authService: AuthServiceProtocol { get }
    var marketplaceService: MarketplaceServiceProtocol { get }
    var bookingService: BookingServiceProtocol { get }
    var paymentService: PaymentServiceProtocol { get }
    var messagingService: MessagingServiceProtocol { get }
    var notificationService: NotificationServiceProtocol { get }
}
```

## Backend Architecture

### Layered Architecture

```
┌─────────────────────────────────────┐
│          Routes (Express)           │
├─────────────────────────────────────┤
│        Controllers / Handlers       │
├─────────────────────────────────────┤
│           Services (Business)       │
├─────────────────────────────────────┤
│          Repositories (Data)        │
├─────────────────────────────────────┤
│        Supabase Client / DB         │
└─────────────────────────────────────┘
```

### Key Principles

- **Server-side authority**: All financial calculations, authorization, validation
- **Webhook-driven**: Payment events processed via verified Stripe webhooks
- **Idempotency**: All payment operations use idempotency keys
- **Audit logging**: All mutations logged for compliance
- **Row Level Security**: Supabase RLS policies enforce data isolation

### API Design

- RESTful with JSON
- Versioned: `/api/v1/`
- Standardized error responses
- Pagination with cursor-based approach
- OpenAPI/Swagger documentation

## Database Architecture

### Core Entities

See [DATABASE.md](DATABASE.md) for complete schema.

Key relationships:
- Users → Roles (Customer, Provider, Admin)
- Providers → Services (1:N)
- Services → Bookings (1:N)
- Bookings → Payments (1:1)
- Payments → Commissions (1:1)
- Payments → Payouts (1:N)
- Users → Conversations (N:M)
- Conversations → Messages (1:N)

### Security

- RLS policies on all tables
- Service role key only for backend
- Anon key for client with RLS
- Encrypted sensitive fields (PII, financial)

## Payment Architecture

### PayDunya Marketplace Model

Using **PayDunya Split Payments** with **automatic commission deduction**:

```
Customer Payment
       │
       ▼
┌──────────────────┐
│  PayDunya Invoice │  (Customer → Platform)
│   with Split     │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐     ┌──────────────────┐
│ Platform Account │     │ Provider Sub-Account │
│  (Commission)    │     │   (Proceeds)     │
└──────────────────┘     └──────────────────┘
```

### Transaction Flow

1. Customer creates booking → Backend creates PayDunya invoice with `split` configuration
2. Customer pays via preferred method (Orange Money, Wave, Card, Bank Transfer)
3. PayDunya webhook confirms payment → Verifies HMAC signature
4. PayDunya automatically splits: Platform commission → Platform account, Provider amount → Provider sub-account
5. Backend records commission and payout records
6. Provider receives funds in PayDunya sub-account → Initiates withdrawal to bank/mobile money

### Commission Calculation

```
Provider Proceeds = Service Price - Platform Commission
Platform Commission = Service Price × Global Commission Rate
```

All calculations in XOF (smallest unit: 1 FCFA), using integer arithmetic.

### Payment Provider Abstraction

The backend implements a provider-agnostic `PaymentProvider` protocol supporting:
- PayDunya (primary - marketplace split payments)
- Wave (direct integration - high adoption)
- Orange Money (via PayDunya)
- CinetPay (fallback)

All financial calculations happen server-side. Client never handles sensitive payment data.

### Implemented Endpoints

- `POST /api/v1/payments/intent` - Create PayDunya invoice for booking
- `POST /payments/confirm` - Confirm payment via webhook or client
- `POST /payments/refund` - Process refund request
- `GET /payments/:id` - Get payment details
- `GET /provider/me/payouts` - List provider payouts
- `GET /provider/me/earnings` - Get provider earnings summary
- `POST /webhooks/paydunya` - Handle PayDunya webhook events

## Authentication & Authorization

### User Roles

| Role | Description | Permissions |
|------|-------------|-------------|
| Customer | Service consumer | Browse, book, pay, review |
| Provider | Service seller | Manage services, calendar, earnings |
| Admin | Platform operator | Full system access (RBAC) |

### Auth Flow

1. Email/password or Sign in with Apple
2. Supabase Auth issues JWT
3. JWT contains role claim
4. Backend validates JWT on each request
5. RLS policies enforce row-level access

### Provider Verification States

- `unverified` - Initial state
- `pending_verification` - Documents submitted
- `verified` - Approved by admin
- `suspended` - Disabled by admin

## Real-time Features

Using Supabase Realtime:
- Booking status updates
- New messages
- Provider availability changes
- Admin notifications

## File Storage

Supabase Storage buckets:
- `provider-avatars` - Profile images
- `service-images` - Service portfolio
- `verification-documents` - KYC documents
- `chat-attachments` - Message images

## Caching Strategy

- **iOS**: SwiftData for offline-first, URLCache for images
- **Backend**: Redis (via Supabase) for session, rate limiting
- **Admin**: React Query with stale-while-revalidate

## Error Handling

### Standardized Error Response

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable message",
    "details": {}
  }
}
```

### Error Categories

- `VALIDATION_ERROR` - Input validation failed
- `AUTHENTICATION_ERROR` - Auth required/invalid
- `AUTHORIZATION_ERROR` - Insufficient permissions
- `NOT_FOUND` - Resource not found
- `CONFLICT` - Resource conflict (double booking)
- `PAYMENT_ERROR` - Stripe payment failed
- `INTERNAL_ERROR` - Unexpected server error

## Monitoring & Observability

- **Logging**: Structured JSON logs (Pino)
- **Metrics**: Prometheus-compatible (custom)
- **Tracing**: OpenTelemetry (planned)
- **Alerting**: On critical errors, payment failures

## Deployment Architecture

### Environments

| Environment | Purpose | URL |
|-------------|---------|-----|
| Development | Local dev | localhost |
| Staging | Pre-production | staging.natch.sn |
| Production | Live | natch.sn |

### Infrastructure

- **Backend**: Railway/Render/Fly.io (Node.js)
- **Database**: Supabase Cloud (PostgreSQL)
- **Storage**: Supabase Storage
- **CDN**: Supabase CDN / Cloudflare
- **iOS**: TestFlight → App Store
- **Admin**: Vercel/Netlify

## Security Considerations

- All secrets in environment variables
- Stripe webhook signature verification
- Rate limiting on auth endpoints
- CORS configured per environment
- Content Security Policy headers
- Regular dependency audits
- Penetration testing before launch

## Scalability Considerations

- Horizontal scaling of backend workers
- Database connection pooling (PgBouncer via Supabase)
- Read replicas for analytics queries
- Background job queue for async operations
- CDN for static assets