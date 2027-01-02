# PayDunya Sandbox Verification Procedure

Status of this procedure: **written but not yet executed**. No PayDunya merchant
account, KYC approval, or sandbox credentials are available in this repository
or build environment. The adapter remains conservative: hosted checkout is
implemented against the documented API shape but is **unverified**, while
refunds, payouts and split settlement are **manual/unsupported** until proven
otherwise. Production payments must remain disabled (`payments_enabled=false`)
and the global commission stays unset until the business decides it.

Do not change capability flags in
`backend/src/modules/payments/adapters/paydunya-provider.ts` based on this
procedure alone: only update them after the corresponding sandbox run has
passed and evidence (request/response IDs, timestamps, ledger queries) is
recorded and reviewed.

## 1. Safety preconditions

1. Use a **staging or local environment**, never production:
   - `NODE_ENV=test` or `NODE_ENV=development`
   - `PAYDUNYA_SANDBOX=true`
   - `PAYMENTS`/`payments_enabled=false` until step 4
   - Backend, database and PayDunya merchant must be sandbox/test accounts.
2. Do **not** print or commit secrets. Configure PayDunya sandbox keys only in
   the host's secret environment (or untracked `backend/.env` locally):
   `PAYDUNYA_MASTER_KEY`, `PAYDUNYA_PRIVATE_KEY`, `PAYDUNYA_PUBLIC_KEY`,
   `PAYDUNYA_TOKEN`. All four must be present together for
   `PayDunyaProvider.isConfigured` to be true.
3. Expose the backend over HTTPS for provider callbacks, e.g. a staging host or
   a tunnel, and set `API_URL` to that public HTTPS base URL so hosted checkout
   `cancel_url`/`return_url` resolve correctly. Configure the IPN URL in the
   PayDunya merchant console (confirm the exact console field during onboarding;
   it is not represented in this repository).
4. Prepare a non-production database snapshot/backup and a staging admin,
   customer and verified provider account. Use a fresh test booking for each
   scenario.
5. Run the local automated baseline first:
   ```bash
   cd backend
   ./supabase/tests/run_all_tests.sh
   npm test
   npm run test:e2e   # explicit mock adapter only — no real money
   ```
   The mock E2E suite is **not** PayDunya evidence; it only proves the
   provider-agnostic payment/ledger lifecycle.

## 2. Enable sandbox collection

In staging only, acting as an administrator:

1. Set the global commission via `PUT /api/v1/admin/config/commission`
   (e.g. `{ "bps": 1000 }` — 10%, test only). Confirm the audit log entry.
2. Confirm `payment_provider` is `paydunya` via
   `PUT /api/v1/admin/config/payment_provider` (`{ "value": "paydunya" }`).
3. A provider payment account must be `ready` before
   `POST /api/v1/payments/intent` is allowed. Provider submission only creates
   a `pending` account and there is **no admin HTTP endpoint** that activates
   it (known production gap — see [PRODUCTION_AUDIT.md](PRODUCTION_AUDIT.md)).
   For the sandbox run only, after recording the submitted account, set
   `provider_payment_accounts.payment_provider='paydunya'` and
   `account_status='ready'` in the **staging** database (keep
   `external_account_id=null` so payouts stay manual/pending). Do not perform
   this direct update on production.
4. Create an accepted booking between the test customer and verified provider,
   then enable payments via `PUT /api/v1/admin/config/payments_enabled`
   (`{ "value": true }`). Confirm `GET /api/v1/platform/config` reflects it.

## 3. Test matrix and evidence to capture

For every scenario record: UTC timestamp, booking/payment/refund/payout IDs,
PayDunya token/transaction ID, API response, webhook body/headers (redact
secrets), relevant database rows and SQL ledger balance query.

### A. Hosted checkout (collection)

1. Customer calls `POST /api/v1/payments/intent` with a booking ID and
   `Idempotency-Key`. Capture response (`paymentId`, `checkoutUrl`, `provider`,
   `expiresAt`).
