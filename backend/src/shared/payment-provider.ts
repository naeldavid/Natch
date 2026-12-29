/**
 * Provider-agnostic payment abstraction.
 *
 * The rest of the application depends ONLY on this interface — never on a
 * concrete provider. Adapters live in `src/modules/payments/adapters/`.
 *
 * Capability honesty rules (see docs/PAYMENT_PROVIDERS.md):
 *  - Every capability flag must reflect a VERIFIED provider feature
 *    (official docs, sandbox test, or merchant agreement). Unverified
 *    capabilities stay `false` and the service layer degrades to a manual,
 *    audited process instead of pretending automation exists.
 *  - `supported: false` results from refund()/createPayout() mean the adapter
 *    cannot automate that operation for the current merchant account.
 *
 * Financial model reminder:
 *  Natch never holds funds. Collecting a customer payment, allocating the
 *  commission, allocating provider proceeds, paying the provider out and
 *  confirming settlement are five distinct operations tracked separately.
 */

export type PaymentMethodKind =
  | 'orange_money'
  | 'wave'
  | 'moov_money'
  | 'card'
  | 'bank_transfer';

export interface PaymentProviderCapabilities {
  /** Provider hosts a checkout page the customer pays at (URL returned). */
  hostedCheckout: boolean;
  /** Refunds can be initiated through the provider API. */
  refunds: boolean;
  /** Payouts to provider accounts can be initiated through the provider API. */
  payouts: boolean;
  /** Automatic marketplace split to provider sub-accounts at collection time. */
  splitPayments: boolean;
  /** Signed/verifiable webhook notifications. */
  webhooks: boolean;
}

export interface CreatePaymentRequest {
  amountXof: number;
  currency: 'XOF';
  description: string;
  customerEmail?: string;
  customerPhone?: string;
  customerName?: string;
  paymentMethod?: PaymentMethodKind;
  returnUrl?: string;
  cancelUrl?: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}

export interface CreatedPayment {
  /** Provider-side reference (e.g. PayDunya invoice token). */
  providerReference: string;
  /** Hosted checkout URL, when the provider supports hosted checkout. */
  checkoutUrl?: string;
  expiresAt?: string;
  raw?: unknown;
}

export type ProviderPaymentStatus =
  | 'pending'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'unknown';

export interface PaymentStatusResult {
  status: ProviderPaymentStatus;
  providerTransactionId?: string;
  amountXof?: number;
  paidAt?: string;
  raw?: unknown;
}

export interface RefundRequest {
  providerReference: string;
  amountXof: number;
  reason?: string;
  idempotencyKey: string;
  metadata?: Record<string, string>;
}

export interface RefundResult {
  /** false => the adapter cannot automate this refund (manual process). */
  supported: boolean;
  success: boolean;
  providerReference?: string;
  failureReason?: string;
  raw?: unknown;
}

export type ProviderPayoutStatus = 'pending' | 'processing' | 'paid' | 'failed';

export interface PayoutRequest {
  providerAccountId: string;
  amountXof: number;
  currency: 'XOF';
  idempotencyKey: string;
  metadata?: Record<string, string>;
}

export interface PayoutResult {
  /** false => the adapter cannot automate this payout (manual process). */
  supported: boolean;
  success: boolean;
  providerReference?: string;
  status?: ProviderPayoutStatus;
  failureReason?: string;
  raw?: unknown;
}

export type WebhookEventType =
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payout.settled'
  | 'payout.failed'
  | 'unknown';

export interface WebhookEvent {
  type: WebhookEventType;
  providerReference?: string;
  providerTransactionId?: string;
  amountXof?: number;
  metadata: Record<string, string>;
  timestamp?: string;
  raw: Record<string, unknown>;
}

export interface WebhookVerificationResult {
  valid: boolean;
  event?: WebhookEvent;
  reason?: string;
}

export interface PaymentProvider {
  readonly name: string;
  readonly capabilities: PaymentProviderCapabilities;
  /** False when required credentials are missing — payment creation refused. */
  readonly isConfigured: boolean;

  createPayment(request: CreatePaymentRequest): Promise<CreatedPayment>;
  getPaymentStatus(providerReference: string): Promise<PaymentStatusResult>;
  refund(request: RefundRequest): Promise<RefundResult>;
  createPayout(request: PayoutRequest): Promise<PayoutResult>;
  getPayoutStatus(providerReference: string): Promise<PayoutResult>;

  /**
   * Verify and parse a webhook notification. Implementations MUST NOT trust
   * the payload alone: the service layer re-confirms terminal statuses with
   * getPaymentStatus()/getPayoutStatus() before acting on any event.
   */
  verifyWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<WebhookVerificationResult>;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const providers = new Map<string, PaymentProvider>();

export function registerPaymentProvider(provider: PaymentProvider): void {
  providers.set(provider.name, provider);
}

export function getPaymentProvider(name: string): PaymentProvider | undefined {
  return providers.get(name);
}

export function listPaymentProviders(): PaymentProvider[] {
  return [...providers.values()];
}