# Architecture

Natch is a multi-surface product: a native iOS app (customer + provider), a Node.js REST backend, a PostgreSQL/Supabase database, and a web administration dashboard. This document describes the architecture that is **actually implemented** in this repository.

## System overview

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   iOS app       │     │  Admin dashboard │     │  Payment provider│
│  (SwiftUI)      │     │  (React/Vite)    │     │  (PayDunya/mock) │
└────────┬────────┘     └────────┬─────────┘     └────────▲────────┘
         │  REST (Bearer JWT)    │  REST (Bearer JWT)     │ webhooks / API
         ▼                       ▼                        │
┌──────────────────────────────────────────┐              │
│         Backend (Express, TypeScript)     │◄─────────────┘
│  auth · users · providers · services ·    │
│  bookings · payments · reviews · messaging│
│  notifications · admin · platform         │
└──────────────────┬───────────────────────┘
                   │ service-role / user-scoped clients
                   ▼
┌──────────────────────────────────────────┐
│   PostgreSQL / Supabase                   │
│   PostgREST · Auth · Storage · Realtime   │
│   Row-Level Security · financial ledger   │
└──────────────────────────────────────────┘
```

## Backend

### Structure

```
backend/src/
├── index.ts              App wiring; webhooks mounted BEFORE JSON parser
├── config/               Zod-validated environment configuration
├── middleware/           auth (requireAuth/requireRole), validation (Zod),
│                         rate limiting, centralized error handler
├── shared/               errors, logger, supabase clients, payment-provider interface
├── types/database.ts     Generated Supabase types (from the real schema)
├── test-utils/           In-memory Supabase emulator for tests
└── modules/
    ├── auth/             Supabase Auth integration, Apple Sign-In, sessions
    ├── users/            Profile, addresses, favorites, account deletion
    ├── providers/        Onboarding, verification, availability, dashboard
    ├── services/         Catalog, categories, moderation, search
    ├── bookings/         Lifecycle, capacity-checked creation, disputes
    ├── payments/         Intents, webhooks, refunds, payouts, ledger,
    │                     commission engine, PayDunya + mock adapters
    ├── reviews/          Reviews, responses, reports
    ├── messaging/        Conversations, messages
    ├── notifications/    In-app notifications, push-token registry
    ├── admin/            Oversight, verification, moderation, financial
    │                     ops, config, analytics, disputes, audit log
    └── platform/         Public non-secret configuration
```

### Design principles

- **Modular**: each domain is a module with `routes.ts`, `service.ts`, `schemas.ts`.
- **Server-authoritative**: all sensitive logic (pricing, commissions, permissions, payment status, availability) runs on the server. The client never supplies prices, commission rates, roles, or payment statuses.
- **Typed end to end**: TypeScript strict mode; Supabase client typed against the generated `Database` type; Zod validation at the edge.
- **Centralized error handling**: a single error handler maps `AppError` subclasses (and Zod errors) to a consistent `{ error: { code, message, details } }` envelope with correct HTTP status codes.
- **Consistent response shape**: lists return `{ data, meta: { pagination } }`; single resources return `{ data }`.

### Authentication & authorization

- Supabase Auth is the source of truth for credentials. The public schema **never stores password hashes**.
- `requireAuth` verifies the bearer token via Supabase and loads the user's `role` (`customer` | `admin`).
- "Provider" is **not a role** — a customer becomes a provider by creating a `provider_profiles` row. This lets one account hold both customer and provider experiences without role-switching.
- `requireRole(...)` gates admin-only routes. Resource ownership is validated in every service (a customer can only touch their own bookings/payments; a provider only their own).
- Row-Level Security is the second enforcement layer (see [DATABASE.md](DATABASE.md)).

### Payment architecture

The payment system is built around a **provider-agnostic interface** (`shared/payment-provider.ts`). The rest of the application depends only on this interface, never on a concrete provider.

```
PaymentProvider (interface)
├── PayDunyaProvider   (adapters/paydunya-provider.ts) — Senegal-capable;
│                        capabilities honestly flagged (see PAYMENT_PROVIDERS.md)
└── MockPaymentProvider (adapters/mock-provider.ts) — dev/test only;
                           constructor throws if NODE_ENV=production
