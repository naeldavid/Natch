/**
 * Payments service — collection, confirmation, refunds, payouts.
 *
 * Security & reliability rules enforced here:
 *  - The client can NEVER mark a payment as succeeded. Terminal statuses are
 *    only written after re-confirmation with the payment provider API
 *    (webhook events are hints, not proof) or an audited admin action.
 *  - All amounts and the commission split are computed server-side from the
 *    booking's price snapshot; client-supplied prices are ignored.
 *  - Payment creation is refused while `payments_enabled` is false or the
 *    global commission is unconfigured.
 *  - Idempotency keys on payments, ledger entries and refunds make every
 *    step replay-safe.
 *  - State transitions use conditional updates so concurrent/duplicate
 *    webhook deliveries cannot double-apply financial effects.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import { logger } from '../../shared/logger.js';
import {
  AuthorizationError,
  ConflictError,
  FeatureDisabledError,
  InternalError,
  NotFoundError,
  PaymentError,
  ValidationError,
} from '../../shared/errors.js';
import {
  getPaymentProvider,
  type PaymentMethodKind,
  type PaymentProvider,
} from '../../shared/payment-provider.js';
import { computeRefundSplit, computeSplit, getGlobalCommissionBps } from './commission.js';
import {
  getProviderBalance,
  recordPaymentCapture,
  recordPayoutSettled,
  recordRefund,
} from './ledger.js';
import {
  getMinPayoutAmountXof,
  getPaymentExpiryMinutes,
  getPaymentProviderName,
  isPaymentsEnabled,
} from '../platform/config-service.js';
import { createNotification } from '../notifications/service.js';
import { paymentWebhookEventsTotal } from '../../shared/metrics.js';
import type { Json } from '../../types/database.js';

type AdminClient = SupabaseClient<Database>;

// ---------------------------------------------------------------------------
// Adapter resolution
// ---------------------------------------------------------------------------

async function resolveProvider(supabase: AdminClient): Promise<PaymentProvider> {
  const name = await getPaymentProviderName(supabase);
  const provider = getPaymentProvider(name);
  if (!provider) {
    throw new PaymentError(`Aucun adaptateur de paiement "${name}" n'est enregistré`);
  }
  if (!provider.isConfigured) {
    throw new PaymentError(
      `Le fournisseur de paiement "${name}" n'est pas configuré (identifiants manquants)`,
    );
  }
  return provider;
}

// ---------------------------------------------------------------------------
// Payment creation
// ---------------------------------------------------------------------------

export interface PaymentIntentResult {
  paymentId: string;
  status: string;
  amountXof: number;
  checkoutUrl: string | null;
  expiresAt: string | null;
  provider: string;
}

export async function createPaymentIntent(
  supabase: AdminClient,
  params: {
    userId: string;
    bookingId: string;
    paymentMethod?: PaymentMethodKind;
    idempotencyKey: string;
  },
): Promise<PaymentIntentResult> {
  if (!(await isPaymentsEnabled(supabase))) {
    throw new FeatureDisabledError('payments');
  }

  const { data: booking, error } = await supabase
    .from('bookings')
    .select(
      `id, booking_number, customer_id, provider_id, status, total_amount_xof,
       payment_expires_at,
       service:services ( id, title_fr ),
       provider_profile:provider_profiles (
         id, business_name,
         payment_account:provider_payment_accounts (
           id, account_status, payment_provider, external_account_id
         )
       )`,
    )
    .eq('id', params.bookingId)
    .maybeSingle();

  if (error || !booking) {
    throw new NotFoundError('Booking', params.bookingId);
  }
  if (booking.customer_id !== params.userId) {
    throw new AuthorizationError("Vous n'êtes pas autorisé à payer cette réservation");
  }
  if (booking.status !== 'accepted') {
    throw new ConflictError(
      booking.status === 'pending'
        ? 'Le prestataire n\'a pas encore accepté cette réservation'
        : 'Cette réservation n\'est pas en attente de paiement',
    );
  }

  const providerProfile = Array.isArray(booking.provider_profile)
    ? booking.provider_profile[0]
    : booking.provider_profile;
  const paymentAccount = providerProfile?.payment_account;
  const account = Array.isArray(paymentAccount) ? paymentAccount[0] : paymentAccount;

  if (!account || account.account_status !== 'ready') {
    throw new ConflictError(
      'Le compte de paiement du prestataire n\'est pas encore activé',
    );
  }

  // Commission: unset => payments blocked (never invent a rate).
  const commissionBps = await getGlobalCommissionBps(supabase);
  const split = computeSplit(booking.total_amount_xof, commissionBps);

  // Idempotent replay: only return a payment belonging to this customer and
  // booking. An idempotency key reused across users/bookings is a conflict —
  // never leak the other payment's checkout details.
  const { data: existingByKey } = await supabase
    .from('payments')
    .select('id, status, amount_xof, payment_url, expires_at, payment_provider, customer_id, booking_id')
    .eq('idempotency_key', params.idempotencyKey)
    .maybeSingle();

  if (existingByKey) {
    if (
      existingByKey.customer_id !== params.userId ||
      existingByKey.booking_id !== params.bookingId
    ) {
      throw new ConflictError('Clé d\'idempotence déjà utilisée pour un autre paiement');
    }
    return {
      paymentId: existingByKey.id,
      status: existingByKey.status,
      amountXof: existingByKey.amount_xof,
      checkoutUrl: existingByKey.payment_url,
      expiresAt: existingByKey.expires_at,
      provider: existingByKey.payment_provider,
    };
  }

  // One active payment per booking: reuse a non-expired pending payment.
  const { data: activePayment } = await supabase
    .from('payments')
    .select('id, status, amount_xof, payment_url, expires_at, payment_provider')
    .eq('booking_id', params.bookingId)
    .in('status', ['created', 'pending'])
    .gte('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (activePayment) {
    return {
      paymentId: activePayment.id,
      status: activePayment.status,
      amountXof: activePayment.amount_xof,
      checkoutUrl: activePayment.payment_url,
      expiresAt: activePayment.expires_at,
      provider: activePayment.payment_provider,
    };
  }

  // Release any expired active attempt so the partial unique index allows a
  // fresh payment attempt for this booking.
  await supabase
    .from('payments')
    .update({
      status: 'failed',
      failed_at: new Date().toISOString(),
      failure_reason: 'expired',
    })
    .eq('booking_id', params.bookingId)
    .in('status', ['created', 'pending'])
    .lt('expires_at', new Date().toISOString());

  // Create the payment record with the server-computed snapshot.
  const { data: payment, error: insertError } = await supabase
    .from('payments')
    .insert({
      booking_id: booking.id,
      customer_id: booking.customer_id,
      provider_id: booking.provider_id,
      payment_method: params.paymentMethod ?? null,
      status: 'created',
      amount_xof: booking.total_amount_xof,
      currency: 'XOF',
      commission_bps_snapshot: commissionBps,
      commission_amount_xof: split.commissionAmountXof,
      provider_amount_xof: split.providerAmountXof,
      idempotency_key: params.idempotencyKey,
      metadata: {
        booking_number: booking.booking_number,
        provider_account: account.id,
      } satisfies Json,
    })
    .select('id')
    .single();

  if (insertError || !payment) {
    // A concurrent request may have created the active payment or used the
    // same idempotency key; return the winner instead of failing spuriously.
    if (insertError?.code === '23505') {
      const { data: racedByKey } = await supabase
        .from('payments')
        .select('id, status, amount_xof, payment_url, expires_at, payment_provider, customer_id, booking_id')
        .eq('idempotency_key', params.idempotencyKey)
        .maybeSingle();
      if (racedByKey) {
        if (
          racedByKey.customer_id !== params.userId ||
          racedByKey.booking_id !== params.bookingId
        ) {
          throw new ConflictError('Clé d\'idempotence déjà utilisée pour un autre paiement');
        }
        return {
          paymentId: racedByKey.id,
          status: racedByKey.status,
          amountXof: racedByKey.amount_xof,
          checkoutUrl: racedByKey.payment_url,
          expiresAt: racedByKey.expires_at,
          provider: racedByKey.payment_provider,
        };
      }
      const { data: racedActive } = await supabase
        .from('payments')
        .select('id, status, amount_xof, payment_url, expires_at, payment_provider')
        .eq('booking_id', params.bookingId)
        .in('status', ['created', 'pending'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (racedActive) {
        return {
          paymentId: racedActive.id,
          status: racedActive.status,
          amountXof: racedActive.amount_xof,
          checkoutUrl: racedActive.payment_url,
          expiresAt: racedActive.expires_at,
          provider: racedActive.payment_provider,
        };
      }
    }
    logger.error({ err: insertError }, 'Failed to create payment record');
    throw new InternalError('Échec de la création du paiement');
  }

  const provider = await resolveProvider(supabase);

  const { data: customerProfile } = await supabase
    .from('user_profiles')
    .select('first_name, last_name')
    .eq('user_id', booking.customer_id)
    .maybeSingle();

  const { data: customerUser } = await supabase
    .from('users')
    .select('email, phone')
    .eq('id', booking.customer_id)
    .maybeSingle();

  const expiryMinutes = await getPaymentExpiryMinutes(supabase);
  const expiresAt = new Date(Date.now() + expiryMinutes * 60_000).toISOString();

  let created;
  try {
    created = await provider.createPayment({
      amountXof: booking.total_amount_xof,
      currency: 'XOF',
      description: `Réservation ${booking.booking_number} — ${describeService(booking)}`,
      customerEmail: customerUser?.email,
      customerPhone: customerUser?.phone ?? undefined,
      customerName: customerProfile
        ? [customerProfile.first_name, customerProfile.last_name].filter(Boolean).join(' ')
        : undefined,
      paymentMethod: params.paymentMethod,
      metadata: {
        paymentId: payment.id,
        bookingId: booking.id,
        bookingNumber: booking.booking_number,
      },
      idempotencyKey: params.idempotencyKey,
    });
  } catch (err) {
    await supabase
      .from('payments')
      .update({
        status: 'failed',
        failed_at: new Date().toISOString(),
        failure_reason: err instanceof Error ? err.message : 'Provider error',
      })
      .eq('id', payment.id)
      .in('status', ['created']);
    throw new PaymentError('Échec de la création du paiement chez le fournisseur');
  }

  const { error: updateError } = await supabase
    .from('payments')
    .update({
      status: 'pending',
      payment_provider: provider.name,
      provider_reference: created.providerReference,
      payment_url: created.checkoutUrl ?? null,
      expires_at: created.expiresAt ?? expiresAt,
    })
    .eq('id', payment.id)
    .eq('status', 'created');

  if (updateError) {
    logger.error({ err: updateError, paymentId: payment.id }, 'Failed to finalize payment');
    throw new InternalError('Échec de la finalisation du paiement');
  }

  return {
    paymentId: payment.id,
    status: 'pending',
    amountXof: booking.total_amount_xof,
    checkoutUrl: created.checkoutUrl ?? null,
    expiresAt: created.expiresAt ?? expiresAt,
    provider: provider.name,
  };
}

function describeService(booking: {
  service: unknown;
}): string {
  const svc = Array.isArray(booking.service) ? booking.service[0] : booking.service;
  const title = (svc as { title_fr?: string } | null)?.title_fr;
  return title ? title.slice(0, 80) : 'Prestation Natch';
}

// ---------------------------------------------------------------------------
// Status query (client polling)
// ---------------------------------------------------------------------------

export interface PaymentDetail {
  id: string;
  bookingId: string;
  bookingNumber: string;
  status: string;
  amountXof: number;
  commissionAmountXof: number;
  providerAmountXof: number;
  refundedAmountXof: number;
  paymentUrl: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  failureReason: string | null;
  provider: string;
  createdAt: string;
}

export async function getPaymentDetail(
  supabase: AdminClient,
  params: { userId: string; isAdmin: boolean; paymentId: string },
): Promise<PaymentDetail> {
  const { data: payment, error } = await supabase
    .from('payments')
    .select(
      `id, booking_id, status, amount_xof, commission_amount_xof, provider_amount_xof,
       refunded_amount_xof, payment_url, expires_at, paid_at, failure_reason,
       payment_provider, created_at,
       booking:bookings ( booking_number, customer_id, provider_id )`,
    )
    .eq('id', params.paymentId)
    .maybeSingle();

  if (error || !payment) {
    throw new NotFoundError('Payment', params.paymentId);
  }

  const booking = Array.isArray(payment.booking) ? payment.booking[0] : payment.booking;
  if (!params.isAdmin) {
    let allowed = booking?.customer_id === params.userId;
    if (!allowed && booking?.provider_id) {
      const { data: providerProfile } = await supabase
        .from('provider_profiles')
        .select('id')
        .eq('id', booking.provider_id)
        .eq('user_id', params.userId)
        .maybeSingle();
      allowed = Boolean(providerProfile);
    }
    if (!allowed) {
      throw new AuthorizationError('Accès refusé à ce paiement');
    }
  }

  return {
    id: payment.id,
    bookingId: payment.booking_id,
    bookingNumber: booking?.booking_number ?? '',
    status: payment.status,
    amountXof: payment.amount_xof,
    commissionAmountXof: payment.commission_amount_xof,
    providerAmountXof: payment.provider_amount_xof,
    refundedAmountXof: payment.refunded_amount_xof,
    paymentUrl: payment.payment_url,
    expiresAt: payment.expires_at,
    paidAt: payment.paid_at,
    failureReason: payment.failure_reason,
    provider: payment.payment_provider,
    createdAt: payment.created_at,
  };
}

// ---------------------------------------------------------------------------
// Webhook handling (re-confirmation pattern)
// ---------------------------------------------------------------------------

export interface WebhookProcessingResult {
  received: boolean;
  processed: number;
  reason?: string;
}

export async function handleProviderWebhook(
  supabase: AdminClient,
  rawBody: string,
  headers: Record<string, string | string[] | undefined>,
): Promise<WebhookProcessingResult> {
  const provider = await resolveProvider(supabase);

  const verification = await provider.verifyWebhook(rawBody, headers);
  if (!verification.valid || !verification.event?.providerReference) {
    paymentWebhookEventsTotal.inc({ provider: provider.name, result: 'rejected' });
    logger.warn({ reason: verification.reason }, 'Rejected payment webhook');
    throw new ValidationError('Webhook rejété', { reason: verification.reason });
  }

  const reference = verification.event.providerReference;

  const { data: payment } = await supabase
    .from('payments')
    .select('id, status, booking_id, customer_id, provider_id, amount_xof, commission_bps_snapshot')
    .eq('provider_reference', reference)
    .maybeSingle();

  if (!payment) {
    paymentWebhookEventsTotal.inc({ provider: provider.name, result: 'unknown_reference' });
    logger.warn({ reference }, 'Webhook for unknown payment reference');
    return { received: true, processed: 0, reason: 'unknown_reference' };
  }

  // NEVER trust the webhook payload: re-confirm with the provider API.
  let statusResult;
  try {
    statusResult = await provider.getPaymentStatus(reference);
  } catch (error) {
    paymentWebhookEventsTotal.inc({ provider: provider.name, result: 'error' });
    logger.error(
      {
        paymentId: payment.id,
        errorName: error instanceof Error ? error.name : 'ProviderError',
      },
      'Payment webhook re-confirmation failed',
    );
    throw error;
  }

  switch (statusResult.status) {
    case 'succeeded':
      await applyPaymentSucceeded(supabase, payment, {
        providerTransactionId: statusResult.providerTransactionId,
        amountXof: statusResult.amountXof,
        paidAt: statusResult.paidAt,
        source: 'webhook',
      });
      paymentWebhookEventsTotal.inc({ provider: provider.name, result: 'processed' });
      return { received: true, processed: 1 };
    case 'failed':
    case 'cancelled':
      await applyPaymentFailed(supabase, payment, {
        reason: statusResult.status === 'cancelled' ? 'cancelled' : 'failed',
        source: 'webhook',
      });
      paymentWebhookEventsTotal.inc({ provider: provider.name, result: 'processed' });
      return { received: true, processed: 1 };
    default:
      paymentWebhookEventsTotal.inc({ provider: provider.name, result: 'pending' });
      return { received: true, processed: 0, reason: 'status_not_terminal' };
  }
}

/**
 * Idempotent application of a succeeded payment.
 * Conditional updates + idempotent ledger keys make replays safe.
 */
