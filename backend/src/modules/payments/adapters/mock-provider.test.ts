import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MockPaymentProvider } from './mock-provider.js';

describe('MockPaymentProvider — simulated lifecycle', () => {
  let provider: MockPaymentProvider;

  beforeEach(() => {
    provider = new MockPaymentProvider();
  });

  it('reports honest capabilities (no split payments)', () => {
    expect(provider.capabilities.splitPayments).toBe(false);
    expect(provider.capabilities.refunds).toBe(true);
    expect(provider.capabilities.payouts).toBe(true);
    expect(provider.isConfigured).toBe(true);
  });

  it('creates a payment with a hosted checkout URL', async () => {
    const created = await provider.createPayment({
      amountXof: 25_000,
      currency: 'XOF',
      description: 'Test',
      metadata: {},
      idempotencyKey: 'k1',
    });

    expect(created.providerReference).toMatch(/^mock_/);
    expect(created.checkoutUrl).toContain('/api/v1/payments/mock/checkout/');
  });

  it('a pending payment is not yet succeeded', async () => {
    const created = await provider.createPayment({
      amountXof: 10_000,
      currency: 'XOF',
      description: 'Test',
      metadata: {},
      idempotencyKey: 'k2',
    });

    const status = await provider.getPaymentStatus(created.providerReference);
    expect(status.status).toBe('pending');
  });

  it('simulated success transitions to succeeded with a transaction id', async () => {
    const created = await provider.createPayment({
      amountXof: 10_000,
      currency: 'XOF',
      description: 'Test',
      metadata: {},
      idempotencyKey: 'k3',
    });

    expect(provider.simulateSuccess(created.providerReference)).toBe(true);

    const status = await provider.getPaymentStatus(created.providerReference);
    expect(status.status).toBe('succeeded');
    expect(status.providerTransactionId).toMatch(/^mock_tx_/);
    expect(status.paidAt).toBeTruthy();
  });

  it('simulated failure transitions to failed', async () => {
    const created = await provider.createPayment({
      amountXof: 10_000,
      currency: 'XOF',
      description: 'Test',
      metadata: {},
      idempotencyKey: 'k4',
    });

    expect(provider.simulateFailure(created.providerReference)).toBe(true);
    const status = await provider.getPaymentStatus(created.providerReference);
    expect(status.status).toBe('failed');
  });

  it('cannot re-simulate a terminal payment', async () => {
    const created = await provider.createPayment({
      amountXof: 10_000,
      currency: 'XOF',
      description: 'Test',
      metadata: {},
      idempotencyKey: 'k5',
    });

    provider.simulateSuccess(created.providerReference);
    // Second simulation must be rejected (no double-settle)
    expect(provider.simulateSuccess(created.providerReference)).toBe(false);
    expect(provider.simulateFailure(created.providerReference)).toBe(false);
  });

  it('refunds are automated and acknowledged', async () => {
    const result = await provider.refund({
      providerReference: 'mock_x',
      amountXof: 5_000,
      idempotencyKey: 'r1',
    });
    expect(result.supported).toBe(true);
    expect(result.success).toBe(true);
    expect(result.providerReference).toMatch(/^mock_refund_/);
  });

  it('payouts settle immediately in the simulation', async () => {
    const result = await provider.createPayout({
      providerAccountId: 'acct_1',
      amountXof: 50_000,
      currency: 'XOF',
      idempotencyKey: 'p1',
    });
    expect(result.supported).toBe(true);
    expect(result.status).toBe('paid');
  });

  it('unknown references report unknown status', async () => {
    const status = await provider.getPaymentStatus('mock_does_not_exist');
    expect(status.status).toBe('unknown');
  });

  it('does not process webhooks', async () => {
    const result = await provider.verifyWebhook('{}', {});
    expect(result.valid).toBe(false);
  });
});

describe('MockPaymentProvider — production guard', () => {
  it('constructs fine outside production', () => {
    expect(() => new MockPaymentProvider()).not.toThrow();
  });

  it('throws when constructed under a production config', async () => {
    vi.resetModules();
    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      // Fresh module graph: config re-evaluates NODE_ENV=production.
      const { MockPaymentProvider: FreshMock } = await import('./mock-provider.js');
      expect(() => new FreshMock()).toThrow(/production/i);
    } finally {
      process.env.NODE_ENV = original;
      vi.resetModules();
    }
  });
});