```

Five distinct financial operations are kept separate and never conflated:

1. **Customer payment collection** (provider checkout)
2. **Internal commission allocation** (ledger)
3. **Provider proceeds allocation** (ledger)
4. **Actual provider payout** (provider API or audited manual process)
5. **Confirmed settlement** (only after provider confirmation)

A successful customer payment does **not** imply the provider has been paid.

**Webhook security model:** webhook events are treated as *notifications only*. The service layer re-confirms every terminal status with the provider API (`getPaymentStatus`) before touching payments, bookings, or the ledger. A forged or replayed webhook can never move money or state.

**Reliability:** idempotency keys on payments, ledger entries, and refunds; conditional (compare-and-set) status updates; an append-only ledger; a periodic sweep that expires unpaid bookings.

### Commission engine

`modules/payments/commission.ts` implements the single global commission:

- Expressed in **basis points** (integer). Unset by default → `CommissionNotConfiguredError` → payments refused.
- `computeSplit(amount, bps)` uses **integer arithmetic**: `commission = round(amount × bps / 10 000)`, `provider = amount − commission` (guaranteeing `amount = commission + provider`).
- Every payment stores `commission_bps_snapshot`; historical transactions are never affected by rate changes.

### Financial ledger

`financial_ledger` is an append-only table (a DB trigger blocks UPDATE/DELETE). Every movement is recorded with an idempotency key so the financial state of any transaction is reconstructable:

- Capture: `customer −gross`, `platform +commission`, `provider +provider_share` (sums to zero)
- Refund: `customer +refund`, `platform −commission_share`, `provider −provider_share` (sums to zero)
- Payout settlement: `provider −amount` (only on provider-confirmed settlement)

## Database

PostgreSQL / Supabase. See [DATABASE.md](DATABASE.md) for the full schema. Key points:

- UUID primary keys, foreign keys, unique constraints, indexes, timestamps.
- Row-Level Security on every table; transactional tables are **read-only for authenticated users** (all writes go through the backend service role after authorization checks).
- Atomic booking creation via `create_booking_with_capacity_check` (advisory lock + capacity/overlap/working-hours validation + server-side pricing).

## Admin dashboard

React + TypeScript (Vite). Server-backed data via TanStack Query; React Router for navigation; Recharts for analytics.

- **Authentication**: logs in through the backend (`/auth/login`), rejects non-admin accounts, stores the access token, and reacts to global 401s.
- **Pages**: Dashboard, Users, Providers (verification), Services (moderation), Bookings, Financial (transactions/payouts/refunds), Disputes, Analytics, Settings (commission config), Audit logs.
- **State handling**: every data screen has loading / error / empty states.
- **Financial confirmations** (payout settled, refund executed) are represented as human-verified actions and are audit-logged server-side.

## iOS app

SwiftUI, MVVM + Coordinator, Swift Concurrency, dependency injection via a `ServiceContainer`. The app talks to the backend REST API (Bearer JWT) and uses Supabase only for Realtime (messages/notifications) and token infrastructure.

**Status:** the build system is repaired (XcodeGen spec generates real targets; Stripe dependency removed), but the application source requires a data-layer rewrite to compile and run against this backend. See the [README status](../README.md#ios-application-status) and [ROADMAP](ROADMAP.md) for the precise remaining work. The backend contract it must target is specified in [API.md](API.md).

## Cross-cutting concerns

- **Audit logging**: every privileged admin mutation writes an immutable `admin_audit_logs` row (actor, before/after values, IP, user agent).
- **Rate limiting**: per-class in-memory limiters (auth, search, mutation, webhook, global API).
- **Configuration**: business parameters live in the `platform_config` table (not the environment); secrets live in the environment and are never exposed to clients.
- **Observability**: structured Pino logging with request IDs.