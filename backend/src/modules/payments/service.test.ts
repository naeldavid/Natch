import { describe, it, expect, beforeEach } from 'vitest';
import {
  applyPaymentSucceeded,
  applyPaymentFailed,
  requestRefund,
} from './service.js';
import { MockSupabase, asAdminClient } from '../../test-utils/mock-supabase.js';
import { registerPaymentProvider } from '../../shared/payment-provider.js';
import { MockPaymentProvider } from './adapters/mock-provider.js';
import { PayDunyaProvider } from './adapters/paydunya-provider.js';

const PAYMENT_ID = 'eeeeeeee-0000-0000-0000-000000000001';
const BOOKING_ID = 'dddddddd-0000-0000-0000-000000000001';
const CUSTOMER_ID = '11111111-1111-1111-1111-111111111111';
const PROVIDER_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const PROVIDER_USER_ID = '33333333-3333-3333-3333-333333333333';

function seedPayment(mock: MockSupabase, overrides: Record<string, unknown> = {}) {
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
      provider_reference: 'inv_test_123',
      ...overrides,
    },
  ]);
  mock.seed('bookings', [
    {
      id: BOOKING_ID,
      booking_number: 'NCH-2026-1000',
      status: 'accepted',
      customer_id: CUSTOMER_ID,
      provider_id: PROVIDER_ID,
      scheduled_start_at: new Date(Date.now() + 86_400_000).toISOString(),
      total_amount_xof: 15_000,
    },
  ]);
  mock.seed('provider_profiles', [
    { id: PROVIDER_ID, user_id: PROVIDER_USER_ID, business_name: 'Test Provider' },
  ]);
}

describe('applyPaymentSucceeded — financial state machine', () => {
  let mock: MockSupabase;

  beforeEach(() => {
    mock = new MockSupabase();
    seedPayment(mock);
  });

  it('marks the payment succeeded and confirms the booking', async () => {
    const payment = mock.getRows('payments')[0];
    const applied = await applyPaymentSucceeded(asAdminClient(mock), payment as never, {
      providerTransactionId: 'tx_123',
      source: 'test',
    });

    expect(applied).toBe(true);
    expect(mock.getRows('payments')[0].status).toBe('succeeded');
    expect(mock.getRows('payments')[0].provider_transaction_id).toBe('tx_123');
    expect(mock.getRows('bookings')[0].status).toBe('confirmed');
    expect(mock.getRows('bookings')[0].confirmed_at).toBeTruthy();
  });

  it('writes a balanced triple-entry ledger capture', async () => {
    const payment = mock.getRows('payments')[0];
    await applyPaymentSucceeded(asAdminClient(mock), payment as never, { source: 'test' });

    const ledger = mock.getRows('financial_ledger');
    expect(ledger).toHaveLength(3);

    const byType = Object.fromEntries(ledger.map((e) => [e.entry_type, e]));
    expect(byType.payment_captured.amount_xof).toBe(-15_000);
    expect(byType.commission_allocated.amount_xof).toBe(1_500);
    expect(byType.provider_payable.amount_xof).toBe(13_500);

    // Balanced: the three entries sum to zero
    const sum = ledger.reduce((acc, e) => acc + (e.amount_xof as number), 0);
    expect(sum).toBe(0);
  });

  it('is idempotent — a replay does not double-apply', async () => {
    const payment = mock.getRows('payments')[0];
    const first = await applyPaymentSucceeded(asAdminClient(mock), payment as never, { source: 'test' });
    const ledgerAfterFirst = mock.getRows('financial_ledger').length;

    // Second call with the same (now succeeded) payment row
    const second = await applyPaymentSucceeded(asAdminClient(mock), payment as never, { source: 'test' });

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(mock.getRows('financial_ledger')).toHaveLength(ledgerAfterFirst);
  });

  it('records status history for the booking', async () => {
    const payment = mock.getRows('payments')[0];
    await applyPaymentSucceeded(asAdminClient(mock), payment as never, { source: 'test' });

    const history = mock.getRows('booking_status_history');
    expect(history).toHaveLength(1);
    expect(history[0].to_status).toBe('confirmed');
    expect(history[0].changed_by_role).toBe('system');
  });

  it('notifies the customer', async () => {
    const payment = mock.getRows('payments')[0];
    await applyPaymentSucceeded(asAdminClient(mock), payment as never, { source: 'test' });

    const notifications = mock.getRows('notifications');
    const customerNotif = notifications.find((n) => n.user_id === CUSTOMER_ID);
    expect(customerNotif).toBeTruthy();
    expect(customerNotif!.type).toBe('payment_succeeded');
  });

  it('refuses to capture a payment when the booking is no longer accepted', async () => {
    mock.seed('bookings', [
      { id: BOOKING_ID, status: 'pending', customer_id: CUSTOMER_ID, provider_id: PROVIDER_ID },
    ]);
    const payment = mock.getRows('payments')[0];
    await expect(
      applyPaymentSucceeded(asAdminClient(mock), payment as never, { source: 'test' }),
    ).rejects.toThrow();

    // Payment must not be captured and booking stays pending.
    expect(mock.getRows('payments')[0].status).toBe('pending');
    expect(mock.getRows('bookings')[0].status).toBe('pending');
    expect(mock.getRows('financial_ledger')).toHaveLength(0);
  });
});

