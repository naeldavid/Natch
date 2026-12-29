import { describe, it, expect } from 'vitest';
import {
  computeSplit,
  computeRefundSplit,
  getGlobalCommissionBps,
  MAX_COMMISSION_BPS,
} from './commission.js';
import { MockSupabase, asAdminClient } from '../../test-utils/mock-supabase.js';

describe('computeSplit — integer XOF arithmetic', () => {
  it('splits 50 000 XOF at 10 % (1000 bps) into 5 000 / 45 000', () => {
    const split = computeSplit(50_000, 1_000);
    expect(split.commissionAmountXof).toBe(5_000);
    expect(split.providerAmountXof).toBe(45_000);
    expect(split.commissionAmountXof + split.providerAmountXof).toBe(50_000);
  });

  it('splits 15 000 XOF at 1500 bps (15 %)', () => {
    const split = computeSplit(15_000, 1_500);
    expect(split.commissionAmountXof).toBe(2_250);
    expect(split.providerAmountXof).toBe(12_750);
  });

  it('handles 0 % commission', () => {
    const split = computeSplit(25_000, 0);
    expect(split.commissionAmountXof).toBe(0);
    expect(split.providerAmountXof).toBe(25_000);
  });

  it('handles 100 % commission boundary', () => {
    const split = computeSplit(10_000, MAX_COMMISSION_BPS);
    expect(split.commissionAmountXof).toBe(10_000);
    expect(split.providerAmountXof).toBe(0);
  });

  it('always preserves the total (invariant) across many amounts', () => {
    for (const amount of [1, 7, 99, 100, 999, 1_250, 49_999, 123_457]) {
      for (const bps of [0, 1, 333, 1_000, 5_000, 9_999, 10_000]) {
        const split = computeSplit(amount, bps);
        expect(split.commissionAmountXof + split.providerAmountXof).toBe(amount);
        expect(Number.isInteger(split.commissionAmountXof)).toBe(true);
        expect(Number.isInteger(split.providerAmountXof)).toBe(true);
        expect(split.commissionAmountXof).toBeGreaterThanOrEqual(0);
        expect(split.providerAmountXof).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('never produces floating point amounts', () => {
    // 333 bps of 999 XOF = 33.2667 → must round to an integer
    const split = computeSplit(999, 333);
    expect(Number.isInteger(split.commissionAmountXof)).toBe(true);
    expect(split.commissionAmountXof).toBe(33); // round(33.2667)
  });

  it('rejects non-integer amounts', () => {
    expect(() => computeSplit(100.5, 1_000)).toThrow();
    expect(() => computeSplit(0, 1_000)).toThrow();
    expect(() => computeSplit(-100, 1_000)).toThrow();
  });

  it('rejects invalid basis points', () => {
    expect(() => computeSplit(10_000, -1)).toThrow();
    expect(() => computeSplit(10_000, 10_001)).toThrow();
    expect(() => computeSplit(10_000, 10.5)).toThrow();
  });
});

describe('computeRefundSplit', () => {
  it('full refund returns the exact original commission split', () => {
    const split = computeRefundSplit(50_000, 50_000, 1_000);
    expect(split.commissionAmountXof).toBe(5_000);
    expect(split.providerAmountXof).toBe(45_000);
  });

  it('partial refund prorates the commission at the snapshot rate', () => {
    // Refund 20 000 of a 50 000 payment at 10 %:
    // commission share = round(20 000 * 0.10) = 2 000, provider = 18 000
    const split = computeRefundSplit(20_000, 50_000, 1_000);
    expect(split.commissionAmountXof).toBe(2_000);
    expect(split.providerAmountXof).toBe(18_000);
    expect(split.commissionAmountXof + split.providerAmountXof).toBe(20_000);
  });

  it('refund larger than payment is capped at the payment amount', () => {
    const split = computeRefundSplit(60_000, 50_000, 1_000);
    expect(split.amountXof).toBe(50_000);
    expect(split.commissionAmountXof).toBe(5_000);
  });

  it('null snapshot (pre-commission payment) refunds fully to provider side', () => {
    const split = computeRefundSplit(10_000, 50_000, null);
    expect(split.commissionAmountXof).toBe(0);
    expect(split.providerAmountXof).toBe(10_000);
  });
});

describe('getGlobalCommissionBps', () => {
  it('throws CommissionNotConfiguredError when the config row is absent', async () => {
    const mock = new MockSupabase();
    await expect(getGlobalCommissionBps(asAdminClient(mock))).rejects.toThrow(
      /commission/i,
    );
  });

  it('returns the configured basis points', async () => {
    const mock = new MockSupabase({
      platform_config: [
        { config_key: 'global_commission_bps', config_value: { value: 1_250 } },
      ],
    });
    const bps = await getGlobalCommissionBps(asAdminClient(mock));
    expect(bps).toBe(1_250);
  });

  it('rejects invalid configured values', async () => {
    for (const bad of [{ value: -5 }, { value: 10_001 }, { value: '10' }, { value: 1.5 }]) {
      const mock = new MockSupabase({
        platform_config: [{ config_key: 'global_commission_bps', config_value: bad }],
      });
      await expect(getGlobalCommissionBps(asAdminClient(mock))).rejects.toThrow();
    }
  });
});