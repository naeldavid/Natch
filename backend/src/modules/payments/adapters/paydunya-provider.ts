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
    amount_paid?: number | string;
    transactions?: Array<{ id?: string; status?: string }>;
  };
  [key: string]: unknown;
}

export interface PayDunyaCredentials {
  masterKey?: string;
  privateKey?: string;
  publicKey?: string;
  token?: string;
}

export interface PayDunyaProviderOptions {
  credentials?: PayDunyaCredentials;
  sandbox?: boolean;
  timeoutMs?: number;
  retryBaseDelayMs?: number;
  maxReadAttempts?: number;
  fetchImpl?: typeof fetch;
}

interface HttpResult {
  ok: boolean;
  status: number;
  data: PayDunyaResponse | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

function parseAmount(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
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

  private readonly credentials: PayDunyaCredentials;
  private readonly sandbox: boolean;
  private readonly timeoutMs: number;
  private readonly retryBaseDelayMs: number;
  private readonly maxReadAttempts: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: PayDunyaProviderOptions = {}) {
    const pd = config.payment.paydunya;
    this.credentials = options.credentials ?? {
      masterKey: pd.masterKey,
      privateKey: pd.privateKey,
      publicKey: pd.publicKey,
      token: pd.token,
    };
    this.sandbox = options.sandbox ?? pd.sandbox;
    this.timeoutMs = options.timeoutMs ?? pd.requestTimeoutMs;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 250;
    this.maxReadAttempts = Math.max(1, options.maxReadAttempts ?? 3);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  private get baseUrl(): string {
    return this.sandbox ? SANDBOX_BASE : PRODUCTION_BASE;
  }

  get isConfigured(): boolean {
    const c = this.credentials;
    return Boolean(c.masterKey && c.privateKey && c.publicKey && c.token);
  }

  private headers(): Record<string, string> {
    const pd = this.credentials;
    return {
      'Content-Type': 'application/json',
      'PayDunya-MASTER-KEY': pd.masterKey ?? '',
      'PayDunya-PRIVATE-KEY': pd.privateKey ?? '',
      'PayDunya-PUBLIC-KEY': pd.publicKey ?? '',
      'PayDunya-TOKEN': pd.token ?? '',
    };
  }

  private async post(
    path: string,
    body: unknown | undefined,
    options: { retryable: boolean },
  ): Promise<HttpResult> {
    const attempts = options.retryable ? this.maxReadAttempts : 1;
    let lastFailure: unknown;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
      timeout.unref?.();
      try {
        const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method: 'POST',
          headers: this.headers(),
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal,
        });
        const text = await response.text();
        let data: PayDunyaResponse | null = null;
        if (text) {
          try {
            const parsed = JSON.parse(text) as unknown;
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              data = parsed as PayDunyaResponse;
            }
          } catch {
            data = null;
          }
        }
        const retryableStatus = response.status === 429 || response.status >= 500;
        if (retryableStatus && attempt < attempts) {
          await sleep(this.retryBaseDelayMs * 2 ** (attempt - 1));
          continue;
        }
        return { ok: response.ok, status: response.status, data };
      } catch (error) {
        lastFailure = error;
        if (attempt < attempts) {
          await sleep(this.retryBaseDelayMs * 2 ** (attempt - 1));
          continue;
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    logger.warn(
      {
        operation: path,
        errorName: lastFailure instanceof Error ? lastFailure.name : 'NetworkError',
      },
      'PayDunya request failed',
    );
    throw new Error('PayDunya request failed');
  }

  async createPayment(request: CreatePaymentRequest): Promise<CreatedPayment> {
    if (!this.isConfigured) {
      throw new Error('PayDunya adapter is not configured (missing credentials)');
    }

    const body = {
      mode: this.sandbox ? 'test' : 'live',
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

    // Invoice creation is not retried automatically: a lost response could
    // otherwise create duplicate hosted invoices (the backend idempotency
    // guard remains the source of truth).
    const result = await this.post('/checkout-invoice/create', body, {
      retryable: false,
    });
    const data = result.data;

    if (
      !result.ok ||
      !data ||
      data.response_code !== '00' ||
      typeof data.invoice_url !== 'string'
    ) {
      logger.error(
        {
          status: result.status,
          responseCode: typeof data?.response_code === 'string' ? data.response_code : undefined,
        },
        'PayDunya invoice creation failed',
      );
      throw new Error(`PayDunya invoice creation failed (HTTP ${result.status})`);
    }

    let invoiceUrl: URL;
    try {
      invoiceUrl = new URL(data.invoice_url);
      if (!['https:', 'http:'].includes(invoiceUrl.protocol)) throw new Error('protocol');
    } catch {
      logger.error({ status: result.status }, 'PayDunya returned an invalid checkout URL');
      throw new Error('PayDunya invoice creation failed: invalid checkout URL');
    }

    return {
      providerReference: String(data.invoice?.token ?? invoiceUrl.pathname.split('/').pop() ?? ''),
      checkoutUrl: invoiceUrl.toString(),
      raw: data,
    };
  }

  /**
   * Re-confirm payment state with PayDunya. This is the authoritative source
   * for terminal statuses — webhooks alone are never trusted.
   * The confirm endpoint is a read-only status check and is retried on
   * transient network/5xx failures.
   */
  async getPaymentStatus(providerReference: string): Promise<PaymentStatusResult> {
    if (!this.isConfigured) {
      throw new Error('PayDunya adapter is not configured (missing credentials)');
    }

    const result = await this.post(
      `/checkout-invoice/confirm/${encodeURIComponent(providerReference)}`,
      undefined,
      { retryable: true },
    );
    const data = result.data;

    if (!result.ok || !data || data.response_code !== '00') {
      logger.warn(
        {
          status: result.status,
          responseCode: typeof data?.response_code === 'string' ? data.response_code : undefined,
        },
        'PayDunya payment confirmation returned non-success',
      );
      return { status: 'unknown', raw: data ?? undefined };
    }

    const invoiceStatus = data.invoice?.status;
    const transactionId = data.invoice?.transactions?.[0]?.id;

    switch (invoiceStatus) {
      case 'completed':
        return {
          status: 'succeeded',
          providerTransactionId: transactionId,
          amountXof: parseAmount(data.invoice?.amount_paid),
          raw: data,
        };
      case 'pending':
        return { status: 'pending', raw: data };
      case 'cancelled':
        return { status: 'cancelled', raw: data };
      case 'failed':
        return { status: 'failed', raw: data };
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
   * Parse an inbound PayDunya IPN payload.
   *
   * The PayDunya IPN signature scheme could not be verified from the build
   * environment, so no locally invented HMAC scheme is applied and the
   * payload is never treated as proof of payment. The caller MUST re-confirm
   * the invoice status via getPaymentStatus() before acting — a forged,
   * replayed or tampered notification can therefore never change financial
   * state.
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
        const parsed = JSON.parse(rawBody) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { valid: false, reason: 'Webhook payload must be an object' };
        }
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      return { valid: false, reason: 'Unparseable webhook payload' };
    }

    const invoice = (
      payload.invoice && typeof payload.invoice === 'object'
        ? (payload.invoice as Record<string, unknown>)
        : payload
    );
    const rawReference =
      invoice.token ?? invoice.invoice_token ?? payload.invoice_token ?? '';
    const reference = typeof rawReference === 'string' ? rawReference.trim() : '';
    if (!reference || reference.length > 200) {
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
