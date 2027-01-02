import { afterEach, describe, expect, it, vi } from 'vitest';
import { PayDunyaProvider } from './paydunya-provider.js';
import { registerPaymentProvider } from '../../../shared/payment-provider.js';
import { MockSupabase, asAdminClient } from '../../../test-utils/mock-supabase.js';
import { handleProviderWebhook } from '../service.js';

const credentials = {
  masterKey: 'test-master-key-value',
  privateKey: 'test-private-key-value',
  publicKey: 'test-public-key-value',
  token: 'test-token-value',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createProvider(
  responses: Array<Response | Error | ((url: string, init?: RequestInit) => Response | Promise<Response>)>,
  overrides: { timeoutMs?: number; maxReadAttempts?: number; retryBaseDelayMs?: number } = {},
) {
  let call = 0;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const next = responses[Math.min(call, responses.length - 1)];
    call += 1;
    if (next instanceof Error) throw next;
    if (typeof next === 'function') return next(url, init);
    return next!;
  }) as unknown as typeof fetch;
  const provider = new PayDunyaProvider({
    credentials,
    sandbox: true,
    fetchImpl,
    timeoutMs: overrides.timeoutMs ?? 500,
    maxReadAttempts: overrides.maxReadAttempts ?? 3,
    retryBaseDelayMs: overrides.retryBaseDelayMs ?? 1,
  });
  return { provider, calls, fetchImpl };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('PayDunyaProvider configuration and capabilities', () => {
  it('reports conservative capabilities and refuses payments without credentials', async () => {
    const provider = new PayDunyaProvider({ credentials: {} });
    expect(provider.isConfigured).toBe(false);
    expect(provider.capabilities).toEqual({
      hostedCheckout: true,
      refunds: false,
      payouts: false,
      splitPayments: false,
      webhooks: true,
    });
    await expect(
      provider.createPayment({
        amountXof: 1000,
        currency: 'XOF',
        description: 'x',
        metadata: {},
        idempotencyKey: 'k',
      }),
    ).rejects.toThrow(/not configured/i);
    await expect(provider.getPaymentStatus('ref')).rejects.toThrow(/not configured/i);
  });

  it('reports manual-only refund/payout operations honestly', async () => {
    const { provider } = createProvider([]);
    const refund = await provider.refund({
      providerReference: 'ref',
      amountXof: 100,
      idempotencyKey: 'r',
    });
    expect(refund.supported).toBe(false);
    expect(refund.success).toBe(false);
    const payout = await provider.createPayout({
      providerAccountId: 'a',
      amountXof: 100,
      currency: 'XOF',
      idempotencyKey: 'p',
    });
    expect(payout.supported).toBe(false);
    expect(payout.success).toBe(false);
  });
});