export async function applyPaymentSucceeded(
  supabase: AdminClient,
  payment: {
    id: string;
    status: string;
    booking_id: string;
    customer_id: string;
    provider_id: string;
    amount_xof: number;
    commission_bps_snapshot: number | null;
  },
  providerInfo: {
    providerTransactionId?: string;
    amountXof?: number;
    paidAt?: string;
    source: string;
  },
): Promise<boolean> {
  if (['succeeded', 'refunded', 'partially_refunded'].includes(payment.status)) {
    return false; // already applied
  }

  // Never accept a provider confirmation for a different amount than the
  // server-side payment snapshot.
  if (
    providerInfo.amountXof !== undefined &&
    providerInfo.amountXof !== null &&
    providerInfo.amountXof !== payment.amount_xof
  ) {
    logger.error(
      { paymentId: payment.id, expected: payment.amount_xof, reported: providerInfo.amountXof },
      'Provider reported mismatched payment amount',
    );
    throw new PaymentError('Montant confirmé par le fournisseur incohérent');
  }

  // 1. Confirm the booking first (accepted -> confirmed). If the booking is
  // no longer awaitable (cancelled, pending, ...), do not capture the payment.
  const { data: confirmedBooking, error: bookingError } = await supabase
    .from('bookings')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
    .eq('id', payment.booking_id)
    .eq('status', 'accepted')
    .select('id');

  if (bookingError) {
    throw new InternalError('Échec de la confirmation de la réservation');
  }

  const bookingTransitioned = Boolean(confirmedBooking && confirmedBooking.length > 0);
  if (!bookingTransitioned) {
    const { data: currentBooking } = await supabase
      .from('bookings')
      .select('status')
      .eq('id', payment.booking_id)
      .maybeSingle();
    if (currentBooking?.status !== 'confirmed') {
      throw new ConflictError('La réservation n\'est plus en attente de paiement');
    }
  }

  // 2. Flip payment status (conditional — only the first writer wins).
  const { data: updated, error: updateError } = await supabase
    .from('payments')
    .update({
      status: 'succeeded',
      paid_at: providerInfo.paidAt ?? new Date().toISOString(),
      provider_transaction_id: providerInfo.providerTransactionId ?? null,
      failure_reason: null,
    })
    .eq('id', payment.id)
    .in('status', ['created', 'pending'])
    .select('id');

  if (updateError) {
    throw new InternalError('Échec de la mise à jour du paiement');
  }

  const paymentTransitioned = Boolean(updated && updated.length > 0);
  if (!paymentTransitioned) {
    const { data: currentPayment } = await supabase
      .from('payments')
      .select('status')
      .eq('id', payment.id)
      .maybeSingle();
    if (
      !currentPayment ||
      !['succeeded', 'partially_refunded', 'refunded'].includes(currentPayment.status)
    ) {
      throw new ConflictError('Le paiement a déjà été modifié');
    }
  }

  if (!paymentTransitioned && !bookingTransitioned) {
    return false; // concurrent writer already applied everything
  }

  // 3. Ledger capture (idempotency keys prevent duplicates on replay/retry).
  const bps = payment.commission_bps_snapshot ?? 0;
  const { data: paymentRow } = await supabase
    .from('payments')
    .select('commission_amount_xof, provider_amount_xof')
    .eq('id', payment.id)
    .single();

  await recordPaymentCapture(supabase, {
    paymentId: payment.id,
    bookingId: payment.booking_id,
    providerId: payment.provider_id,
    customerId: payment.customer_id,
    grossXof: payment.amount_xof,
    commissionXof: paymentRow?.commission_amount_xof ?? 0,
    providerShareXof: paymentRow?.provider_amount_xof ?? 0,
    commissionBps: bps,
  });

  if (bookingTransitioned) {
    await supabase.from('booking_status_history').insert({
      booking_id: payment.booking_id,
      from_status: 'accepted',
      to_status: 'confirmed',
      changed_by_role: 'system',
      reason: `Paiement confirmé (${providerInfo.source})`,
    });
  }

  // 4. Notifications (best effort, only for the transitioning writer).
  if (paymentTransitioned) {
    const { data: booking } = await supabase
      .from('bookings')
      .select('booking_number, provider_profile:provider_profiles!bookings_provider_id_fkey ( user_id )')
      .eq('id', payment.booking_id)
      .maybeSingle();

    await createNotification(supabase, {
      userId: payment.customer_id,
      type: 'payment_succeeded',
      titleFr: 'Paiement confirmé',
      bodyFr: `Votre paiement pour la réservation ${booking?.booking_number ?? ''} est confirmé.`,
      data: { payment_id: payment.id, booking_id: payment.booking_id },
    });

    const providerUser = extractUserId(booking?.provider_profile);
    if (providerUser) {
      await createNotification(supabase, {
        userId: providerUser,
        type: 'booking_confirmed',
        titleFr: 'Réservation payée',
        bodyFr: `La réservation ${booking?.booking_number ?? ''} a été payée.`,
        data: { payment_id: payment.id, booking_id: payment.booking_id },
      });
    }
  }

  logger.info({ paymentId: payment.id, source: providerInfo.source }, 'Payment succeeded');
  return true;
}

