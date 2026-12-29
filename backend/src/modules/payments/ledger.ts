/**
 * Financial ledger service — the single source of truth for money movement.
 *
 * Design:
 *  - The `financial_ledger` table is append-only (DB trigger blocks
 *    UPDATE/DELETE). Corrections are new reversal entries.
 *  - Every write carries an idempotency key; replays are no-ops.
 *  - Entry semantics (signed amounts, positive = credit to the account):
 *
 *    payment_captured   (customer) -gross        customer money leaves
 *    commission_allocated (platform) +commission  Natch revenue
 *    provider_payable   (provider) +provider_share provider receivable
 *        → these three sum to zero (balanced capture)
 *
 *    payout_settled     (provider) -amount        written ONLY when the
 *        payment provider confirms settlement
 *
 *    refund_issued      (customer) +refund
 *    commission_reversal (platform) -commission_share
 *    provider_receivable_reversal (provider) -provider_share
 *        → these three sum to zero (balanced refund)
 *
 *  Provider available balance = provider_payable − payout_settled −
 *  payouts in flight (see get_provider_balance SQL function).
 */

import type { AdminClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { ConflictError, InternalError } from '../../shared/errors.js';
import type { Json } from '../../types/database.js';

export type LedgerEntryType =
  | 'payment_captured'
  | 'commission_allocated'
  | 'provider_payable'
  | 'payout_initiated'
  | 'payout_settled'
  | 'payout_failed_reversal'
  | 'refund_issued'
  | 'commission_reversal'
  | 'provider_receivable_reversal'
  | 'adjustment';

export type LedgerAccount = 'platform' | 'provider' | 'customer';

export interface LedgerEntryInput {
  entry_type: LedgerEntryType;
  account: LedgerAccount;
  amount_xof: number;
  booking_id?: string | null;
  payment_id?: string | null;
  payout_id?: string | null;
  refund_id?: string | null;
  provider_id?: string | null;
  customer_id?: string | null;
  idempotency_key: string;
  reason?: string | null;
  metadata?: Json;
}

/**
 * Insert one ledger entry. Idempotent: a replayed idempotency key returns
 * success without creating a duplicate row.
 */
export async function recordLedgerEntry(
  supabase: AdminClient,
  entry: LedgerEntryInput,
): Promise<{ id: string; duplicate: boolean }> {
  if (!Number.isInteger(entry.amount_xof)) {
    throw new InternalError('Ledger amounts must be integer XOF');
  }

  const { data, error } = await supabase
    .from('financial_ledger')
    .insert({
      entry_type: entry.entry_type,
      account: entry.account,
      amount_xof: entry.amount_xof,
      currency: 'XOF',
      booking_id: entry.booking_id ?? null,
      payment_id: entry.payment_id ?? null,
      payout_id: entry.payout_id ?? null,
      refund_id: entry.refund_id ?? null,
      provider_id: entry.provider_id ?? null,
      customer_id: entry.customer_id ?? null,
      idempotency_key: entry.idempotency_key,
      reason: entry.reason ?? null,
      metadata: entry.metadata ?? {},
    })
    .select('id')
    .single();

  if (!error && data) {
    return { id: data.id, duplicate: false };
  }

  // Unique violation on idempotency_key => replay
  if (error?.code === '23505') {
    const { data: existing } = await supabase
      .from('financial_ledger')
      .select('id')
      .eq('idempotency_key', entry.idempotency_key)
      .maybeSingle();
    if (existing) {
      logger.warn({ idempotencyKey: entry.idempotency_key }, 'Ledger entry replay detected');
      return { id: existing.id, duplicate: true };
    }
  }

  logger.error({ err: error, entry }, 'Failed to record ledger entry');
  throw new InternalError('Failed to record ledger entry');
}

/**
 * Record a balanced customer payment capture:
 *   customer -gross, platform +commission, provider +providerShare
 */
export async function recordPaymentCapture(
  supabase: AdminClient,
  params: {
    paymentId: string;
    bookingId: string;
    providerId: string;
    customerId: string;
    grossXof: number;
    commissionXof: number;
    providerShareXof: number;
    commissionBps: number;
  },
): Promise<void> {
  const base = {
    booking_id: params.bookingId,
    payment_id: params.paymentId,
    provider_id: params.providerId,
    customer_id: params.customerId,
  };

  await recordLedgerEntry(supabase, {
    ...base,
    entry_type: 'payment_captured',
    account: 'customer',
    amount_xof: -params.grossXof,
    idempotency_key: `capture:${params.paymentId}:customer`,
    metadata: { commission_bps: params.commissionBps },
  });

  await recordLedgerEntry(supabase, {
    ...base,
    entry_type: 'commission_allocated',
    account: 'platform',
    amount_xof: params.commissionXof,
    idempotency_key: `capture:${params.paymentId}:commission`,
  });

  await recordLedgerEntry(supabase, {
    ...base,
    entry_type: 'provider_payable',
    account: 'provider',
    amount_xof: params.providerShareXof,
    idempotency_key: `capture:${params.paymentId}:provider`,
  });
}

/**
 * Record a balanced refund:
 *   customer +refund, platform -commissionShare, provider -providerShare
 */
export async function recordRefund(
  supabase: AdminClient,
  params: {
    refundId: string;
    paymentId: string;
    bookingId: string;
    providerId: string;
    customerId: string;
    refundXof: number;
    commissionShareXof: number;
    providerShareXof: number;
  },
): Promise<void> {
  const base = {
    booking_id: params.bookingId,
    payment_id: params.paymentId,
    provider_id: params.providerId,
    customer_id: params.customerId,
    refund_id: params.refundId,
  };

  await recordLedgerEntry(supabase, {
    ...base,
    entry_type: 'refund_issued',
    account: 'customer',
    amount_xof: params.refundXof,
    idempotency_key: `refund:${params.refundId}:customer`,
  });

  await recordLedgerEntry(supabase, {
    ...base,
    entry_type: 'commission_reversal',
    account: 'platform',
    amount_xof: -params.commissionShareXof,
    idempotency_key: `refund:${params.refundId}:commission`,
  });

  await recordLedgerEntry(supabase, {
    ...base,
    entry_type: 'provider_receivable_reversal',
    account: 'provider',
    amount_xof: -params.providerShareXof,
    idempotency_key: `refund:${params.refundId}:provider`,
  });
}

/**
 * Record a provider-confirmed payout settlement. Called ONLY after the
 * payment provider (or an audited manual confirmation) reports settlement.
 */
export async function recordPayoutSettled(
  supabase: AdminClient,
  params: {
    payoutId: string;
    providerId: string;
    amountXof: number;
    providerReference?: string;
  },
): Promise<void> {
  await recordLedgerEntry(supabase, {
    entry_type: 'payout_settled',
    account: 'provider',
    amount_xof: -params.amountXof,
    payout_id: params.payoutId,
    provider_id: params.providerId,
    idempotency_key: `payout:${params.payoutId}:settled`,
    metadata: params.providerReference ? { provider_reference: params.providerReference } : {},
  });
}

export interface ProviderBalance {
  total_earnings_xof: number;
  paid_out_xof: number;
  pending_payout_xof: number;
  available_xof: number;
}

export async function getProviderBalance(
  supabase: AdminClient,
  providerId: string,
): Promise<ProviderBalance> {
  const { data, error } = await supabase.rpc('get_provider_balance', {
    p_provider_id: providerId,
  });

  if (error) {
    throw new InternalError('Failed to compute provider balance');
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    throw new InternalError('Provider balance query returned no result');
  }

  return {
    total_earnings_xof: row.total_earnings_xof,
    paid_out_xof: row.paid_out_xof,
    pending_payout_xof: row.pending_payout_xof,
    available_xof: row.available_xof,
  };
}

export { ConflictError };