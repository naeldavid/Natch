/**
 * Global commission engine.
 *
 * Business rules (mandatory):
 *  - Exactly ONE global commission applies to all providers and categories.
 *  - No provider-specific or category-specific overrides exist.
 *  - The rate is UNSET until an administrator configures it. While unset,
 *    payment creation is refused (CommissionNotConfiguredError).
 *  - The rate is expressed in basis points (1 bp = 0.01 %). All money math is
 *    integer arithmetic on XOF (which has no sub-unit). Floating point is
 *    never used for financial amounts.
 *  - Every payment stores the basis points used as an immutable snapshot.
 *    Changing the global rate never modifies historical transactions.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { CommissionNotConfiguredError, ValidationError } from '../../shared/errors.js';
import type { Database } from '../../types/database.js';

type AdminClient = SupabaseClient<Database>;

export const MAX_COMMISSION_BPS = 10_000; // 100 %

export interface CommissionSplit {
  amountXof: number;
  commissionBps: number;
  commissionAmountXof: number;
  providerAmountXof: number;
}

/**
 * Read the configured global commission (basis points).
 * Throws CommissionNotConfiguredError when unset or invalid.
 */
export async function getGlobalCommissionBps(supabase: AdminClient): Promise<number> {
  const { data, error } = await supabase
    .from('platform_config')
    .select('config_value')
    .eq('config_key', 'global_commission_bps')
    .maybeSingle();

  if (error) {
    throw new ValidationError('Failed to read platform configuration');
  }

  if (!data) {
    throw new CommissionNotConfiguredError();
  }

  const raw = (data.config_value as { value?: unknown })?.value;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > MAX_COMMISSION_BPS) {
    throw new CommissionNotConfiguredError();
  }

  return raw;
}

/**
 * Pure integer split of an XOF amount.
 *
 * commission = round(amount * bps / 10_000)
 * provider   = amount - commission   (guarantees amount = commission + provider)
 */
export function computeSplit(amountXof: number, commissionBps: number): CommissionSplit {
  if (!Number.isInteger(amountXof) || amountXof <= 0) {
    throw new ValidationError('Le montant doit être un entier positif en FCFA');
  }
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > MAX_COMMISSION_BPS) {
    throw new ValidationError('Taux de commission invalide');
  }

  // Safe: XOF amounts are integers; amount * bps stays far below Number.MAX_SAFE_INTEGER.
  const commissionAmountXof = Math.round((amountXof * commissionBps) / 10_000);
  const providerAmountXof = amountXof - commissionAmountXof;

  return {
    amountXof,
    commissionBps,
    commissionAmountXof,
    providerAmountXof,
  };
}

/**
 * Proportional split used when refunding part of a payment:
 * the refunded commission is derived from the refund amount at the payment's
 * snapshot rate, and the provider portion makes up the remainder.
 */
export function computeRefundSplit(
  refundAmountXof: number,
  paymentAmountXof: number,
  commissionBpsSnapshot: number | null,
): CommissionSplit {
  if (commissionBpsSnapshot === null) {
    // Payment predates commission configuration: nothing was allocated.
    return {
      amountXof: refundAmountXof,
      commissionBps: 0,
      commissionAmountXof: 0,
      providerAmountXof: refundAmountXof,
    };
  }
  const full = computeSplit(paymentAmountXof, commissionBpsSnapshot);
  if (refundAmountXof >= paymentAmountXof) {
    return {
      amountXof: paymentAmountXof,
      commissionBps: commissionBpsSnapshot,
      commissionAmountXof: full.commissionAmountXof,
      providerAmountXof: full.providerAmountXof,
    };
  }
  const commissionAmountXof = Math.round((refundAmountXof * commissionBpsSnapshot) / 10_000);
  return {
    amountXof: refundAmountXof,
    commissionBps: commissionBpsSnapshot,
    commissionAmountXof,
    providerAmountXof: refundAmountXof - commissionAmountXof,
  };
}