export async function applyPaymentFailed(
  supabase: AdminClient,
  payment: { id: string; status: string; booking_id: string; customer_id: string },
  info: { reason: string; source: string },
): Promise<boolean> {
  if (['succeeded', 'refunded', 'partially_refunded', 'failed'].includes(payment.status)) {
    return false;
  }

  const { data: updated, error } = await supabase
    .from('payments')
    .update({
      status: 'failed',
      failed_at: new Date().toISOString(),
      failure_reason: info.reason,
    })
    .eq('id', payment.id)
    .in('status', ['created', 'pending'])
    .select('id');

  if (error) {
    throw new InternalError('Échec de la mise à jour du paiement');
  }
  if (!updated || updated.length === 0) {
    return false;
  }

  // The booking stays "accepted": the customer may retry payment until the
  // expiry sweep cancels it. Notify the customer.
  await createNotification(supabase, {
    userId: payment.customer_id,
    type: 'payment_failed',
    titleFr: 'Paiement échoué',
    bodyFr:
      'Le paiement a échoué. Vous pouvez réessayer tant que la réservation est en attente de paiement.',
    data: { payment_id: payment.id, booking_id: payment.booking_id, reason: info.reason },
  });

  logger.warn({ paymentId: payment.id, reason: info.reason }, 'Payment failed');
  return true;
}

