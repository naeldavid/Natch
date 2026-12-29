/**
 * PayDunya payment adapter.
 *
 * ┌─────────────────────────────────────────────────────────────────────┐
 * │ VERIFICATION STATUS (see docs/PAYMENT_PROVIDERS.md)                 │
 * │                                                                     │
 * │ The PayDunya developer documentation could not be reached from the  │
 * │ build environment, so the capability claims below are deliberately  │
 * │ conservative. Every flag set to `false` means "not verified for      │
 * │ this merchant account" — the service layer then falls back to a      │
 * │ manual, audited process instead of pretending automation exists.    │
 * │                                                                     │
 * │  hostedCheckout : implemented against the documented v1              │
 * │                   checkout-invoice API; sandbox run pending          │
 * │                   merchant credentials → UNVERIFIED                  │
 * │  refunds        : API refund availability for marketplace merchants  │
 * │                   is UNVERIFIED → treated as manual                  │
 * │  payouts        : disbursement API access is UNVERIFIED → manual     │
 * │  splitPayments  : automatic split settlement is UNVERIFIED →         │
 * │                   Natch allocates internally and pays providers      │
 * │                   out separately; funds are never held by Natch      │
 * │  webhooks       : IPN existence is documented, but its signature     │
 * │                   scheme is UNVERIFIED → the service layer always    │
 * │                   re-confirms terminal statuses via the API before   │
 * │                   acting on a webhook, so a forged notification      │
 * │                   cannot move money or state                         │
 * └─────────────────────────────────────────────────────────────────────┘
 */

import { config } from '../../../config/index.js';
import { logger } from '../../../shared/logger.js';
import type {
  CreatedPayment,
  CreatePaymentRequest,
  PaymentProvider,
  PaymentProviderCapabilities,
  PaymentStatusResult,
  PayoutRequest,
  PayoutResult,
  RefundRequest,
  RefundResult,
  WebhookVerificationResult,
} from '../../../shared/payment-provider.js';

const SANDBOX_BASE = 'https://app.sandbox.paydunya.com/api/v1';
const PRODUCTION_BASE = 'https://app.paydunya.com/api/v1';

interface PayDunyaResponse {
  response_code?: string;
  response_text?: string;
  status?: string;
  invoice_url?: string;
  invoice?: {
    token?: string;
    status?: string;
    amount_paid?: number;
    transactions?: Array<{ id?: string; status?: string }>;
  };
  [key: string]: unknown;
}

export class PayDunyaProvider implements PaymentProvider {
  readonly name = 'paydunya';

  readonly capabilities: PaymentProviderCapabilities = {
    hostedCheckout: true,
    // Unverified for marketplace merchants — refunds go through a manual,
    // audited process until confirmed with PayDunya.
    refunds: false,
    // Disbursement API access unverified — payouts are manual + audited.
    payouts: false,
    // Automatic split settlement unverified — Natch allocates internally.
    splitPayments: false,
    // IPN notifications are documented; signature scheme unverified. The
    // service layer re-confirms every terminal status via getPaymentStatus.
    webhooks: true,
  };

  private get baseUrl(): string {
    return config.payment.paydunya.sandbox ? SANDBOX_BASE : PRODUCTION_BASE;
  }

  get isConfigured(): boolean {
    return config.payment.paydunya.configured;
  }

  private headers(): Record<string, string> {
    const pd = config.payment.paydunya;
    return {
      'Content-Type': 'application/json',
      'PayDunya-MASTER-KEY': pd.masterKey ?? '',
      'PayDunya-PRIVATE-KEY': pd.privateKey ?? '',
      'PayDunya-PUBLIC-KEY': pd.publicKey ?? '',
      'PayDunya-TOKEN': pd.token ?? '',
    };
  }

