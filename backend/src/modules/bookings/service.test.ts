import { describe, it, expect } from 'vitest';
import {
  acceptBooking,
  rejectBooking,
  cancelBooking,
  startBooking,
  completeBooking,
} from './service.js';
import { MockSupabase, asAdminClient } from '../../test-utils/mock-supabase.js';

const BOOKING_ID = 'dddddddd-0000-0000-0000-000000000001';
const CUSTOMER_ID = '11111111-1111-1111-1111-111111111111';
const PROVIDER_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const PROVIDER_USER_ID = '33333333-3333-3333-3333-333333333333';

function seedBooking(mock: MockSupabase, status: string, overrides: Record<string, unknown> = {}) {
  mock.seed('bookings', [
    {
      id: BOOKING_ID,
      booking_number: 'NCH-2026-1000',
      status,
      customer_id: CUSTOMER_ID,
      provider_id: PROVIDER_ID,
      scheduled_start_at: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      scheduled_end_at: new Date(Date.now() + 3 * 86_400_000 + 3_600_000).toISOString(),
      total_amount_xof: 15_000,
      ...overrides,
    },
  ]);
  mock.seed('provider_profiles', [
    { id: PROVIDER_ID, user_id: PROVIDER_USER_ID, business_name: 'Test Provider' },
  ]);
  mock.seed('users', [
    { id: CUSTOMER_ID, email: 'c@test.sn', role: 'customer', is_active: true },
    { id: PROVIDER_USER_ID, email: 'p@test.sn', role: 'customer', is_active: true },
  ]);
  mock.seed('platform_config', [
    { config_key: 'cancellation_window_hours', config_value: { value: 24 } },
    { config_key: 'payment_expiry_minutes', config_value: { value: 1440 } },
  ]);
}

describe('acceptBooking', () => {
  it('moves pending → accepted and sets a payment deadline', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await acceptBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID);

    const booking = mock.getRows('bookings')[0];
    expect(booking.status).toBe('accepted');
    expect(booking.accepted_at).toBeTruthy();
    expect(booking.payment_expires_at).toBeTruthy();
  });

  it('records status history and notifies the customer', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await acceptBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID);

    const history = mock.getRows('booking_status_history');
    expect(history).toHaveLength(1);
    expect(history[0].from_status).toBe('pending');
    expect(history[0].to_status).toBe('accepted');
    expect(history[0].changed_by_role).toBe('provider');

    const notifications = mock.getRows('notifications');
    expect(notifications.some((n) => n.user_id === CUSTOMER_ID && n.type === 'booking_accepted')).toBe(true);
  });

  it('refuses a provider who does not own the booking', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await expect(
      acceptBooking(asAdminClient(mock), '99999999-9999-9999-9999-999999999999', BOOKING_ID),
    ).rejects.toThrow();
  });

  it('refuses to accept a booking that is not pending', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'confirmed');

    await expect(acceptBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID)).rejects.toThrow();
  });
});

describe('rejectBooking', () => {
  it('moves pending → rejected with a reason', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await rejectBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID, 'Indisponible');

    const booking = mock.getRows('bookings')[0];
    expect(booking.status).toBe('rejected');
    expect(booking.rejection_reason).toBe('Indisponible');
  });

  it('notifies the customer of the rejection', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await rejectBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID, 'Indisponible');

    const notifications = mock.getRows('notifications');
    expect(notifications.some((n) => n.type === 'booking_rejected' && n.user_id === CUSTOMER_ID)).toBe(true);
  });
});

describe('startBooking / completeBooking', () => {
  it('confirmed → in_progress on start', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'confirmed');

    await startBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID);

    expect(mock.getRows('bookings')[0].status).toBe('in_progress');
    expect(mock.getRows('bookings')[0].actual_start_at).toBeTruthy();
  });

  it('in_progress → completed on complete, and increments the provider counter', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'in_progress');
    mock.seed('provider_profiles', [
      { id: PROVIDER_ID, user_id: PROVIDER_USER_ID, total_completed_bookings: 4 },
    ]);

    let rpcCalled = false;
    mock.onRpc('increment_completed_bookings', () => {
      rpcCalled = true;
      const rows = mock.getRows('provider_profiles');
      rows[0].total_completed_bookings = (rows[0].total_completed_bookings as number) + 1;
      return { data: null, error: null };
    });

    await completeBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID);

    expect(mock.getRows('bookings')[0].status).toBe('completed');
    expect(mock.getRows('bookings')[0].completed_at).toBeTruthy();
    expect(rpcCalled).toBe(true);
    expect(mock.getRows('provider_profiles')[0].total_completed_bookings).toBe(5);
  });

  it('cannot start a booking that is not confirmed', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await expect(startBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID)).rejects.toThrow();
  });
});

describe('cancelBooking', () => {
  it('customer cancels a pending booking — no refund', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await cancelBooking(asAdminClient(mock), CUSTOMER_ID, BOOKING_ID, { reason: 'Rien à voir' });

    expect(mock.getRows('bookings')[0].status).toBe('cancelled');
    expect(mock.getRows('refunds')).toHaveLength(0);
  });

  it('provider cancels a confirmed booking', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'confirmed');

    await cancelBooking(asAdminClient(mock), PROVIDER_USER_ID, BOOKING_ID, { reason: 'Maladie' });

    expect(mock.getRows('bookings')[0].status).toBe('cancelled');
  });

  it('customer cannot cancel a completed booking', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'completed');

    await expect(
      cancelBooking(asAdminClient(mock), CUSTOMER_ID, BOOKING_ID, {}),
    ).rejects.toThrow();
  });

  it('notifies the other party on cancellation', async () => {
    const mock = new MockSupabase();
    seedBooking(mock, 'pending');

    await cancelBooking(asAdminClient(mock), CUSTOMER_ID, BOOKING_ID, {});

    const notifications = mock.getRows('notifications');
    // Customer cancels → provider is notified
    expect(notifications.some((n) => n.user_id === PROVIDER_USER_ID && n.type === 'booking_cancelled')).toBe(true);
  });
});