describe('applyPaymentFailed', () => {
  it('marks the payment failed and notifies the customer', async () => {
    const mock = new MockSupabase();
    seedPayment(mock);

    const payment = mock.getRows('payments')[0];
    const applied = await applyPaymentFailed(asAdminClient(mock), payment as never, {
      reason: 'insufficient_funds',
      source: 'test',
    });

    expect(applied).toBe(true);
    expect(mock.getRows('payments')[0].status).toBe('failed');
    expect(mock.getRows('payments')[0].failure_reason).toBe('insufficient_funds');

    const notifications = mock.getRows('notifications');
    expect(notifications.some((n) => n.type === 'payment_failed')).toBe(true);
  });

  it('does not touch the booking (customer may retry)', async () => {
    const mock = new MockSupabase();
    seedPayment(mock);

    const payment = mock.getRows('payments')[0];
    await applyPaymentFailed(asAdminClient(mock), payment as never, { reason: 'x', source: 'test' });

    expect(mock.getRows('bookings')[0].status).toBe('accepted');
  });

  it('is idempotent for already-terminal payments', async () => {
    const mock = new MockSupabase();
    seedPayment(mock, { status: 'succeeded' });

    const payment = mock.getRows('payments')[0];
    const applied = await applyPaymentFailed(asAdminClient(mock), payment as never, { reason: 'x', source: 'test' });
    expect(applied).toBe(false);
    expect(mock.getRows('payments')[0].status).toBe('succeeded');
  });
});

describe('requestRefund', () => {
  beforeEach(() => {
    registerPaymentProvider(new MockPaymentProvider());
    registerPaymentProvider(new PayDunyaProvider());
  });

  it('refuses to refund a non-succeeded payment', async () => {
    const mock = new MockSupabase();
    seedPayment(mock, { status: 'pending' });

    await expect(
      requestRefund(asAdminClient(mock), {
        userId: CUSTOMER_ID,
        isAdmin: false,
        paymentId: PAYMENT_ID,
        reason: 'customer_request',
      }),
    ).rejects.toThrow();
  });

  it('refuses a refund from a non-participant', async () => {
    const mock = new MockSupabase();
    seedPayment(mock, { status: 'succeeded' });

    await expect(
      requestRefund(asAdminClient(mock), {
        userId: '99999999-9999-9999-9999-999999999999',
        isAdmin: false,
        paymentId: PAYMENT_ID,
        reason: 'customer_request',
      }),
    ).rejects.toThrow(/autorisé/i);
  });

  it('rejects a refund amount exceeding the remaining balance', async () => {
    const mock = new MockSupabase();
    seedPayment(mock, { status: 'succeeded' });

    await expect(
      requestRefund(asAdminClient(mock), {
        userId: CUSTOMER_ID,
        isAdmin: false,
        paymentId: PAYMENT_ID,
        amountXof: 999_999,
        reason: 'customer_request',
      }),
    ).rejects.toThrow();
  });

  it('processes an automated refund via the mock provider and writes a balanced ledger', async () => {
    const mock = new MockSupabase();
    seedPayment(mock, { status: 'succeeded', payment_provider: 'mock', provider_reference: 'mock_abc' });
    mock.seed('platform_config', [
      { config_key: 'payment_provider', config_value: { value: 'mock' } },
    ]);

    const result = await requestRefund(asAdminClient(mock), {
      userId: CUSTOMER_ID,
      isAdmin: false,
      paymentId: PAYMENT_ID,
      reason: 'customer_request',
    });

    expect(result.status).toBe('succeeded');
    expect(result.manualProcessingRequired).toBe(false);

    // Payment fully refunded
    const payment = mock.getRows('payments')[0];
    expect(payment.status).toBe('refunded');
    expect(payment.refunded_amount_xof).toBe(15_000);

    // Balanced refund ledger: customer +15000, platform -1500, provider -13500
    const ledger = mock.getRows('financial_ledger').filter((e) =>
      ['refund_issued', 'commission_reversal', 'provider_receivable_reversal'].includes(e.entry_type as string),
    );
    const sum = ledger.reduce((acc, e) => acc + (e.amount_xof as number), 0);
    expect(sum).toBe(0);

    // Booking becomes refunded
    expect(mock.getRows('bookings')[0].status).toBe('refunded');
  });

  it('marks the refund pending when the provider cannot automate (manual path)', async () => {
    const mock = new MockSupabase();
    // paydunya has refunds: false → manual path
    seedPayment(mock, { status: 'succeeded', payment_provider: 'paydunya', provider_reference: 'inv_x' });
    mock.seed('platform_config', [
      { config_key: 'payment_provider', config_value: { value: 'paydunya' } },
    ]);

    const result = await requestRefund(asAdminClient(mock), {
      userId: CUSTOMER_ID,
      isAdmin: false,
      paymentId: PAYMENT_ID,
      reason: 'customer_request',
    });

    expect(result.status).toBe('pending');
    expect(result.manualProcessingRequired).toBe(true);
    // Payment NOT yet refunded (awaits manual confirmation)
    expect(mock.getRows('payments')[0].status).toBe('succeeded');
    // A pending refund row exists
    expect(mock.getRows('refunds')).toHaveLength(1);
    expect(mock.getRows('refunds')[0].status).toBe('pending');
  });
});