# Payment Providers

This document records the **actual, verified** state of payment provider integration for Natch (Senegal). It deliberately avoids claiming capabilities that have not been confirmed.

## Guiding rules

Natch's payment layer enforces these rules in code (see `backend/src/shared/payment-provider.ts` and `backend/src/modules/payments/`):

1. **Provider-agnostic**: the application depends only on the `PaymentProvider` interface, never a concrete provider.
2. **Capability honesty**: every capability flag must reflect a *verified* feature. Unverified capabilities stay `false`, and the service layer degrades to a **manual, audited** process instead of pretending automation exists.
3. **Five distinct operations**, never conflated: collection → commission allocation → provider-proceeds allocation → provider payout → confirmed settlement.
4. **Webhooks are notifications, not proof**: terminal statuses are re-confirmed with the provider API before any state or ledger change.
5. **Natch never holds funds.** No wallet/escrow of third-party money is created. "Provider payable" ledger entries represent amounts owed, settled directly by the payment provider.
6. **Production payments stay disabled** until merchant requirements are satisfied (`payments_enabled` defaults to `false`; commission is unset by default).

## Capability classification key

| Label | Meaning |
|-------|---------|
| ✅ Verified (docs) | Confirmed against official provider documentation |
| ✅ Verified (sandbox) | Confirmed by running against the provider sandbox |
| ✅ Confirmed (merchant) | Confirmed via the merchant agreement / console |
| ❓ Unverified | Not yet confirmed — treated as unavailable/manual |
| ⛔ Unsupported | Not offered for this merchant/account |

---

## PayDunya (primary candidate)

- **Website**: https://paydunya.com
- **Coverage**: Senegal, Côte d'Ivoire, Benin, Burkina Faso, Mali
- **Methods**: Orange Money, Wave, Moov Money, Card (Visa/Mastercard), Bank transfer
- **Regulation**: BCEAO (West African central bank)

### Verification status

> **Important:** PayDunya's developer documentation could **not be reached from the build environment** used to produce this repository, and **no merchant credentials are configured**. Consequently, **no PayDunya capability is marked verified below.** The adapter is implemented against the publicly documented v1 `checkout-invoice` API shape, but it has **not** been run against the sandbox, and the merchant's actual entitlements are unknown. This is stated plainly rather than glossed over.

| Capability | Status | Notes |
|------------|--------|-------|
| Merchant eligibility (Senegal) | ❓ Unverified | Requires a Senegalese business registration + KYC with PayDunya |
| Currency (XOF) | ❓ Unverified | PayDunya operates in XOF markets; exact merchant enablement unconfirmed |
| Payment methods (Orange Money, Wave, Moov, Card) | ❓ Unverified | Documented methods; merchant enablement unconfirmed |
| Collection (hosted checkout) | ❓ Unverified | Implemented vs. documented API; **sandbox run pending** |
| Marketplace / split payments | ❓ Unverified | Treated as **unsupported** — Natch allocates internally and pays providers out separately |
| Provider payouts (disbursement API) | ❓ Unverified | Treated as **unsupported** — manual + audited process |
| Payout timing | ❓ Unverified | Unknown for this merchant |
| Refunds (API) | ❓ Unverified | Treated as **unsupported** — manual + audited process |
| Webhooks (IPN) | ❓ Unverified | IPN documented; **signature scheme unverified**. Service re-confirms status via API before acting, so a forged IPN cannot move money |
| Fees & limits | ❓ Unverified | Unknown for this merchant |
| KYC requirements | ❓ Unverified | Expected (business docs); unconfirmed |
| Sandbox availability | ❓ Unverified | Sandbox base URL used in the adapter, but never exercised here |
| Production activation | ❌ Not active | `payments_enabled = false` until all above are confirmed |

### Adapter behavior (current)

`backend/src/modules/payments/adapters/paydunya-provider.ts`:

- `createPayment` → `POST checkout-invoice/create` (documented v1 shape), returns the hosted `invoice_url`.
- `getPaymentStatus` → `POST checkout-invoice/confirm/{token}`; interprets `invoice.status`. Used for **re-confirmation** (webhooks are never trusted alone).
- `refund` → returns `supported: false` (manual process) — because API refunds are unverified.
- `createPayout` / `getPayoutStatus` → return `supported: false` (manual process) — because disbursement is unverified.
- `verifyWebhook` → best-effort parse + optional HMAC check; **the caller re-confirms regardless**.

---

## Mock adapter (development / testing only)

`backend/src/modules/payments/adapters/mock-provider.ts`

- **Purpose**: exercise the full booking → payment → commission → ledger → payout pipeline end-to-end without merchant credentials.
- **Hard guard**: the constructor **throws if `NODE_ENV=production`**. It is registered only outside production.
- **Capabilities** (simulated): hosted checkout, refunds, payouts — all clearly labelled as simulations. The mock checkout page states "Aucun argent réel n'est impliqué."
- **Not a real payment.** Nothing it does moves real money, and it is never presented as real.

---

## Wave (direct)

- **Coverage**: Senegal, Côte d'Ivoire (Wave wallets). High adoption in Senegal.
- **Status**: ❌ **Not integrated.** Wave's business API requires an application/approval process. Marketplace split and bank payout capabilities are limited. Considered as a future direct integration or via PayDunya (which aggregates Wave).

## Orange Money

- **Coverage**: Senegal and 17 African countries. Largest mobile-money network.
- **Status**: ❌ **Not integrated directly.** Merchant partnership + contract required. Typically accessed via an aggregator (PayDunya) in v1.

## CinetPay (fallback candidate)

- **Coverage**: 10+ Francophone African countries; Orange Money, Wave, MTN MoMo, Card.
- **Status**: ❌ **Not integrated.** Documented as a potential fallback if PayDunya onboarding stalls.

---

## Stripe

⛔ **Removed.** Stripe Connect is **not suitable for a Senegal-incorporated business** (requires US/EU/UK incorporation for the marketplace model). All Stripe code, dependencies, environment variables, schemas and iOS SDK references have been **removed** from this repository. No Stripe-specific logic remains.

---

## Sandbox verification procedure

A complete, step-by-step sandbox verification procedure (hosted checkout,
webhook authenticity, duplicate delivery, failures, manual refunds, manual
payouts, reconciliation and ledger consistency) is documented in
[PAYDUNYA_SANDBOX_VERIFICATION.md](PAYDUNYA_SANDBOX_VERIFICATION.md). It has
**not been executed yet** — no merchant sandbox credentials exist in this
environment. Production payments stay disabled until it passes.

## What must happen before production payments

1. Register the Senegalese business and complete PayDunya KYC/merchant onboarding.
2. Obtain and securely configure PayDunya credentials (master/private/public key + token) — **never committed**.
3. **Verify each capability against the sandbox** and update the table above with evidence:
   - collection (hosted checkout),
   - refunds,
   - payouts/disbursement,
   - split/marketplace behavior,
   - IPN webhook signature scheme.
4. Decide the payout operating model (automated vs. manual+audited) based on verified disbursement capability.
5. Set the **global commission** (admin → Configuration) — payments remain blocked until then.
6. Enable `payments_enabled` only after all of the above.

Until then, the platform runs in **disabled-payments mode**: bookings and the full booking lifecycle work, but `POST /payments/intent` returns 503 and no real money moves. This is the honest, safe state for the current environment.