function extractUserId(value: unknown): string | null {
  if (!value) return null;
  const row = Array.isArray(value) ? value[0] : value;
  const userId = (row as { user_id?: string } | null)?.user_id;
  return userId ?? null;
}

// ---------------------------------------------------------------------------
// Reconciliation / sync
// ---------------------------------------------------------------------------

/**
 * Re-confirm a non-terminal payment with the provider and apply the result.
 * Used by the admin console and by the expiry sweep. Safe to call repeatedly.
 */
export async function syncPaymentStatus(
  supabase: AdminClient,
  paymentId: string,
): Promise<{ status: string; applied: boolean }> {
  const { data: payment } = await supabase
    .from('payments')
    .select('id, status, booking_id, customer_id, provider_id, amount_xof, commission_bps_snapshot, provider_reference')
    .eq('id', paymentId)
    .maybeSingle();

  if (!payment) {
    throw new NotFoundError('Payment', paymentId);
  }
  if (!['created', 'pending'].includes(payment.status)) {
    return { status: payment.status, applied: false };
  }
  if (!payment.provider_reference) {
    return { status: payment.status, applied: false };
  }

  const provider = await resolveProvider(supabase);
  const statusResult = await provider.getPaymentStatus(payment.provider_reference);

  if (statusResult.status === 'succeeded') {
    const applied = await applyPaymentSucceeded(supabase, payment, {
      providerTransactionId: statusResult.providerTransactionId,
      amountXof: statusResult.amountXof,
      paidAt: statusResult.paidAt,
      source: 'sync',
    });
    return { status: applied ? 'succeeded' : payment.status, applied };
  }
  if (statusResult.status === 'failed' || statusResult.status === 'cancelled') {
    const applied = await applyPaymentFailed(supabase, payment, {
      reason: statusResult.status,
      source: 'sync',
    });
    return { status: applied ? 'failed' : payment.status, applied };
  }
  return { status: payment.status, applied: false };
}