2. Verify the checkout URL opens PayDunya sandbox and shows the exact booking
   amount in XOF, French description, Natch store name, return/cancel URLs, and
   customer metadata.
3. Verify a pending payment row exists with `payment_provider='paydunya'`,
   `provider_reference` set, `commission_bps_snapshot` copied from current
   config, and `amount = commission + provider`.
4. Replay the intent with the same idempotency key: must return the same
   payment. Reuse the key for another booking/customer: must return 409.
5. Pay with the PayDunya sandbox test method. Capture PayDunya dashboard status
   and transaction ID.
6. Verify booking transitions `accepted -> confirmed`, payment becomes
   `succeeded`, `paid_at` and `provider_transaction_id` are populated, and
   booking status history + notifications are present.
7. Confirm the ledger capture has the expected commission/provider split and
   sums to zero:
   ```sql
   select entry_type, account, sum(amount_xof)
   from public.financial_ledger
   where payment_id = '<payment-id>'
   group by 1, 2 order by 1, 2;
   ```
8. Verify `GET /api/v1/payments/:id` and `POST /api/v1/payments/:id/sync`
   return consistent status; `sync` on a terminal payment must not re-apply
   ledger entries.
9. **Unknown capability check:** automatic refunds, payouts, split settlement
   and marketplace sub-accounts are not claimed. Record whether the merchant
   console exposes any such feature, but do not enable code paths for them
   without implementation and verification.

### B. Webhook/IPN authenticity and confirmation

1. Send the exact sandbox IPN payload and headers to
   `POST /api/v1/payments/webhooks/paydunya`. Verify processing.
2. **Forged payload:** send a syntactically valid IPN with a valid invoice
   reference but without the legitimate provider IPN signature / from an
   untrusted origin. The service must ignore payload status and re-confirm via
   `getPaymentStatus`; a pending provider invoice must not change local state.
3. **Signature header present but wrong:** with `paydunya-signature` or
   `x-signature`, the current adapter compares HMAC-SHA256 with the private key
   as a best-effort check and rejects mismatch. Confirm whether PayDunya's real
   IPN scheme matches this; if it uses another scheme, implement and test it
   before trusting the header. Until then, re-confirmation remains the only
   authority.
4. **Unparseable or missing-reference payload:** assert 400 and no state
   change.
5. **Unknown reference:** assert 200 `{received:true}` (to stop retries), no
   state change.
6. **Pending invoice status:** webhook returns 200 with `processed=0` and does
   not confirm the booking.
7. **Forged succeeded IPN for an actually pending payment:** re-confirmation
   returns pending → local state remains pending.
8. Capture the raw provider response from `getPaymentStatus` (may contain
   customer PII; redact before storing evidence).

### C. Duplicate delivery and replay

1. After a successful payment, deliver the same IPN sequentially 3× and
   concurrently 5×. Assert all successful/known responses do not create a
   second ledger capture, duplicate booking history transition, or second
   notification.
2. Confirm the ledger still has exactly the original capture entry set and
   `select count(*)` for payment id is unchanged.
3. Repeat with a failed/cancelled invoice: only one `failed` transition and
   no capture ledger entries.
4. Verify the partial unique index
   `idx_payments_one_active_per_booking` prevents two active attempts; after a
   failed attempt, a retry must work once.

### D. Failure, cancellation and expiry paths

1. Cancel/decline payment in sandbox → verify `applyPaymentFailed` marks
   payment `failed` (booking stays `accepted` for retry until expiry). Check
   which PayDunya invoice status maps to cancellation (`cancelled`) and whether
   any status should map to `failed` — the adapter currently maps `completed`,
   `pending`, `cancelled`, otherwise `unknown`; document gaps and do not assume
   `failed` is returned.
2. Let a payment expire past `expires_at`: `POST /payments/intent` releases the
   expired active attempt to `failed` and allows a new attempt; expiry sweep
   cancels stale accepted bookings after `payment_expires_at`.
3. Provider API unavailable/timeout: currently `fetch` calls in the PayDunya
   adapter have no explicit request timeout. Test outage behavior carefully on
   staging; observe whether webhook requests hang or return 5xx, and whether
   retries are safe. Treat this as a hardening item before production.
