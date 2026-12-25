import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError, ConflictError } from '../../shared/errors.js';
import { PaymentProviderFactory } from '../../shared/payment-provider.js';

export interface ClientPaymentIntent {
  paymentId: string;
  clientSecret?: string;
  amountXof: number;
  publishableKey: string;
  paymentMethodTypes: string[];
}

export interface PaymentConfirmationResult {
  success: boolean;
  paymentId: string;
  status: string;
  errorMessage?: string;
}

export async function createPaymentIntent(
  userId: string,
  accessToken: string,
  input: {
    bookingId: string;
    paymentMethodType: string;
    idempotencyKey: string;
  }
): Promise<ClientPaymentIntent> {
  const supabase = createSupabaseClient(accessToken);

  // Get booking details
  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select(`
      *,
      service:services (
        id,
        title_fr,
        base_price_xof,
        provider:provider_profiles!services_provider_id_fkey (
          id,
          payment_account:provider_payment_accounts (paydunya_account_id, onboarding_complete, charges_enabled, payouts_enabled)
        )
      )
    `)
    .eq('id', input.bookingId)
    .single();

  if (bookingError || !booking) {
    throw new NotFoundError('Booking');
  }

  if (booking.customer_id !== userId) {
    throw new AuthorizationError('Not authorized to pay for this booking');
  }

  if (booking.status !== 'pending') {
    throw new ValidationError('Booking cannot be paid in current status');
  }

  // Get provider payment account
  const providerAccount = booking.service.provider.payment_account;
  if (!providerAccount || !providerAccount.onboarding_complete) {
    throw new ValidationError('Provider payment account not configured');
  }

  if (!providerAccount.charges_enabled) {
    throw new ValidationError('Provider cannot accept payments');
  }

  // Calculate commission
  const { data: settings } = await supabase
    .from('platform_settings')
    .select('value')
    .eq('key', 'global_commission_rate')
    .single();

  const commissionRate = settings ? parseFloat(settings.value) : 0.1;
  const commissionAmount = Math.round(booking.service.base_price_xof * commissionRate);
  const providerAmount = booking.service.base_price_xof - commissionAmount;

  // Create payment record
  const { data: payment, error: paymentError } = await supabase
    .from('payments')
    .insert({
      booking_id: input.bookingId,
      amount_xof: booking.service.base_price_xof,
      currency: 'XOF',
      status: 'pending',
      commission_rate: commissionRate,
      commission_amount_xof: commissionAmount,
      provider_amount_xof: providerAmount,
      metadata: {
        booking_id: input.bookingId,
        payment_method_type: input.paymentMethodType,
      },
      idempotency_key: input.idempotencyKey,
    })
    .select()
    .single();

  if (paymentError || !payment) {
    logger.error({ err: paymentError }, 'Failed to create payment record');
    throw new ValidationError('Failed to create payment');
  }

  // Get payment provider
  const provider = PaymentProviderFactory.getDefault();
  if (!provider) {
    throw new ValidationError('No payment provider configured');
  }

  // Get customer name for payment request
  const { data: customerProfile } = await supabase
    .from('user_profiles')
    .select('first_name, last_name')
    .eq('user_id', userId)
    .single();

  const customerName = customerProfile ? `${customerProfile.first_name} ${customerProfile.last_name}` : 'Customer';

  // Create payment intent with provider
  const providerIntent = await provider.createPaymentIntent({
    amountXof: booking.service.base_price_xof,
    currency: 'XOF',
    customerEmail: '', // Would get from user profile
    customerPhone: '', // Would get from user profile
    customerName,
    description: `Booking for ${booking.service.title_fr}`,
    metadata: {
      bookingId: input.bookingId,
      paymentId: payment.id,
      customerId: userId,
      providerId: booking.provider.id,
    },
    split: {
      providerAccountId: providerAccount.paydunya_account_id,
      providerAmountXof: providerAmount,
      platformAmountXof: commissionAmount,
    },
    returnUrl: `${process.env.API_URL}/payment/success`,
    cancelUrl: `${process.env.API_URL}/payment/cancel`,
  });

  // Update payment with provider intent ID
  await supabase
    .from('payments')
    .update({ paydunya_invoice_token: providerIntent.id })
    .eq('id', payment.id);

  return {
    paymentId: payment.id,
    clientSecret: providerIntent.clientSecret,
    amountXof: booking.service.base_price_xof,
    publishableKey: process.env.PAYDUNYA_PUBLIC_KEY || '',
    paymentMethodTypes: ['card', 'orange_money', 'wave', 'bank_transfer'],
  };
}

export async function confirmPayment(
  paymentId: string,
  accessToken: string
): Promise<PaymentConfirmationResult> {
  const supabase = createSupabaseClient(accessToken);

  const { data: payment } = await supabase
    .from('payments')
    .select('*')
    .eq('id', paymentId)
    .single();

  if (!payment) {
    throw new NotFoundError('Payment');
  }

  const provider = PaymentProviderFactory.getDefault();
  if (!provider) {
    throw new ValidationError('No payment provider configured');
  }

  // Confirm with provider
  const result = await provider.confirmPayment(payment.paydunya_invoice_token || payment.id, 'card');

  if (result.success) {
    // Update payment status
    await supabase
      .from('payments')
      .update({
        status: 'succeeded',
        paydunya_transaction_id: result.providerTransactionId,
        paid_at: new Date().toISOString(),
      })
      .eq('id', paymentId);

    // Update booking status
    await supabase
      .from('bookings')
      .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
      .eq('id', payment.booking_id);

    // Commission and payout are handled by database trigger
  }

  return result;
}