/**
 * Expire accepted bookings whose payment window has elapsed.
 * No money moved, so no ledger entries — only status + notification.
 */
export async function expireStaleBookings(supabase: AdminClient): Promise<number> {
  const { data: stale, error } = await supabase
    .from('bookings')
    .select('id, booking_number, customer_id, payment_expires_at')
    .eq('status', 'accepted')
    .lt('payment_expires_at', new Date().toISOString())
    .limit(100);

  if (error) {
    throw new InternalError('Failed to sweep expired bookings');
  }
  if (!stale || stale.length === 0) return 0;

  let expired = 0;
  for (const booking of stale) {
    const { data: updated } = await supabase
      .from('bookings')
      .update({
        status: 'cancelled',
        cancelled_at: new Date().toISOString(),
        cancellation_reason: 'Délai de paiement dépassé',
      })
      .eq('id', booking.id)
      .eq('status', 'accepted')
      .select('id');

    if (updated && updated.length > 0) {
      expired += 1;
      await supabase.from('booking_status_history').insert({
        booking_id: booking.id,
        from_status: 'accepted',
        to_status: 'cancelled',
        changed_by_role: 'system',
        reason: 'Délai de paiement dépassé',
      });
      await createNotification(supabase, {
        userId: booking.customer_id,
        type: 'booking_cancelled',
        titleFr: 'Réservation annulée',
        bodyFr: `La réservation ${booking.booking_number} a été annulée : délai de paiement dépassé.`,
        data: { booking_id: booking.id },
      });
    }
  }
  return expired;
}

// ---------------------------------------------------------------------------
// Refunds
// ---------------------------------------------------------------------------

export interface RefundResultDto {
  refundId: string;
  status: string;
  amountXof: number;
  manualProcessingRequired: boolean;
  message: string;
}

export async function requestRefund(
  supabase: AdminClient,
  params: {
    userId: string;
    isAdmin: boolean;
    paymentId: string;
    amountXof?: number;
    reason: 'customer_request' | 'provider_cancelled' | 'admin_action' | 'dispute_resolution' | 'payment_failure';
  },
): Promise<RefundResultDto> {
  const { data: payment } = await supabase
    .from('payments')
    .select('id, status, amount_xof, refunded_amount_xof, booking_id, customer_id, provider_id, commission_bps_snapshot, provider_reference')
    .eq('id', params.paymentId)
    .maybeSingle();

  if (!payment) {
    throw new NotFoundError('Payment', params.paymentId);
  }

  // Authorization: the payment's customer, its provider, or an admin.
  let isCustomer = false;
  let isProvider = false;
  if (!params.isAdmin) {
    isCustomer = payment.customer_id === params.userId;
    if (!isCustomer) {
      const { data: providerProfile } = await supabase
        .from('provider_profiles')
        .select('user_id')
        .eq('id', payment.provider_id)
        .maybeSingle();
      isProvider = providerProfile?.user_id === params.userId;
    }
    if (!isCustomer && !isProvider) {
      throw new AuthorizationError("Vous n'êtes pas autorisé à rembourser ce paiement");
    }
    // Non-admin callers cannot choose arbitrary refund reasons.
    if (isCustomer && params.reason !== 'customer_request') {
      throw new AuthorizationError('Motif de remboursement non autorisé');
    }
    if (isProvider && params.reason !== 'provider_cancelled') {
      throw new AuthorizationError('Motif de remboursement non autorisé');
    }
  }

  if (!['succeeded', 'partially_refunded'].includes(payment.status)) {
    throw new ConflictError('Seuls les paiements aboutis peuvent être remboursés');
  }

  const remaining = payment.amount_xof - payment.refunded_amount_xof;
  const amount = params.amountXof ?? remaining;
  if (!Number.isInteger(amount) || amount <= 0 || amount > remaining) {
    throw new ValidationError('Montant de remboursement invalide');
  }
  if (!params.isAdmin && amount !== remaining) {
    throw new ValidationError(
      'Seul un administrateur peut demander un remboursement partiel',
    );
  }

  // Create the refund record (idempotent by key).
  const idempotencyKey = `refund_req:${payment.id}:${amount}:${params.reason}`;
  const { data: existingRefund } = await supabase
    .from('refunds')
    .select('id, status, amount_xof')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existingRefund) {
    return {
      refundId: existingRefund.id,
      status: existingRefund.status,
      amountXof: existingRefund.amount_xof,
      manualProcessingRequired: ['pending', 'processing'].includes(existingRefund.status),
      message:
        existingRefund.status === 'pending'
          ? 'Remboursement en attente de traitement manuel'
          : 'Remboursement déjà enregistré',
    };
  }

  // Reserve the refund: at most one pending/processing refund per payment
  // (also enforced by a partial unique index).
  const { data: activeRefund } = await supabase
    .from('refunds')
    .select('id, status, amount_xof')
    .eq('payment_id', payment.id)
    .in('status', ['pending', 'processing'])
    .maybeSingle();
  if (activeRefund) {
    throw new ConflictError('Un remboursement est déjà en attente de traitement pour ce paiement');
  }

  const { data: refund, error: refundError } = await supabase
    .from('refunds')
    .insert({
      payment_id: payment.id,
      booking_id: payment.booking_id,
      amount_xof: amount,
      reason: params.reason,
      status: 'pending',
      requested_by: params.isAdmin ? params.userId : null,
      idempotency_key: idempotencyKey,
    })
    .select('id, status, amount_xof')
    .single();

  if (refundError || !refund) {
    if (refundError?.code === '23505') {
      // Either the same request raced (return it) or another active refund won.
      const { data: sameKey } = await supabase
        .from('refunds')
        .select('id, status, amount_xof')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (sameKey) {
        return {
          refundId: sameKey.id,
          status: sameKey.status,
          amountXof: sameKey.amount_xof,
          manualProcessingRequired: ['pending', 'processing'].includes(sameKey.status),
          message: 'Remboursement déjà enregistré',
        };
      }
      throw new ConflictError('Un remboursement est déjà en attente de traitement pour ce paiement');
    }
    logger.error({ err: refundError }, 'Failed to create refund record');
    throw new InternalError('Échec de la création du remboursement');
  }

  // Try the provider API (automated only when the capability is verified).
  const providerName = payment.provider_reference
    ? await getPaymentProviderName(supabase)
    : 'paydunya';
  const provider = getPaymentProvider(providerName);

  if (provider?.capabilities.refunds && payment.provider_reference) {
    try {
      const result = await provider.refund({
        providerReference: payment.provider_reference,
        amountXof: amount,
        reason: params.reason,
        idempotencyKey: `refund:${refund.id}`,
      });
      if (result.supported && result.success) {
        await finalizeRefund(supabase, {
          refundId: refund.id,
          payment,
          amount,
          providerReference: result.providerReference,
        });
        return {
          refundId: refund.id,
          status: 'succeeded',
          amountXof: amount,
          manualProcessingRequired: false,
          message: 'Remboursement exécuté',
        };
      }
    } catch (err) {
      logger.error({ err, refundId: refund.id }, 'Automated refund failed');
    }
  }

  // Manual path: refund stays pending until an administrator confirms it was
  // executed in the provider's merchant dashboard (audited action).
  return {
    refundId: refund.id,
    status: 'pending',
    amountXof: amount,
    manualProcessingRequired: true,
    message:
      'Remboursement enregistré. Traitement manuel requis chez le fournisseur de paiement ; un administrateur confirmera l\'exécution.',
  };
}

