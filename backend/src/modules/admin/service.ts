import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError } from '../../shared/errors.js';

export interface ProviderListItem {
  id: string;
  email: string;
  role: string;
  businessName?: string | null;
  verificationStatus: string;
  isAvailable: boolean;
  averageRating: number;
  totalReviews: number;
  totalCompletedBookings: number;
  createdAt: string;
}

export interface BookingOverview {
  id: string;
  bookingNumber: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  status: string;
  totalAmountXof: number;
  commissionAmountXof: number;
  platformAmountXof: number;
  providerAmountXof: number;
  scheduledStartAt: string;
  createdAt: string;
}

export interface FinancialReport {
  totalRevenueXof: number;
  totalCommissionXof: number;
  totalPayoutsXof: number;
  periodStart: string;
  periodEnd: string;
  bookingCount: number;
}

export async function getProviders(
  accessToken: string,
  input: {
    page: number;
    limit: number;
    verificationStatus?: string;
  }
): Promise<{ providers: ProviderListItem[]; total: number; page: number; limit: number }> {
  const supabase = createSupabaseClient(accessToken);

  let query = supabase
    .from('users')
    .select(`
      *,
      provider_profiles (
        id,
        business_name,
        verification_status,
        is_available,
        average_rating,
        total_reviews,
        total_completed_bookings
      )
    `, { count: 'exact' })
    .eq('role', 'provider')
    .order('created_at', { ascending: false });

  if (input.verificationStatus) {
    query = query.eq('provider_profiles.verification_status', input.verificationStatus);
  }

  const from = (input.page - 1) * input.limit;
  const to = from + input.limit - 1;
  query = query.range(from, to);

  const { data: users, error, count } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to get providers');
    throw new ValidationError('Failed to get providers');
  }

  return {
    providers: (users || []).map(u => ({
      id: u.id,
      email: u.email,
      role: u.role,
      businessName: u.provider_profiles?.[0]?.business_name ?? null,
      verificationStatus: u.provider_profiles?.[0]?.verification_status ?? 'unverified',
      isAvailable: u.provider_profiles?.[0]?.is_available ?? false,
      averageRating: u.provider_profiles?.[0]?.average_rating ?? 0,
      totalReviews: u.provider_profiles?.[0]?.total_reviews ?? 0,
      totalCompletedBookings: u.provider_profiles?.[0]?.total_completed_bookings ?? 0,
      createdAt: u.created_at,
    })),
    total: count ?? 0,
    page: input.page,
    limit: input.limit,
  };
}

export async function updateProviderVerification(
  providerId: string,
  accessToken: string,
  input: {
    verificationStatus: 'verified' | 'suspended' | 'unverified';
    rejectionReason?: string;
  }
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  const { data: existing } = await supabase
    .from('provider_profiles')
    .select('user_id')
    .eq('user_id', providerId)
    .single();

  if (!existing) {
    throw new NotFoundError('Provider profile');
  }

  const updates: Record<string, unknown> = {
    verification_status: input.verificationStatus,
    verification_updated_at: new Date().toISOString(),
  };

  if (input.rejectionReason) {
    updates.rejection_reason = input.rejectionReason;
  }

  if (input.verificationStatus === 'verified') {
    updates.verification_approved_at = new Date().toISOString();
  }

  const { error } = await supabase
    .from('provider_profiles')
    .update(updates)
    .eq('user_id', providerId);

  if (error) {
    logger.error({ err: error }, 'Failed to update provider verification');
    throw new ValidationError('Failed to update provider verification');
  }
}

export async function getBookingsOverview(
  accessToken: string,
  input: {
    page: number;
    limit: number;
    status?: string;
    providerId?: string;
    customerId?: string;
  }
): Promise<{ bookings: BookingOverview[]; total: number; page: number; limit: number }> {
  const supabase = createSupabaseClient(accessToken);

  let query = supabase
    .from('bookings')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (input.status) {
    query = query.eq('status', input.status);
  }

  if (input.providerId) {
    query = query.eq('provider_id', input.providerId);
  }

  if (input.customerId) {
    query = query.eq('customer_id', input.customerId);
  }

  const from = (input.page - 1) * input.limit;
  const to = from + input.limit - 1;
  query = query.range(from, to);

  const { data: bookings, error, count } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to get bookings');
    throw new ValidationError('Failed to get bookings');
  }

  return {
    bookings: (bookings || []).map(b => ({
      id: b.id,
      bookingNumber: b.booking_number,
      customerId: b.customer_id,
      providerId: b.provider_id,
      serviceId: b.service_id,
      status: b.status,
      totalAmountXof: b.total_amount_xof,
      commissionAmountXof: b.commission_amount_xof,
      platformAmountXof: b.platform_amount_xof,
      providerAmountXof: b.provider_amount_xof,
      scheduledStartAt: b.scheduled_start_at,
      createdAt: b.created_at,
    })),
    total: count ?? 0,
    page: input.page,
    limit: input.limit,
  };
}

export async function getFinancialReport(
  accessToken: string,
  periodStart: string,
  periodEnd: string
): Promise<FinancialReport> {
  const supabase = createSupabaseClient(accessToken);

  const { data: payments, error } = await supabase
    .from('payments')
    .select('*')
    .eq('status', 'succeeded')
    .gte('created_at', periodStart)
    .lte('created_at', periodEnd);

  if (error) {
    logger.error({ err: error }, 'Failed to get financial report');
    throw new ValidationError('Failed to get financial report');
  }

  const data = payments || [];
  const totalRevenueXof = data.reduce((sum, p) => sum + (p.amount_xof || 0), 0);
  const totalCommissionXof = data.reduce((sum, p) => sum + (p.commission_amount_xof || 0), 0);
  const totalPayoutsXof = data.reduce((sum, p) => sum + (p.provider_amount_xof || 0), 0);

  return {
    totalRevenueXof,
    totalCommissionXof,
    totalPayoutsXof,
    periodStart,
    periodEnd,
    bookingCount: data.length,
  };
}

export async function updatePlatformConfig(
  accessToken: string,
  input: {
    globalCommissionRate?: number;
    minPayoutAmountXof?: number;
    maxBookingAdvanceDays?: number;
    cancellationWindowHours?: number;
  }
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  // In a real implementation, this would update a platform_config table
  // For now, we validate the input and log the change
  logger.info({ config: input }, 'Platform configuration updated');

  // Validate commission rate
  if (input.globalCommissionRate !== undefined && (input.globalCommissionRate < 0 || input.globalCommissionRate > 100)) {
    throw new ValidationError('Commission rate must be between 0 and 100');
  }
}

export async function suspendAccount(
  userId: string,
  accessToken: string,
  reason?: string
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  const { data: existing } = await supabase
    .from('users')
    .select('id')
    .eq('id', userId)
    .single();

  if (!existing) {
    throw new NotFoundError('User');
  }

  const { error } = await supabase
    .from('users')
    .update({
      is_active: false,
      suspended_at: new Date().toISOString(),
      suspension_reason: reason,
    })
    .eq('id', userId);

  if (error) {
    logger.error({ err: error }, 'Failed to suspend account');
    throw new ValidationError('Failed to suspend account');
  }
}

export async function reactivateAccount(
  userId: string,
  accessToken: string
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  const { error } = await supabase
    .from('users')
    .update({
      is_active: true,
      suspended_at: null,
      suspension_reason: null,
    })
    .eq('id', userId);

  if (error) {
    logger.error({ err: error }, 'Failed to reactivate account');
    throw new ValidationError('Failed to reactivate account');
  }
}
