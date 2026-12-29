/**
 * MOCK payment adapter — for local development and automated tests ONLY.
 *
 * HARD GUARD: this adapter refuses to initialize when NODE_ENV=production.
 * It simulates the full payment lifecycle (create → pay/fail → refund →
 * payout) in memory so the entire booking/payment/ledger pipeline can be
 * exercised end-to-end without real merchant credentials.
 *
 * Nothing it does is a real payment. The mock checkout page it serves is
 * clearly labelled as a simulation.
 */

import { randomUUID } from 'node:crypto';
import { config } from '../../../config/index.js';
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

type MockStatus = 'pending' | 'succeeded' | 'failed' | 'cancelled';

interface MockPayment {
  reference: string;
  amountXof: number;
  status: MockStatus;
  transactionId?: string;
  paidAt?: string;
  createdAt: string;
}

const payments = new Map<string, MockPayment>();

export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  readonly capabilities: PaymentProviderCapabilities = {
    hostedCheckout: true,
    refunds: true,
    payouts: true,
    splitPayments: false,
    webhooks: false,
  };

  constructor() {
    if (config.isProduction) {
      throw new Error(
        'The mock payment adapter must never run in production. ' +
          'Configure real PayDunya credentials instead.',
      );
    }
  }

  get isConfigured(): boolean {
    return true;
  }

  async createPayment(request: CreatePaymentRequest): Promise<CreatedPayment> {
    const reference = `mock_${randomUUID()}`;
    payments.set(reference, {
      reference,
      amountXof: request.amountXof,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });

    return {
      providerReference: reference,
      checkoutUrl: `${config.apiUrl}/api/v1/payments/mock/checkout/${reference}`,
      raw: { simulated: true },
    };
  }

  async getPaymentStatus(providerReference: string): Promise<PaymentStatusResult> {
    const payment = payments.get(providerReference);
    if (!payment) {
      return { status: 'unknown' };
    }
    return {
      status: payment.status,
      providerTransactionId: payment.transactionId,
      amountXof: payment.amountXof,
      paidAt: payment.paidAt,
      raw: { simulated: true },
    };
  }

  /** Test/dev helper: simulate the customer paying at the mock checkout. */
  simulateSuccess(providerReference: string): boolean {
    const payment = payments.get(providerReference);
    if (!payment || payment.status !== 'pending') return false;
    payment.status = 'succeeded';
    payment.transactionId = `mock_tx_${randomUUID()}`;
    payment.paidAt = new Date().toISOString();
    return true;
  }

  /** Test/dev helper: simulate a failed payment. */
  simulateFailure(providerReference: string): boolean {
    const payment = payments.get(providerReference);
    if (!payment || payment.status !== 'pending') return false;
    payment.status = 'failed';
    return true;
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return {
      supported: true,
      success: true,
      providerReference: `mock_refund_${randomUUID()}`,
      raw: { simulated: true, amount: request.amountXof },
    };
  }

  async createPayout(request: PayoutRequest): Promise<PayoutResult> {
    return {
      supported: true,
      success: true,
      providerReference: `mock_payout_${randomUUID()}`,
      status: 'paid',
      raw: { simulated: true, amount: request.amountXof },
    };
  }

  async getPayoutStatus(providerReference: string): Promise<PayoutResult> {
    if (!providerReference.startsWith('mock_payout_')) {
      return { supported: true, success: false, failureReason: 'Unknown mock payout' };
    }
    return { supported: true, success: true, status: 'paid', raw: { simulated: true } };
  }

  async verifyWebhook(
    _rawBody: string,
    _headers: Record<string, string | string[] | undefined>,
  ): Promise<WebhookVerificationResult> {
    return { valid: false, reason: 'Mock adapter does not process webhooks' };
  }
}