/**
 * Finalize a refund after the money has actually moved (automated success or
 * audited manual confirmation). Idempotent via ledger keys.
 */
async function finalizeRefund(
  supabase: AdminClient,
  params: {
    refundId: string;
    payment: {
      id: string;
      amount_xof: number;
      refunded_amount_xof: number;
      booking_id: string;
      customer_id: string;
      provider_id: string;
      commission_bps_snapshot: number | null;
    };
    amount: number;
    providerReference?: string;
  },
): Promise<void> {
  const { data: updatedRefund } = await supabase
    .from('refunds')
    .update({
      status: 'succeeded',
      provider_reference: params.providerReference ?? null,
    })
    .eq('id', params.refundId)
    .eq('status', 'pending')
    .select('id');

  if (!updatedRefund || updatedRefund.length === 0) {
    return; // already finalized
  }

  // Optimistically update the payment's refunded total using the freshest
  // row so concurrent/stale refunds can never overwrite each other.
  interface LatestPaymentRow {
    amount_xof: number;
    refunded_amount_xof: number;
    status: string;
    commission_bps_snapshot: number | null;
    booking_id: string;
    customer_id: string;
    provider_id: string;
  }
  let latest: LatestPaymentRow | null = null;
  let newRefundedTotal = 0;
  let paymentStatus = 'partially_refunded';
  let updatedPayment = false;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { data: current, error: fetchError } = await supabase
      .from('payments')
      .select('amount_xof, refunded_amount_xof, status, commission_bps_snapshot, booking_id, customer_id, provider_id')
      .eq('id', params.payment.id)
      .maybeSingle();
    if (fetchError || !current) {
      throw new InternalError('Paiement introuvable pour le remboursement');
    }
    latest = current as LatestPaymentRow;
    newRefundedTotal = latest.refunded_amount_xof + params.amount;
    if (newRefundedTotal > latest.amount_xof) {
      throw new ConflictError('Le montant remboursé dépasse le paiement');
    }
    paymentStatus =
      newRefundedTotal >= latest.amount_xof ? 'refunded' : 'partially_refunded';

    const { data: updatedPaymentRow, error: paymentUpdateError } = await supabase
      .from('payments')
      .update({
        refunded_amount_xof: newRefundedTotal,
        status: paymentStatus,
      })
      .eq('id', params.payment.id)
      .eq('refunded_amount_xof', latest.refunded_amount_xof)
      .select('id');

    if (paymentUpdateError) {
      throw new InternalError('Échec de la mise à jour du paiement');
    }
    if (updatedPaymentRow && updatedPaymentRow.length > 0) {
      updatedPayment = true;
      break;
    }
  }

  if (!updatedPayment || !latest) {
    throw new ConflictError('Le paiement a été modifié concurremment; réessayez');
  }

  const split = computeRefundSplit(
    params.amount,
    latest.amount_xof,
    latest.commission_bps_snapshot,
  );

  // Balanced ledger entries (idempotent).
  await recordRefund(supabase, {
    refundId: params.refundId,
    paymentId: params.payment.id,
    bookingId: latest.booking_id,
    providerId: latest.provider_id,
    customerId: latest.customer_id,
    refundXof: params.amount,
    commissionShareXof: split.commissionAmountXof,
    providerShareXof: split.providerAmountXof,
  });

  // Full refund => booking becomes refunded (unless already terminal).
  if (paymentStatus === 'refunded') {
    const { data: bookingBefore } = await supabase
      .from('bookings')
      .select('status')
      .eq('id', latest.booking_id)
      .maybeSingle();
    const fromStatus = bookingBefore?.status as string | undefined;

    if (fromStatus && fromStatus !== 'refunded') {
      const { data: updatedBooking } = await supabase
        .from('bookings')
        .update({ status: 'refunded' })
        .eq('id', latest.booking_id)
        .eq('status', fromStatus)
        .select('id');

      if (updatedBooking && updatedBooking.length > 0) {
        await supabase.from('booking_status_history').insert({
          booking_id: latest.booking_id,
          from_status: fromStatus,
          to_status: 'refunded',
          changed_by_role: 'system',
          reason: 'Remboursement intégral',
        });
      }
    }
  }

  await createNotification(supabase, {
    userId: latest.customer_id,
    type: 'refund_succeeded',
    titleFr: 'Remboursement effectué',
    bodyFr: `Un remboursement de ${params.amount.toLocaleString('fr-SN')} FCFA a été effectué.`,
    data: { refund_id: params.refundId, payment_id: params.payment.id },
  });
}