export async function createRefund(
  userId: string,
  accessToken: string,
  input: {
    paymentId: string;
    amountXof?: number;
    reason: 'customer_request' | 'provider_cancelled' | 'admin_action' | 'dispute_resolution';
  }
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: payment } = await supabase
    .from('payments')
    .select('*')
    .eq('id', input.paymentId)
    .single();

  if (!payment) {
    throw new NotFoundError('Payment');
  }

  // Check authorization
  const { data: booking } = await supabase
    .from('bookings')
    .select('customer_id, provider_id')
    .eq('id', payment.booking_id)
    .single();

  if (!booking || (booking.customer_id !== userId && booking.provider_id !== userId)) {
    throw new AuthorizationError('Not authorized to refund this payment');
  }

  const provider = PaymentProviderFactory.getDefault();
  if (!provider) {
    throw new ValidationError('No payment provider configured');
  }

  const amount = input.amountXof || payment.amount_xof;
  const result = await provider.createRefund(
    payment.paydunya_invoice_token || payment.id,
    amount,
    input.reason,
    { booking_id: payment.booking_id },
    `refund_${payment.id}_${Date.now()}`
  );

  if (result.success) {
    await supabase
      .from('payments')
      .update({
        status: amount === payment.amount_xof ? 'refunded' : 'partially_refunded',
        refunded_amount_xof: payment.refunded_amount_xof + amount,
      })
      .eq('id', payment.id);
  }

  return result;
}

export async function getPaymentDetail(paymentId: string, accessToken: string): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: payment } = await supabase
    .from('payments')
    .select(`
      *,
      booking:bookings (
        id,
        booking_number,
        service:services (title_fr),
        customer:users!bookings_customer_id_fkey (email, user_profiles (first_name, last_name)),
        provider:provider_profiles (business_name)
      )
    `)
    .eq('id', paymentId)
    .single();

  if (!payment) {
    throw new NotFoundError('Payment');
  }

  return payment;
}

export async function listPayouts(
  providerId: string,
  accessToken: string,
  params: { status?: string; cursor?: string; limit?: number } = {}
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  let query = supabase
    .from('payouts')
    .select('*')
    .eq('provider_id', providerId)
    .order('initiated_at', { ascending: false });

  if (params.status) {
    query = query.eq('status', params.status);
  }

  const limit = params.limit ?? 20;
  if (params.cursor) {
    query = query.lt('id', params.cursor);
  }
  query = query.limit(limit + 1);

  const { data, error } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to list payouts');
    throw new ValidationError('Failed to list payouts');
  }

  const payouts = data || [];
  const hasMore = payouts.length > limit;
  const results = hasMore ? payouts.slice(0, limit) : payouts;

  return {
    data: results.map(p => ({
      id: p.id,
      bookingNumber: '', // Would need join
      amountXof: p.amount_xof,
      status: p.status,
      initiatedAt: p.initiated_at,
      paidAt: p.paid_at,
    })),
    meta: {
      pagination: {
        cursor: hasMore ? results[results.length - 1]?.id || null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getEarningsSummary(
  providerId: string,
  accessToken: string
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: payouts } = await supabase
    .from('payouts')
    .select('amount_xof, status, initiated_at')
    .eq('provider_id', providerId);

  const totalEarnings = payouts?.reduce((sum, p) => sum + p.amount_xof, 0) || 0;
  const pendingPayouts = payouts?.filter(p => p.status === 'pending' || p.status === 'processing')
    .reduce((sum, p) => sum + p.amount_xof, 0) || 0;
  const availableBalance = totalEarnings - pendingPayouts;

  // This month
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const thisMonth = payouts?.filter(p => new Date(p.initiated_at) >= startOfMonth)
    .reduce((sum, p) => sum + p.amount_xof, 0) || 0;

  const { data: lastPayout } = await supabase
    .from('payouts')
    .select('paid_at')
    .eq('provider_id', providerId)
    .eq('status', 'paid')
    .order('paid_at', { ascending: false })
    .limit(1)
    .single();

  return {
    totalEarningsXof: totalEarnings,
    pendingPayoutsXof: pendingPayouts,
    availableBalanceXof: Math.max(0, availableBalance),
    thisMonthXof: thisMonth,
    lastPayoutAt: lastPayout?.paid_at || null,
  };
}

export async function verifyWebhook(
  payload: string,
  signature: string
): Promise<{ type: string; paymentId: string; providerTransactionId: string; amountXof: number; metadata: Record<string, string>; timestamp: Date; rawPayload: Record<string, unknown> } | null> {
  const provider = PaymentProviderFactory.getDefault();
  if (!provider) {
    throw new ValidationError('No payment provider configured');
  }
  return provider.verifyWebhook(payload, signature);
}

export async function handlePaymentSucceeded(event: {
  paymentId: string;
  providerTransactionId: string;
  amountXof: number;
  metadata: Record<string, string>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  
  // Update payment status
  await supabase
    .from('payments')
    .update({ status: 'succeeded', paid_at: new Date().toISOString() })
    .eq('id', event.paymentId);
  
  // Update booking status
  await supabase
    .from('bookings')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
    .eq('id', event.metadata.bookingId);
  
  // Commission and payout are handled by database triggers
}

export async function handlePaymentFailed(event: {
  paymentId: string;
  providerTransactionId: string;
  amountXof: number;
  metadata: Record<string, string>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  
  await supabase
    .from('payments')
    .update({ status: 'failed', failed_at: new Date().toISOString() })
    .eq('id', event.paymentId);
  
  await supabase
    .from('bookings')
    .update({ status: 'cancelled_by_customer' })
    .eq('id', event.metadata.bookingId);
}