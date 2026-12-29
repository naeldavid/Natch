/**
 * Platform configuration access.
 *
 * All business-tunable parameters live in the `platform_config` table:
 *   payments_enabled, payment_provider, min_payout_amount_xof,
 *   max_booking_advance_days, cancellation_window_hours,
 *   payment_expiry_minutes, global_commission_bps (see payments/commission.ts)
 *
 * Secrets are never stored here in a readable form (is_secret rows are
 * excluded from public reads by RLS and must not be exposed by the API).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import { logger } from '../../shared/logger.js';

type AdminClient = SupabaseClient<Database>;

export interface PlatformConfigEntry {
  value: unknown;
}

export async function getPlatformConfig(
  supabase: AdminClient,
  key: string,
): Promise<unknown | undefined> {
  const all = await getPlatformConfigMap(supabase, [key]);
  return all[key];
}

/**
 * Fetch several config keys in ONE query (avoids N sequential round-trips).
 */
export async function getPlatformConfigMap(
  supabase: AdminClient,
  keys: readonly string[],
): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};
  if (keys.length === 0) return result;

  const { data, error } = await supabase
    .from('platform_config')
    .select('config_key, config_value')
    .in('config_key', [...keys]);

  if (error) {
    logger.error({ err: error }, 'Failed to read platform config');
    return result;
  }

  for (const row of data ?? []) {
    const entry = row.config_value as { value?: unknown };
    if (entry && 'value' in entry) {
      result[row.config_key] = entry.value;
    }
  }
  return result;
}

export async function isPaymentsEnabled(supabase: AdminClient): Promise<boolean> {
  const value = await getPlatformConfig(supabase, 'payments_enabled');
  return value === true;
}

export async function getPaymentProviderName(supabase: AdminClient): Promise<string> {
  const value = await getPlatformConfig(supabase, 'payment_provider');
  return typeof value === 'string' && value.length > 0 ? value : 'paydunya';
}

export async function getMinPayoutAmountXof(supabase: AdminClient): Promise<number> {
  const value = await getPlatformConfig(supabase, 'min_payout_amount_xof');
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 5000;
}

export async function getMaxBookingAdvanceDays(supabase: AdminClient): Promise<number> {
  const value = await getPlatformConfig(supabase, 'max_booking_advance_days');
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 90;
}

export async function getCancellationWindowHours(supabase: AdminClient): Promise<number> {
  const value = await getPlatformConfig(supabase, 'cancellation_window_hours');
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 24;
}

export async function getPaymentExpiryMinutes(supabase: AdminClient): Promise<number> {
  const value = await getPlatformConfig(supabase, 'payment_expiry_minutes');
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 1440;
}

/** Public, non-sensitive configuration for clients (apps/dashboards). */
export const PUBLIC_CONFIG_KEYS = [
  'platform_name',
  'platform_country',
  'platform_currency',
  'platform_timezone',
  'platform_phone_country_code',
  'platform_default_locale',
  'payments_enabled',
  'payment_provider',
  'cancellation_window_hours',
  'max_booking_advance_days',
] as const;