describe('PayDunyaProvider createPayment', () => {
  it('creates a sandbox hosted invoice with idempotency metadata', async () => {
    const { provider, calls } = createProvider([
      jsonResponse({
        response_code: '00',
        invoice_url: 'https://paydunya.test/checkout/invoice/abc',
        invoice: { token: 'inv_abc' },
      }),
    ]);

    const created = await provider.createPayment({
      amountXof: 15_000,
      currency: 'XOF',
      description: 'Réservation Natch',
      customerEmail: 'client@example.test',
      customerPhone: '+221771234567',
      customerName: 'Awa',
      metadata: { booking_id: 'booking-1' },
      idempotencyKey: 'idem-123',
    });

    expect(created.providerReference).toBe('inv_abc');
    expect(created.checkoutUrl).toBe('https://paydunya.test/checkout/invoice/abc');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://app.sandbox.paydunya.com/api/v1/checkout-invoice/create');
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers['PayDunya-MASTER-KEY']).toBe(credentials.masterKey);
    expect(headers['PayDunya-PRIVATE-KEY']).toBe(credentials.privateKey);
    expect(headers['PayDunya-PUBLIC-KEY']).toBe(credentials.publicKey);
    expect(headers['PayDunya-TOKEN']).toBe(credentials.token);
    expect(calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(String(calls[0]!.init?.body));
    expect(body.mode).toBe('test');
    expect(body.invoice.total_amount).toBe(15_000);
    expect(body.custom).toContainEqual({ label: 'idempotency_key', value: 'idem-123' });
  });

  it('uses the production base URL only when sandbox is disabled', async () => {
    const calls: string[] = [];
    const provider = new PayDunyaProvider({
      credentials,
      sandbox: false,
      fetchImpl: (async (input: string | URL | Request) => {
        calls.push(String(input));
        return jsonResponse({
          response_code: '00',
          invoice_url: 'https://paydunya.test/checkout/1',
          invoice: { token: 'tok' },
        });
      }) as typeof fetch,
    });
    await provider.createPayment({
      amountXof: 1000,
      currency: 'XOF',
      description: 'x',
      metadata: {},
      idempotencyKey: 'k',
    });
    expect(calls[0]).toContain('https://app.paydunya.com/api/v1/checkout-invoice/create');
  });

  it('rejects non-success, missing or invalid checkout URLs', async () => {
    for (const response of [
      jsonResponse({ response_code: '01', response_text: 'bad' }, 200),
      jsonResponse({ response_code: '00' }, 200),
      jsonResponse({ response_code: '00', invoice_url: 'javascript:alert(1)' }, 200),
      jsonResponse({}, 500),
    ]) {
      const { provider } = createProvider([response]);
      await expect(
        provider.createPayment({
          amountXof: 1000,
          currency: 'XOF',
          description: 'x',
          metadata: {},
          idempotencyKey: 'k',
        }),
      ).rejects.toThrow(/invoice creation failed/i);
    }
  });

  it('does not automatically retry invoice creation (avoids duplicate invoices)', async () => {
    const { provider, fetchImpl } = createProvider([
      jsonResponse({ response_code: '00', invoice_url: 'https://paydunya.test/1' }, 500),
    ]);
    await expect(
      provider.createPayment({
        amountXof: 1000,
        currency: 'XOF',
        description: 'x',
        metadata: {},
        idempotencyKey: 'k',
      }),
    ).rejects.toThrow(/invoice creation failed/i);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('surfaces a sanitized error on network failure without leaking credentials', async () => {
    const { provider } = createProvider([new Error('socket failure with credentials')]);
    await expect(
      provider.createPayment({
        amountXof: 1000,
        currency: 'XOF',
        description: 'x',
        metadata: {},
        idempotencyKey: 'k',
      }),
    ).rejects.toThrow(/PayDunya request failed/);
  });
});

describe('PayDunyaProvider status re-confirmation', () => {
  it('maps completed invoices with paid amount and transaction id', async () => {
    const { provider, calls } = createProvider([
      jsonResponse({
        response_code: '00',
        invoice: {
          status: 'completed',
          amount_paid: '15000',
          transactions: [{ id: 'tx-1', status: 'completed' }],
        },
      }),
    ]);

    const status = await provider.getPaymentStatus('inv/with space');
    expect(status.status).toBe('succeeded');
    expect(status.amountXof).toBe(15_000);
    expect(status.providerTransactionId).toBe('tx-1');
    expect(calls[0]!.url).toContain('/checkout-invoice/confirm/inv%2Fwith%20space');
  });

  it.each([
    ['pending', 'pending'],
    ['cancelled', 'cancelled'],
    ['failed', 'failed'],
    ['unexpected', 'unknown'],
  ])('maps invoice status %s to %s', async (invoiceStatus, expected) => {
    const { provider } = createProvider([
      jsonResponse({ response_code: '00', invoice: { status: invoiceStatus } }),
    ]);
    const status = await provider.getPaymentStatus('inv');
    expect(status.status).toBe(expected);
  });

  it('returns unknown on non-success or invalid JSON responses', async () => {
    const nonSuccess = createProvider([jsonResponse({ response_code: '04' }, 200)]);
    expect((await nonSuccess.provider.getPaymentStatus('inv')).status).toBe('unknown');

    const invalidJson = createProvider([
      new Response('<html>gateway error</html>', { status: 200 }),
    ]);
    expect((await invalidJson.provider.getPaymentStatus('inv')).status).toBe('unknown');
  });

  it('retries transient network and 5xx failures on read-only status checks', async () => {
    const { provider, fetchImpl } = createProvider([
      new Error('transient'),
      jsonResponse({ error: 'unavailable' }, 503),
      jsonResponse({ response_code: '00', invoice: { status: 'pending' } }),
    ]);
    const status = await provider.getPaymentStatus('inv');
    expect(status.status).toBe('pending');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('throws after exhausting status check retries', async () => {
    const { provider, fetchImpl } = createProvider([
      new Error('down'),
      new Error('down'),
      new Error('down'),
    ]);
    await expect(provider.getPaymentStatus('inv')).rejects.toThrow(/PayDunya request failed/);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('aborts requests that exceed the configured timeout', async () => {
    const signals: AbortSignal[] = [];
    const { provider, fetchImpl } = createProvider(
      [
        (_url, init) => {
          if (init?.signal) signals.push(init.signal);
          return new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          });
        },
      ],
      { timeoutMs: 10, maxReadAttempts: 2 },
    );
    vi.useFakeTimers();
    const promise = provider.getPaymentStatus('inv');
    const assertion = expect(promise).rejects.toThrow(/PayDunya request failed/);
    await vi.advanceTimersByTimeAsync(1_000);
    await assertion;
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });
});

describe('PayDunyaProvider webhook parsing', () => {
  it('parses JSON and form-encoded payloads as re-confirmation hints only', async () => {
    const provider = new PayDunyaProvider({ credentials });
    const json = await provider.verifyWebhook(
      JSON.stringify({ invoice: { token: 'inv-json', status: 'completed' } }),
      { 'content-type': 'application/json' },
    );
    expect(json.valid).toBe(true);
    expect(json.event?.providerReference).toBe('inv-json');
    expect(json.event?.type).toBe('unknown');

    const form = await provider.verifyWebhook(
      'invoice_token=inv-form&status=completed',
      { 'content-type': 'application/x-www-form-urlencoded' },
    );
    expect(form.valid).toBe(true);
    expect(form.event?.providerReference).toBe('inv-form');

    const flat = await provider.verifyWebhook(JSON.stringify({ invoice_token: 'inv-flat' }), {});
    expect(flat.event?.providerReference).toBe('inv-flat');
  });

  it('rejects malformed or empty payloads', async () => {
    const provider = new PayDunyaProvider({ credentials });
    for (const body of ['not json', '[]', '{}', JSON.stringify({ invoice: { token: '' } })]) {
      const result = await provider.verifyWebhook(body, {});
      expect(result.valid).toBe(false);
    }
  });
});

describe('payment webhook re-confirmation', () => {
  const PAYMENT_ID = 'eeeeeeee-0000-4000-8000-000000000001';
  const BOOKING_ID = 'dddddddd-0000-4000-8000-000000000001';
  const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';
  const PROVIDER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

  function seed(mock: MockSupabase) {
    mock.seed('platform_config', [
      { config_key: 'payment_provider', config_value: { value: 'paydunya' } },
    ]);
    mock.seed('payments', [
      {
        id: PAYMENT_ID,
        booking_id: BOOKING_ID,
        customer_id: CUSTOMER_ID,
        provider_id: PROVIDER_ID,
        status: 'pending',
        amount_xof: 15_000,
        commission_bps_snapshot: 1_000,
        commission_amount_xof: 1_500,
        provider_amount_xof: 13_500,
        refunded_amount_xof: 0,
        payment_provider: 'paydunya',
        provider_reference: 'inv_webhook_1',
      },
    ]);
    mock.seed('bookings', [
      {
        id: BOOKING_ID,
        booking_number: 'NCH-2026-2000',
        status: 'accepted',
        customer_id: CUSTOMER_ID,
        provider_id: PROVIDER_ID,
        scheduled_start_at: new Date(Date.now() + 86_400_000).toISOString(),
        total_amount_xof: 15_000,
      },
    ]);
    mock.seed('provider_profiles', [
      { id: PROVIDER_ID, user_id: '33333333-3333-4333-8333-333333333333', business_name: 'P' },
    ]);
  }

  function stubProvider(
    statusResult:
      | { status: 'succeeded'; providerTransactionId: string; amountXof: number }
      | { status: 'pending' }
      | { status: 'failed' }
      | Error,
  ) {
    const getPaymentStatus = vi.fn(async () => {
      if (statusResult instanceof Error) throw statusResult;
      return statusResult;
    });
    registerPaymentProvider({
      name: 'paydunya',
      capabilities: {
        hostedCheckout: true,
        refunds: false,
        payouts: false,
        splitPayments: false,
        webhooks: true,
      },
      isConfigured: true,
      createPayment: vi.fn(),
      getPaymentStatus,
      refund: vi.fn(),
      createPayout: vi.fn(),
      getPayoutStatus: vi.fn(),
      verifyWebhook: vi.fn(async () => ({
        valid: true,
        event: {
          type: 'unknown' as const,
          providerReference: 'inv_webhook_1',
          metadata: {},
          raw: { status: 'failed' },
        },
      })),
    });
    return { getPaymentStatus };
  }

  it('re-confirms with the provider API and ignores the untrusted webhook status', async () => {
    const mock = new MockSupabase();
    seed(mock);
    const stub = stubProvider({
      status: 'succeeded',
      providerTransactionId: 'tx-confirmed',
      amountXof: 15_000,
    });

    const result = await handleProviderWebhook(asAdminClient(mock), '{}', {});
    expect(result).toEqual({ received: true, processed: 1 });
    expect(stub.getPaymentStatus).toHaveBeenCalledWith('inv_webhook_1');
    expect(mock.getRows('payments')[0]!.status).toBe('succeeded');
    expect(mock.getRows('bookings')[0]!.status).toBe('confirmed');
  });

  it('leaves state unchanged when re-confirmation is still pending', async () => {
    const mock = new MockSupabase();
    seed(mock);
    stubProvider({ status: 'pending' });

    const result = await handleProviderWebhook(asAdminClient(mock), '{}', {});
    expect(result).toEqual({ received: true, processed: 0, reason: 'status_not_terminal' });
    expect(mock.getRows('payments')[0]!.status).toBe('pending');
    expect(mock.getRows('bookings')[0]!.status).toBe('accepted');
  });

  it('applies confirmed failures only after provider confirmation', async () => {
    const mock = new MockSupabase();
    seed(mock);
    stubProvider({ status: 'failed' });

    const result = await handleProviderWebhook(asAdminClient(mock), '{}', {});
    expect(result).toEqual({ received: true, processed: 1 });
    expect(mock.getRows('payments')[0]!.status).toBe('failed');
  });

  it('throws and does not change state when provider confirmation fails', async () => {
    const mock = new MockSupabase();
    seed(mock);
    stubProvider(new Error('provider unavailable'));

    await expect(handleProviderWebhook(asAdminClient(mock), '{}', {})).rejects.toThrow(
      /provider unavailable/,
    );
    expect(mock.getRows('payments')[0]!.status).toBe('pending');
  });
});
