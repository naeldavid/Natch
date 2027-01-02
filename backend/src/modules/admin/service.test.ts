import { describe, it, expect } from 'vitest';
import { MockSupabase, asAdminClient } from '../../test-utils/mock-supabase.js';
import { getAnalytics, getFinancialReport, getOverview } from './service.js';
import { fetchAllPages } from './pagination.js';

function paymentRows(count: number) {
  const now = new Date().toISOString();
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    amount_xof: 1000,
    commission_amount_xof: 100,
    provider_amount_xof: 900,
    refunded_amount_xof: i % 10 === 0 ? 50 : 0,
    status: 'succeeded',
    created_at: now,
  }));
}

function payoutRows(pendingCount: number, paidCount: number) {
  const pending = Array.from({ length: pendingCount }, (_, i) => ({
    id: `10000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    amount_xof: 100,
    status: 'pending',
    requested_at: new Date().toISOString(),
  }));
  const paid = Array.from({ length: paidCount }, (_, i) => ({
    id: `20000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
    amount_xof: 200,
    status: 'paid',
    requested_at: new Date().toISOString(),
  }));
  return [...pending, ...paid];
}

describe('fetchAllPages', () => {
  it('fetches every page until an empty page is returned', async () => {
    const source = Array.from({ length: 5 }, (_, i) => i);
    const requests: Array<[number, number]> = [];
    const result = await fetchAllPages(
      () => ({
        range: async (from, to) => {
          requests.push([from, to]);
          return { data: source.slice(from, to + 1), error: null };
        },
      }),
      2,
    );

    expect(result).toEqual([0, 1, 2, 3, 4]);
    expect(requests).toEqual([
      [0, 1],
      [2, 3],
      [4, 5],
      [5, 6],
    ]);
  });

  it('advances by rows actually returned when the server caps below pageSize', async () => {
    const source = Array.from({ length: 5 }, (_, i) => i);
    const requests: number[] = [];
    const result = await fetchAllPages(
      () => ({
        range: async (from, to) => {
          requests.push(from);
          // Simulate PostgREST max-rows=2 even though 10 were requested.
          const cappedTo = Math.min(to, from + 1);
          return { data: source.slice(from, cappedTo + 1), error: null };
        },
      }),
      10,
    );

    expect(result).toEqual([0, 1, 2, 3, 4]);
    expect(requests).toEqual([0, 2, 4, 5]);
  });

  it('propagates query errors instead of returning partial data', async () => {
    await expect(
      fetchAllPages(() => ({
        range: async () => ({ data: null, error: new Error('boom') }),
      })),
    ).rejects.toThrow('boom');
  });
});

describe('financial reporting — no silent row caps', () => {
  it('getFinancialReport includes all 2300 payments and 1150 payouts', async () => {
    const mock = new MockSupabase();
    const payments = paymentRows(2300);
    mock.seed('payments', payments);
    mock.seed('payouts', payoutRows(1100, 50));

    const report = await getFinancialReport(asAdminClient(mock), {});

    const expectedRefunded = payments.reduce(
      (sum, p) => sum + p.refunded_amount_xof,
      0,
    );
    expect(report.transactionCount).toBe(2300);
    expect(report.grossVolumeXof).toBe(2_300_000);
    expect(report.commissionRevenueXof).toBe(230_000);
    expect(report.providerProceedsXof).toBe(2_070_000);
    expect(report.refundedXof).toBe(expectedRefunded);
    expect(report.pendingPayoutsXof).toBe(110_000);
    expect(report.paidOutXof).toBe(10_000);
  });

  it('getOverview totals every succeeded payment and pending payout', async () => {
    const mock = new MockSupabase();
    mock.seed('payments', paymentRows(2300));
    mock.seed('payouts', payoutRows(1100, 50));

    const overview = await getOverview(asAdminClient(mock));

    expect(overview.financial.transactionVolumeXof).toBe(2_300_000);
    expect(overview.financial.commissionRevenueXof).toBe(230_000);
    expect(overview.financial.providerProceedsXof).toBe(2_070_000);
    expect(overview.financial.pendingPayoutsXof).toBe(110_000);
    expect(overview.financial.pendingPayoutsCount).toBe(1100);
  });

  it('getAnalytics totals all payments and approved services beyond 1000 rows', async () => {
    const mock = new MockSupabase();
    mock.seed('payments', paymentRows(2300));
    mock.seed(
      'services',
      Array.from({ length: 2100 }, (_, i) => ({
        id: `30000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
        moderation_status: 'approved',
        deleted_at: null,
        categories: { name_fr: 'Ménage' },
      })),
    );

    const analytics = await getAnalytics(asAdminClient(mock), { days: 7 });

    const volume = analytics.series.reduce((sum, d) => sum + d.volume, 0);
    const commission = analytics.series.reduce(
      (sum, d) => sum + d.commission,
      0,
    );
    expect(volume).toBe(2_300_000);
    expect(commission).toBe(230_000);
    expect(analytics.popularCategories[0]).toEqual({
      name: 'Ménage',
      count: 2100,
    });
  });
});