4. Amount mismatch: if PayDunya reports an amount different from the local
   payment snapshot, `applyPaymentSucceeded` must reject (`Montant confirmé
   par le fournisseur incohérent`); verify no local confirmation or ledger
   write occurs. Use a deliberately altered sandbox invoice amount only if the
   sandbox console allows it; otherwise cover via adapter-level integration
   test and record as unverified end-to-end.
5. Provider error at invoice creation: confirm payment row transitions to
   `failed`, client receives a payment error, and no ledger entries exist.

### E. Refunds (manual process only)

1. Request a refund as the customer (or admin) on the succeeded booking.
   Because `refunds=false` on PayDunya, a refund row must remain `pending`
   (manual), with no automated provider call.
2. Perform the refund manually in the PayDunya merchant console (or verify
   whether API refunds are available for this merchant; if not, document the
   manual procedure). Capture the PayDunya refund reference.
3. Admin confirms via the admin refund-confirm endpoint with the provider
   reference. Verify:
   - refund becomes completed, payment becomes `partially_refunded` or
     `refunded` (full), booking becomes `refunded` on full refund;
   - refund ledger entries are balanced and proportional commission/provider
     reversal is recorded;
   - `get_provider_balance` subtracts provider reversal and matches available
     payout capacity;
   - duplicate confirmation is rejected (409) and no second ledger set exists.
4. Test incorrect reason authorization and manual confirmation failure paths.

### F. Payouts (manual process only)

1. With `payouts=false`, provider `POST /api/v1/payouts` creates a `pending`
   payout via atomic RPC; no provider payout API call is expected.
2. Perform the payout manually from the PayDunya merchant console.
3. Admin confirms settlement with the PayDunya payout reference; verify payout
   `paid`, `payout_settled` ledger entry (negative amount on provider account),
   notifications, balance (`paid_out` increases, `pending` decreases), and
   audit log.
4. Admin marks a pending payout failed: verify reservation released, balance
   restored, audit log, and notification; provider can retry with a new key.
5. Do **not** mark `payouts` capability true unless a dedicated PayDunya
   disbursement API is contracted and tested end-to-end.

### G. Reconciliation and ledger consistency

1. Export/compare sandbox PayDunya transactions against local succeeded
   payments by `provider_reference` and amount. Document any discrepancies.
2. For every local succeeded payment, check ledger captures exist exactly once
   and totals satisfy:
   ```sql
   -- Every payment's ledger entries must sum to zero.
   select payment_id, sum(amount_xof) as net
   from public.financial_ledger
   where payment_id is not null
   group by payment_id
   having sum(amount_xof) <> 0;
   ```
3. Recompute expected commission with
   `round(amount * commission_bps_snapshot / 10000)` and compare stored
   commission/provider amounts and ledger entries; confirm historical snapshots
   are unchanged after an admin changes the global commission.
4. Check unbounded/stuck payments (`pending` older than expiry) and payouts
   (`pending`/`processing` older than operating SLA). Note that there is **no
   automatic scheduled provider reconciliation job** — only admin-triggered
   `POST /payments/:id/sync` and a 10-minute local expiry sweep. Record that as
   a production operational gap unless one is added later.
5. Check financial reporting totals over all rows (the admin report now fetches
   exhaustive pages; validate against SQL aggregates, not just the UI).

## 4. Exit criteria before any production change

- Every scenario above has recorded evidence on a real PayDunya sandbox run
  with the actual merchant account, including webhook authenticity and
  duplicate-delivery behavior.
- Merchant capabilities (collection, refunds, payouts, split/marketplace,
  fees, limits, KYC, settlement timing) are documented as verified or remain
  disabled/manual.
- Any signature scheme mismatch, amount mismatch, timeout, reconciliation or
  ledger discrepancy is resolved and re-tested.
- Only then consider enabling `payments_enabled` in production with monitored
  rollout, alerting, support runbook, backup/restore readiness and a manual
  refund/payout operating procedure.