/** Admin-only: confirm a manually executed refund (audited by the caller). */
export async function confirmRefundManually(
  supabase: AdminClient,
  params: { refundId: string; providerReference?: string },
): Promise<void> {
  const { data: refund } = await supabase
    .from('refunds')
    .select('id, status, amount_xof, payment:payments ( id, amount_xof, refunded_amount_xof, booking_id, customer_id, provider_id, commission_bps_snapshot )')
    .eq('id', params.refundId)
    .maybeSingle();

  if (!refund) {
    throw new NotFoundError('Refund', params.refundId);
  }
  if (refund.status !== 'pending') {
    throw new ConflictError('Ce remboursement a déjà été traité');
  }

  const paymentRow = Array.isArray(refund.payment) ? refund.payment[0] : refund.payment;
  if (!paymentRow) {
    throw new InternalError('Paiement introuvable pour ce remboursement');
  }

  await finalizeRefund(supabase, {
    refundId: refund.id,
    payment: paymentRow as {
      id: string;
      amount_xof: number;
      refunded_amount_xof: number;
      booking_id: string;
      customer_id: string;
      provider_id: string;
      commission_bps_snapshot: number | null;
    },
    amount: refund.amount_xof,
    providerReference: params.providerReference,
  });
}

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

export interface PayoutRequestInput {
  userId: string;
  amountXof: number;
  idempotencyKey: string;
}

export async function requestPayout(
  supabase: AdminClient,
  input: PayoutRequestInput,
): Promise<{ payoutId: string; status: string; amountXof: number; manualProcessingRequired: boolean; message: string }> {
  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('id, user_id, verification_status, payment_account:provider_payment_accounts ( account_status, external_account_id, payment_provider )')
    .eq('user_id', input.userId)
    .maybeSingle();

  if (!providerProfile) {
    throw new NotFoundError('Provider profile');
  }
  if (providerProfile.verification_status !== 'verified') {
    throw new ConflictError('Seuls les prestataires vérifiés peuvent demander un décaissement');
  }

  const account = Array.isArray(providerProfile.payment_account)
    ? providerProfile.payment_account[0]
    : providerProfile.payment_account;
  if (!account || account.account_status !== 'ready') {
    throw new ConflictError('Votre compte de paiement n\'est pas encore activé');
  }

  if (!Number.isInteger(input.amountXof) || input.amountXof <= 0) {
    throw new ValidationError('Montant invalide');
  }

  const minPayout = await getMinPayoutAmountXof(supabase);
  if (input.amountXof < minPayout) {
    throw new ValidationError(
      `Le montant minimum de décaissement est de ${minPayout.toLocaleString('fr-SN')} FCFA`,
    );
  }

  // Atomic allocation + idempotency + balance check in one transaction
  // (serialized per provider with an advisory lock in SQL).
  const { data: rpcData, error: rpcError } = await supabase.rpc('create_payout_request', {
    p_provider_id: providerProfile.id,
    p_amount_xof: input.amountXof,
    p_idempotency_key: input.idempotencyKey,
    p_payment_provider: account.payment_provider ?? 'paydunya',
    p_requested_by: input.userId,
  });

  if (rpcError) {
    const message = rpcError.message ?? '';
    if (message.includes('INSUFFICIENT_BALANCE')) {
      const balance = await getProviderBalance(supabase, providerProfile.id);
      throw new ConflictError(
        `Solde disponible insuffisant (${balance.available_xof.toLocaleString('fr-SN')} FCFA)`,
      );
    }
    if (message.includes('PAYOUT_EXCEEDS_AVAILABLE')) {
      throw new ConflictError(
        'Le montant demandé dépasse le total décaissable de vos paiements confirmés',
      );
    }
    if (message.includes('INVALID_PAYOUT_AMOUNT')) {
      throw new ValidationError('Montant invalide');
    }
    logger.error({ err: rpcError }, 'Failed to create payout');
    throw new InternalError('Échec de la création du décaissement');
  }

  const payoutRow = (Array.isArray(rpcData) ? rpcData[0] : rpcData) as
    | { payout_id: string; status: string; amount_xof: number; created: boolean }
    | undefined;
  if (!payoutRow) {
    throw new InternalError('Échec de la création du décaissement');
  }

  if (!payoutRow.created) {
    return {
      payoutId: payoutRow.payout_id,
      status: payoutRow.status,
      amountXof: payoutRow.amount_xof,
      manualProcessingRequired: ['pending', 'processing'].includes(payoutRow.status),
      message: 'Demande de décaissement déjà enregistrée',
    };
  }

  const payout = {
    id: payoutRow.payout_id,
    status: payoutRow.status,
    amount_xof: payoutRow.amount_xof,
  };

  // Try automated disbursement (only when the capability is verified).
  const provider = getPaymentProvider(account.payment_provider ?? 'paydunya');
  if (provider?.capabilities.payouts && account.external_account_id) {
    try {
      const result = await provider.createPayout({
        providerAccountId: account.external_account_id,
        amountXof: input.amountXof,
        currency: 'XOF',
        idempotencyKey: `payout:${payout.id}`,
      });
      if (result.supported && result.success && result.status === 'paid') {
        await finalizePayoutSettled(supabase, {
          payoutId: payout.id,
          providerId: providerProfile.id,
          providerUserId: providerProfile.user_id,
          amountXof: input.amountXof,
          providerReference: result.providerReference,
        });
        return {
          payoutId: payout.id,
          status: 'paid',
          amountXof: input.amountXof,
          manualProcessingRequired: false,
          message: 'Décaissement effectué',
        };
      }
      if (result.supported && result.success) {
        await supabase
          .from('payouts')
          .update({ status: 'processing', provider_reference: result.providerReference ?? null, initiated_at: new Date().toISOString() })
          .eq('id', payout.id);
      }
    } catch (err) {
      logger.error({ err, payoutId: payout.id }, 'Automated payout failed');
    }
  }

  await createNotification(supabase, {
    userId: input.userId,
    type: 'payout_initiated',
    titleFr: 'Demande de décaissement enregistrée',
    bodyFr: `Votre demande de ${input.amountXof.toLocaleString('fr-SN')} FCFA est en traitement.`,
    data: { payout_id: payout.id },
  });

  return {
    payoutId: payout.id,
    status: 'pending',
    amountXof: input.amountXof,
    manualProcessingRequired: true,
    message:
      'Demande enregistrée. Le décaissement est exécuté manuellement via le console marchand du fournisseur de paiement, puis confirmé par un administrateur (action auditée).',
  };
}