  async createPayment(request: CreatePaymentRequest): Promise<CreatedPayment> {
    if (!this.isConfigured) {
      throw new Error('PayDunya adapter is not configured (missing credentials)');
    }

    const body = {
      mode: config.payment.paydunya.sandbox ? 'test' : 'live',
      invoice: {
        description: request.description,
        total_amount: request.amountXof,
      },
      store: {
        name: 'Natch',
        website_url: new URL(config.apiUrl).host,
      },
      items: [
        {
          name: request.description.slice(0, 100),
          quantity: 1,
          unit_price: request.amountXof,
          description: request.description,
        },
      ],
      customer: {
        email: request.customerEmail ?? 'client@natch.sn',
        phone: request.customerPhone ?? undefined,
        name: request.customerName ?? undefined,
      },
      custom: [
        ...Object.entries(request.metadata).map(([label, value]) => ({ label, value })),
        { label: 'idempotency_key', value: request.idempotencyKey },
      ],
      routes: {
        return_url: request.returnUrl ?? `${config.apiUrl}/payment/return`,
        cancel_url: request.cancelUrl ?? `${config.apiUrl}/payment/cancel`,
      },
    };

    const response = await fetch(`${this.baseUrl}/checkout-invoice/create`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    const data = (await response.json()) as PayDunyaResponse;

    if (!response.ok || data.response_code !== '00' || !data.invoice_url) {
      logger.error({ status: response.status, data }, 'PayDunya invoice creation failed');
      throw new Error(
        `PayDunya invoice creation failed: ${data.response_text ?? response.statusText}`,
      );
    }

    return {
      providerReference: String(data.invoice?.token ?? data.invoice_url.split('/').pop() ?? ''),
      checkoutUrl: data.invoice_url,
      raw: data,
    };
  }

  /**
   * Re-confirm payment state with PayDunya. This is the authoritative source
   * for terminal statuses — webhooks alone are never trusted.
   */
  async getPaymentStatus(providerReference: string): Promise<PaymentStatusResult> {
    if (!this.isConfigured) {
      throw new Error('PayDunya adapter is not configured (missing credentials)');
    }

    const response = await fetch(
      `${this.baseUrl}/checkout-invoice/confirm/${encodeURIComponent(providerReference)}`,
      { method: 'POST', headers: this.headers() },
    );

    const data = (await response.json()) as PayDunyaResponse;

    if (!response.ok || data.response_code !== '00') {
      return { status: 'unknown', raw: data };
    }

    const invoiceStatus = data.invoice?.status;
    const transactionId = data.invoice?.transactions?.[0]?.id;

    switch (invoiceStatus) {
      case 'completed':
        return {
          status: 'succeeded',
          providerTransactionId: transactionId,
          amountXof: data.invoice?.amount_paid,
          raw: data,
        };
      case 'pending':
        return { status: 'pending', raw: data };
      case 'cancelled':
        return { status: 'cancelled', raw: data };
      default:
        return { status: 'unknown', raw: data };
    }
  }

  async refund(_request: RefundRequest): Promise<RefundResult> {
    // UNVERIFIED: PayDunya refund API availability for our merchant account
    // is not confirmed. Refunds are processed manually in the merchant
    // dashboard and confirmed by an administrator (audited).
    return {
      supported: false,
      success: false,
      failureReason:
        'Remboursement automatique non vérifié chez PayDunya — processus manuel requis',
    };
  }

  async createPayout(_request: PayoutRequest): Promise<PayoutResult> {
    // UNVERIFIED: disbursement API access is not confirmed for this merchant.
    return {
      supported: false,
      success: false,
      failureReason:
        'Décaissement automatique non vérifié chez PayDunya — processus manuel requis',
    };
  }

  async getPayoutStatus(_providerReference: string): Promise<PayoutResult> {
    return {
      supported: false,
      success: false,
      failureReason: 'Statut de décaissement automatique non disponible',
    };
  }

  /**
   * Verify + parse a PayDunya IPN notification.
   *
   * PayDunya's IPN signature scheme could not be verified from the build
   * environment. Therefore this method performs best-effort parsing and the
   * caller MUST re-confirm the payment status via getPaymentStatus() before
   * acting — a forged or replayed IPN can then never change financial state.
   */
  async verifyWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<WebhookVerificationResult> {
    let payload: Record<string, unknown>;
    try {
      const contentType = String(headers['content-type'] ?? '');
      if (contentType.includes('application/x-www-form-urlencoded')) {
        payload = Object.fromEntries(new URLSearchParams(rawBody).entries());
      } else {
        payload = JSON.parse(rawBody) as Record<string, unknown>;
      }
    } catch {
      return { valid: false, reason: 'Unparseable webhook payload' };
    }

    // Best-effort signature check when PayDunya provides one.
    const signature = headers['paydunya-signature'] ?? headers['x-signature'];
    if (signature && config.payment.paydunya.privateKey) {
      const { createHmac } = await import('node:crypto');
      const expected = createHmac('sha256', config.payment.paydunya.privateKey)
        .update(rawBody)
        .digest('hex');
      if (String(signature) !== expected) {
        return { valid: false, reason: 'Signature mismatch' };
      }
    }

    const invoice = (payload.invoice ?? payload) as Record<string, string>;
    const reference = String(
      invoice.token ?? invoice.invoice_token ?? payload.invoice_token ?? '',
    );
    if (!reference) {
      return { valid: false, reason: 'Missing invoice reference' };
    }

    return {
      valid: true,
      event: {
        type: 'unknown', // resolved by re-confirmation in the service layer
        providerReference: reference,
        metadata: {},
        raw: payload,
      },
    };
  }
}