async function finalizePayoutSettled(
  supabase: AdminClient,
  params: {
    payoutId: string;
    providerId: string;
    providerUserId: string;
    amountXof: number;
    providerReference?: string;
  },
): Promise<void> {
  const { data: updated } = await supabase
    .from('payouts')
    .update({
      status: 'paid',
      settled_at: new Date().toISOString(),
      provider_reference: params.providerReference ?? null,
    })
    .eq('id', params.payoutId)
    .in('status', ['pending', 'processing'])
    .select('id');

  if (!updated || updated.length === 0) {
    return; // already settled
  }

  await recordPayoutSettled(supabase, {
    payoutId: params.payoutId,
    providerId: params.providerId,
    amountXof: params.amountXof,
    providerReference: params.providerReference,
  });

  await createNotification(supabase, {
    userId: params.providerUserId,
    type: 'payout_settled',
    titleFr: 'Décaissement effectué',
    bodyFr: `Un décaissement de ${params.amountXof.toLocaleString('fr-SN')} FCFA a été confirmé.`,
    data: { payout_id: params.payoutId },
  });
}

/**
 * Admin-only: confirm a payout was settled in the provider's merchant
 * dashboard. The caller MUST write an audit log entry. Never called for
 * payments the provider has not actually settled.
 */
export async function confirmPayoutSettledByAdmin(
  supabase: AdminClient,
  params: { payoutId: string; providerReference?: string },
): Promise<void> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('id, status, amount_xof, provider_id')
    .eq('id', params.payoutId)
    .maybeSingle();

  if (!payout) {
    throw new NotFoundError('Payout', params.payoutId);
  }
  if (!['pending', 'processing'].includes(payout.status)) {
    throw new ConflictError('Ce décaissement a déjà un statut final');
  }

  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('user_id')
    .eq('id', payout.provider_id)
    .maybeSingle();

  await finalizePayoutSettled(supabase, {
    payoutId: payout.id,
    providerId: payout.provider_id,
    providerUserId: providerProfile?.user_id ?? payout.provider_id,
    amountXof: payout.amount_xof,
    providerReference: params.providerReference,
  });
}

/** Admin-only: mark a payout as failed (frees the provider's available balance). */
export async function markPayoutFailedByAdmin(
  supabase: AdminClient,
  params: { payoutId: string; reason: string },
): Promise<void> {
  const { data: payout } = await supabase
    .from('payouts')
    .select('id, status, provider_id')
    .eq('id', params.payoutId)
    .maybeSingle();

  if (!payout) {
    throw new NotFoundError('Payout', params.payoutId);
  }
  if (['paid', 'failed'].includes(payout.status)) {
    throw new ConflictError('Ce décaissement a déjà un statut final');
  }

  const { data: failedRows, error: failError } = await supabase
    .from('payouts')
    .update({ status: 'failed', failure_reason: params.reason })
    .eq('id', params.payoutId)
    .in('status', ['pending', 'processing'])
    .select('id');

  if (failError) {
    throw new InternalError('Échec de la mise à jour du décaissement');
  }
  if (!failedRows || failedRows.length === 0) {
    throw new ConflictError('Ce décaissement a déjà un statut final');
  }

  const { data: failedProviderProfile } = await supabase
    .from('provider_profiles')
    .select('user_id')
    .eq('id', payout.provider_id)
    .maybeSingle();

  await createNotification(supabase, {
    userId: failedProviderProfile?.user_id ?? payout.provider_id,
    type: 'payout_failed',
    titleFr: 'Décaissement échoué',
    bodyFr: `Un décaissement a échoué : ${params.reason}. Le montant reste disponible.`,
    data: { payout_id: params.payoutId },
  });
}

// ---------------------------------------------------------------------------
// Provider earnings & payout history
// ---------------------------------------------------------------------------

export async function getProviderEarnings(
  supabase: AdminClient,
  providerUserId: string,
) {
  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', providerUserId)
    .maybeSingle();

  if (!providerProfile) {
    throw new NotFoundError('Provider profile');
  }

  const balance = await getProviderBalance(supabase, providerProfile.id);

  // Gross/commission/net for succeeded payments (all time).
  const { data: payments } = await supabase
    .from('payments')
    .select('amount_xof, commission_amount_xof, provider_amount_xof, refunded_amount_xof, status, created_at')
    .eq('provider_id', providerProfile.id)
    .in('status', ['succeeded', 'partially_refunded', 'refunded']);

  let gross = 0;
  let commission = 0;
  let net = 0;
  let refunded = 0;
  for (const p of payments ?? []) {
    gross += p.amount_xof;
    commission += p.commission_amount_xof;
    net += p.provider_amount_xof;
    refunded += p.refunded_amount_xof;
  }

  return {
    balance,
    totals: {
      grossXof: gross,
      commissionXof: commission,
      netXof: net,
      refundedXof: refunded,
    },
    paymentCount: payments?.length ?? 0,
  };
}

export async function listProviderPayouts(
  supabase: AdminClient,
  providerUserId: string,
  params: { cursor?: string; limit?: number } = {},
) {
  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', providerUserId)
    .maybeSingle();

  if (!providerProfile) {
    throw new NotFoundError('Provider profile');
  }

  const limit = Math.min(params.limit ?? 20, 50);
  let query = supabase
    .from('payouts')
    .select('id, amount_xof, status, payment_provider, provider_reference, failure_reason, requested_at, initiated_at, settled_at')
    .eq('provider_id', providerProfile.id)
    .order('requested_at', { ascending: false })
    .limit(limit + 1);

  if (params.cursor) {
    query = query.lt('requested_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list payouts');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items,
    meta: {
      pagination: {
        cursor: hasMore ? items[items.length - 1]?.requested_at ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}