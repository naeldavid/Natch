/**
 * Bookings module — the complete, server-validated booking lifecycle.
 *
 * Lifecycle:
 *   pending ──provider accepts──► accepted ──payment confirmed──► confirmed
 *     │                                │                              │
 *     │provider rejects                │customer/provider cancels     │provider starts
 *     ▼                                │or payment expires            ▼
 *   rejected                           ▼                        in_progress
 *   cancelled ◄──customer/provider cancels (per rules)              │provider completes
 *                                                                    ▼
 *                                                              completed
 *
 *   confirmed/in_progress ──► disputed ──admin resolution──► refunded | completed | cancelled
 *
 * Every transition is validated here (never by the client), recorded in
 * booking_status_history and announced via notifications. Pricing always
 * comes from the create_booking_with_capacity_check RPC (server-side catalog
 * prices), never from client input.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { createNotification } from '../notifications/service.js';
import {
  getCancellationWindowHours,
  getMaxBookingAdvanceDays,
  getPaymentExpiryMinutes,
} from '../platform/config-service.js';
import { requestRefund } from '../payments/service.js';

type AdminClient = SupabaseClient<Database>;

export const BOOKING_STATUSES = [
  'pending',
  'accepted',
  'rejected',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
  'refunded',
  'disputed',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

export interface CreateBookingInput {
  serviceId: string;
  scheduledStart: string; // ISO timestamptz
  packageIds?: string[];
  addOnIds?: string[];
  address?: {
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    region?: string;
    latitude?: number;
    longitude?: number;
    recipientName?: string;
    phone?: string;
  };
  customerNotes?: string;
  idempotencyKey: string;
}

export async function createBooking(
  supabase: AdminClient,
  customerId: string,
  input: CreateBookingInput,
) {
  const maxAdvanceDays = await getMaxBookingAdvanceDays(supabase);
  const startsAt = new Date(input.scheduledStart);

  if (Number.isNaN(startsAt.getTime())) {
    throw new ValidationError('Date de réservation invalide');
  }
  if (startsAt.getTime() <= Date.now()) {
    throw new ValidationError('La réservation doit être dans le futur');
  }
  const maxDate = Date.now() + maxAdvanceDays * 24 * 3600 * 1000;
  if (startsAt.getTime() > maxDate) {
    throw new ValidationError(
      `Les réservations sont possibles jusqu'à ${maxAdvanceDays} jours à l'avance`,
    );
  }

  // Verify the customer exists and is active (RLS-safe explicit check).
  const { data: customer } = await supabase
    .from('users')
    .select('id, is_active, deleted_at')
    .eq('id', customerId)
    .maybeSingle();

  if (!customer || !customer.is_active || customer.deleted_at) {
    throw new AuthorizationError('Compte inactif');
  }

  const { data: bookingId, error } = await supabase.rpc('create_booking_with_capacity_check', {
    p_service_id: input.serviceId,
    p_customer_id: customerId,
    p_scheduled_start: startsAt.toISOString(),
    p_package_ids: input.packageIds ?? [],
    p_add_on_ids: input.addOnIds ?? [],
    p_address_snapshot: (input.address as never) ?? undefined,
    p_customer_notes: input.customerNotes ?? undefined,
    p_idempotency_key: input.idempotencyKey,
  });

  if (error) {
    const message = error.message ?? '';
    if (message.includes('SLOT_UNAVAILABLE')) {
      throw new ConflictError("Ce créneau vient d'être réservé. Veuillez en choisir un autre.");
    }
    if (message.includes('OUTSIDE_WORKING_HOURS')) {
      throw new ConflictError('Ce créneau est en dehors des horaires du prestataire');
    }
    if (message.includes('PROVIDER_UNAVAILABLE_ON_DATE')) {
      throw new ConflictError('Le prestataire est indisponible à cette date');
    }
    if (message.includes('SERVICE_NOT_AVAILABLE')) {
      throw new NotFoundError('Service');
    }
    if (message.includes('PROVIDER_NOT_AVAILABLE')) {
      throw new ConflictError('Le prestataire n\'accepte pas actuellement de réservations');
    }
    if (message.includes('PACKAGE_NOT_AVAILABLE')) {
      throw new ValidationError('Option invalide pour ce service');
    }
    if (message.includes('ADDON_NOT_AVAILABLE')) {
      throw new ValidationError('Option supplémentaire invalide pour ce service');
    }
    if (message.includes('BOOKING_IN_PAST')) {
      throw new ValidationError('La réservation doit être dans le futur');
    }
    if (message.includes('IDEMPOTENCY_KEY_CONFLICT')) {
      throw new ConflictError('Clé d\'idempotence déjà utilisée pour une autre réservation');
    }
    throw new ValidationError('Échec de la création de la réservation', {
      detail: message.slice(0, 200),
    });
  }

  // Notify the provider.
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, booking_number, provider_profile:provider_profiles!bookings_provider_id_fkey ( user_id, business_name )')
    .eq('id', bookingId as string)
    .maybeSingle();

  const providerUser = extractOne(booking?.provider_profile) as { user_id?: string } | null;
  if (providerUser?.user_id) {
    await createNotification(supabase, {
      userId: providerUser.user_id,
      type: 'booking_requested',
      titleFr: 'Nouvelle demande de réservation',
      bodyFr: `Une demande de réservation ${booking?.booking_number ?? ''} attend votre réponse.`,
      data: { booking_id: bookingId },
    });
  }

  return getBookingDetail(supabase, bookingId as string, {
    userId: customerId,
    roleIsProvider: false,
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface BookingListParams {
  role: 'customer' | 'provider';
  status?: BookingStatus | 'active' | 'upcoming' | 'past';
  cursor?: string;
  limit?: number;
}

export async function listBookings(
  supabase: AdminClient,
  userId: string,
  params: BookingListParams,
) {
  const limit = Math.min(params.limit ?? 20, 50);

  // Cursor pagination is based on created_at, so ordering must use the same
  // key for every role (otherwise pages skip/duplicate rows).
  let query = supabase
    .from('bookings')
    .select(BOOKING_LIST_SELECT)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.role === 'customer') {
    query = query.eq('customer_id', userId);
  } else {
    const { data: providerProfile } = await supabase
      .from('provider_profiles')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    if (!providerProfile) {
      throw new NotFoundError('Provider profile');
    }
    query = query.eq('provider_id', providerProfile.id);
  }

  applyStatusFilter(query, params.status);

  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list bookings');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map(mapBookingListRow),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

function applyStatusFilter(
  query: {
    in: (column: string, values: readonly string[]) => typeof query;
    gte: (column: string, value: string) => typeof query;
    lt: (column: string, value: string) => typeof query;
  },
  status?: string,
) {
  if (!status) return;
  const now = new Date().toISOString();
  switch (status) {
    case 'active':
      query.in('status', ['pending', 'accepted', 'confirmed', 'in_progress']);
      break;
    case 'upcoming':
      query.in('status', ['accepted', 'confirmed']).gte('scheduled_start_at', now);
      break;
    case 'past':
      query.in('status', ['completed', 'cancelled', 'refunded']).lt('scheduled_start_at', now);
      break;
    default:
      if ((BOOKING_STATUSES as readonly string[]).includes(status)) {
        query.in('status', [status]);
      }
  }
}

const BOOKING_LIST_SELECT = `
  id, booking_number, status, scheduled_start_at, scheduled_end_at,
  total_amount_xof, created_at, payment_expires_at,
  service:services ( id, title_fr, base_price_xof, pricing_model ),
  customer:users!bookings_customer_id_fkey (
    user_profiles ( first_name, last_name, avatar_url )
  ),
  provider_profile:provider_profiles!bookings_provider_id_fkey (
    id, business_name, avatar_url
  )
`;

function extractOne(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (Array.isArray(value)) return (value[0] as Record<string, unknown>) ?? null;
  return value as Record<string, unknown>;
}

function mapBookingListRow(row: Record<string, unknown>) {
  const service = extractOne(row.service);
  const customer = extractOne(row.customer);
  const customerProfile = customer ? extractOne(customer.user_profiles) : null;
  const provider = extractOne(row.provider_profile);

  return {
    id: row.id,
    bookingNumber: row.booking_number,
    status: row.status,
    scheduledStartAt: row.scheduled_start_at,
    scheduledEndAt: row.scheduled_end_at,
    totalAmountXof: row.total_amount_xof,
    createdAt: row.created_at,
    paymentExpiresAt: row.payment_expires_at,
    service: service
      ? {
          id: service.id,
          titleFr: service.title_fr,
          basePriceXof: service.base_price_xof,
          pricingModel: service.pricing_model,
        }
      : null,
    customer: customerProfile
      ? {
          firstName: customerProfile.first_name,
          lastName: customerProfile.last_name,
          avatarUrl: customerProfile.avatar_url,
        }
      : null,
    provider: provider
      ? {
          id: provider.id,
          businessName: provider.business_name,
          avatarUrl: provider.avatar_url,
        }
      : null,
  };
}

export async function getBookingDetail(
  supabase: AdminClient,
  bookingId: string,
  viewer: { userId: string; roleIsProvider: boolean; isAdmin?: boolean },
) {
  const { data, error } = await supabase
    .from('bookings')
    .select(
      `id, booking_number, status, scheduled_start_at, scheduled_end_at,
       actual_start_at, actual_end_at, address_snapshot, customer_notes, provider_notes,
       cancellation_reason, rejection_reason,
       base_price_xof, packages_price_xof, add_ons_price_xof, travel_fee_xof,
       total_amount_xof, payment_expires_at, created_at, confirmed_at, completed_at,
       customer_id, provider_id,
       service:services ( id, title_fr, description_fr, base_price_xof, pricing_model, estimated_duration_minutes ),
       provider_profile:provider_profiles!bookings_provider_id_fkey (
         id, business_name, description, city, avatar_url, verification_status,
         average_rating, total_reviews
       ),
       selected_options:booking_selected_options (
         id, option_type, name_fr_snapshot, price_xof_snapshot
       ),
       payment:payments (
         id, status, amount_xof, payment_url, expires_at, paid_at,
         commission_amount_xof, provider_amount_xof, refunded_amount_xof,
         created_at
       ),
       status_history:booking_status_history (
         id, from_status, to_status, changed_by_role, reason, created_at
       )`,
    )
    .eq('id', bookingId)
    .maybeSingle();

  if (error || !data) {
    throw new NotFoundError('Booking', bookingId);
  }

  // Authorization: participant or admin.
  if (!viewer.isAdmin) {
    const isCustomer = data.customer_id === viewer.userId;
    let isProvider = viewer.roleIsProvider;
    if (isProvider) {
      const { data: pp } = await supabase
        .from('provider_profiles')
        .select('id')
        .eq('id', data.provider_id)
        .eq('user_id', viewer.userId)
        .maybeSingle();
      isProvider = Boolean(pp);
    }
    if (!isCustomer && !isProvider) {
      throw new AuthorizationError('Accès refusé à cette réservation');
    }
  }

  const service = extractOne(data.service);
  const provider = extractOne(data.provider_profile);

  // Embedded one-to-many relations are unordered by default. Select the
  // authoritative successful/refunded payment if present, else the latest
  // attempt, and sort status history chronologically.
  const rawPayments = Array.isArray(data.payment)
    ? (data.payment as Array<Record<string, unknown>>)
    : data.payment
      ? [data.payment as Record<string, unknown>]
      : [];
  const settledStatuses = new Set(['succeeded', 'partially_refunded', 'refunded']);
  const payment = [...rawPayments].sort((a, b) => {
    const aSettled = settledStatuses.has(String(a.status)) ? 1 : 0;
    const bSettled = settledStatuses.has(String(b.status)) ? 1 : 0;
    if (aSettled !== bSettled) return bSettled - aSettled;
    return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
  })[0] ?? null;

  const rawHistory = Array.isArray(data.status_history)
    ? (data.status_history as Array<Record<string, unknown>>)
    : [];
  const statusHistory = [...rawHistory].sort((a, b) =>
    String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')),
  );

  return {
    id: data.id,
    bookingNumber: data.booking_number,
    status: data.status,
    scheduledStartAt: data.scheduled_start_at,
    scheduledEndAt: data.scheduled_end_at,
    actualStartAt: data.actual_start_at,
    actualEndAt: data.actual_end_at,
    addressSnapshot: data.address_snapshot,
    customerNotes: data.customer_notes,
    providerNotes: data.provider_notes,
    cancellationReason: data.cancellation_reason,
    rejectionReason: data.rejection_reason,
    pricing: {
      basePriceXof: data.base_price_xof,
      packagesPriceXof: data.packages_price_xof,
      addOnsPriceXof: data.add_ons_price_xof,
      travelFeeXof: data.travel_fee_xof,
      totalAmountXof: data.total_amount_xof,
    },
    paymentExpiresAt: data.payment_expires_at,
    createdAt: data.created_at,
    confirmedAt: data.confirmed_at,
    completedAt: data.completed_at,
    service: service
      ? {
          id: service.id,
          titleFr: service.title_fr,
          descriptionFr: service.description_fr,
          basePriceXof: service.base_price_xof,
          pricingModel: service.pricing_model,
          estimatedDurationMinutes: service.estimated_duration_minutes,
        }
      : null,
    provider: provider
      ? {
          id: provider.id,
          businessName: provider.business_name,
          description: provider.description,
          city: provider.city,
          avatarUrl: provider.avatar_url,
          verificationStatus: provider.verification_status,
          averageRating: provider.average_rating,
          totalReviews: provider.total_reviews,
        }
      : null,
    selectedOptions: (data.selected_options ?? []) as Array<{
      id: string;
      option_type: string;
      name_fr_snapshot: string;
      price_xof_snapshot: number;
    }>,
    payment: payment
      ? {
          id: payment.id,
          status: payment.status,
          amountXof: payment.amount_xof,
          paymentUrl: (payment as Record<string, unknown>).payment_url,
          expiresAt: (payment as Record<string, unknown>).expires_at,
          paidAt: (payment as Record<string, unknown>).paid_at,
          commissionAmountXof: payment.commission_amount_xof,
          providerAmountXof: payment.provider_amount_xof,
          refundedAmountXof: payment.refunded_amount_xof,
        }
      : null,
    statusHistory: statusHistory as Array<{
      id: string;
      from_status: string | null;
      to_status: string;
      changed_by_role: string | null;
      reason: string | null;
      created_at: string;
    }>,
    viewerRole: viewer.isAdmin
      ? 'admin'
      : data.customer_id === viewer.userId
        ? 'customer'
        : 'provider',
  };
}

// ---------------------------------------------------------------------------
// Transitions
// ---------------------------------------------------------------------------

async function loadBookingForTransition(
  supabase: AdminClient,
  bookingId: string,
  expectedStatuses: readonly string[],
): Promise<{
  id: string;
  booking_number: string;
  status: string;
  customer_id: string;
  provider_id: string;
  scheduled_start_at: string;
  total_amount_xof: number;
}> {
  const { data } = await supabase
    .from('bookings')
    .select('id, booking_number, status, customer_id, provider_id, scheduled_start_at, total_amount_xof')
    .eq('id', bookingId)
    .maybeSingle();

  if (!data) {
    throw new NotFoundError('Booking', bookingId);
  }
  if (!expectedStatuses.includes(data.status)) {
    throw new ConflictError(
      `Transition impossible : statut actuel "${data.status}"`,
    );
  }
  return data as {
    id: string;
    booking_number: string;
    status: string;
    customer_id: string;
    provider_id: string;
    scheduled_start_at: string;
    total_amount_xof: number;
  };
}

async function assertProviderOwnership(
  supabase: AdminClient,
  bookingProviderId: string,
  userId: string,
): Promise<void> {
  const { data } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('id', bookingProviderId)
    .eq('user_id', userId)
    .maybeSingle();

  if (!data) {
    throw new AuthorizationError('Cette réservation ne vous appartient pas');
  }
}

async function recordTransition(
  supabase: AdminClient,
  params: {
    bookingId: string;
    fromStatus: string;
    toStatus: string;
    actorId?: string | null;
    actorRole: 'customer' | 'provider' | 'admin' | 'system';
    reason?: string | null;
  },
): Promise<void> {
  await supabase.from('booking_status_history').insert({
    booking_id: params.bookingId,
    from_status: params.fromStatus,
    to_status: params.toStatus,
    changed_by: params.actorId ?? null,
    changed_by_role: params.actorRole,
    reason: params.reason ?? null,
  });
}

async function providerUserId(
  supabase: AdminClient,
  providerProfileId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('provider_profiles')
    .select('user_id')
    .eq('id', providerProfileId)
    .maybeSingle();
  return data?.user_id ?? null;
}

export async function acceptBooking(
  supabase: AdminClient,
  userId: string,
  bookingId: string,
) {
  const booking = await loadBookingForTransition(supabase, bookingId, ['pending']);
  await assertProviderOwnership(supabase, booking.provider_id, userId);

  const expiryMinutes = await getPaymentExpiryMinutes(supabase);
  const paymentExpiresAt = new Date(Date.now() + expiryMinutes * 60_000).toISOString();

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({ status: 'accepted', accepted_at: new Date().toISOString(), payment_expires_at: paymentExpiresAt })
    .eq('id', bookingId)
    .eq('status', 'pending')
    .select('id');

  if (error || !updated || updated.length === 0) {
    throw new ConflictError('Cette réservation a déjà été traitée');
  }

  await recordTransition(supabase, {
    bookingId,
    fromStatus: 'pending',
    toStatus: 'accepted',
    actorId: userId,
    actorRole: 'provider',
  });

  await createNotification(supabase, {
    userId: booking.customer_id,
    type: 'booking_accepted',
    titleFr: 'Réservation acceptée',
    bodyFr: `Votre réservation ${booking.booking_number} a été acceptée. Procédez au paiement pour la confirmer.`,
    data: { booking_id: bookingId },
  });

  return getBookingDetail(supabase, bookingId, { userId, roleIsProvider: true });
}

export async function rejectBooking(
  supabase: AdminClient,
  userId: string,
  bookingId: string,
  reason?: string,
) {
  const booking = await loadBookingForTransition(supabase, bookingId, ['pending']);
  await assertProviderOwnership(supabase, booking.provider_id, userId);

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({
      status: 'rejected',
      rejection_reason: reason ?? null,
      cancelled_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .eq('status', 'pending')
    .select('id');

  if (error || !updated || updated.length === 0) {
    throw new ConflictError('Cette réservation a déjà été traitée');
  }

  await recordTransition(supabase, {
    bookingId,
    fromStatus: 'pending',
    toStatus: 'rejected',
    actorId: userId,
    actorRole: 'provider',
    reason: reason ?? null,
  });

  await createNotification(supabase, {
    userId: booking.customer_id,
    type: 'booking_rejected',
    titleFr: 'Réservation refusée',
    bodyFr: reason
      ? `Votre réservation ${booking.booking_number} a été refusée : ${reason}`
      : `Votre réservation ${booking.booking_number} a été refusée.`,
    data: { booking_id: bookingId },
  });

  return getBookingDetail(supabase, bookingId, { userId, roleIsProvider: true });
}

export async function cancelBooking(
  supabase: AdminClient,
  userId: string,
  bookingId: string,
  params: { reason?: string; isAdmin?: boolean } = {},
) {
  const { data: bookingRow } = await supabase
    .from('bookings')
    .select('id, status, customer_id, provider_id, scheduled_start_at, total_amount_xof')
    .eq('id', bookingId)
    .maybeSingle();

  if (!bookingRow) {
    throw new NotFoundError('Booking', bookingId);
  }

  // Authorization
  let actorRole: 'customer' | 'provider' | 'admin' = 'customer';
  if (params.isAdmin) {
    actorRole = 'admin';
  } else {
    if (bookingRow.customer_id === userId) {
      actorRole = 'customer';
    } else {
      await assertProviderOwnership(supabase, bookingRow.provider_id, userId);
      actorRole = 'provider';
    }
  }

  const cancellableStatuses: BookingStatus[] =
    actorRole === 'customer'
      ? ['pending', 'accepted', 'confirmed']
      : ['pending', 'accepted', 'confirmed', 'in_progress'];

  if (!cancellableStatuses.includes(bookingRow.status as BookingStatus)) {
    throw new ConflictError('Cette réservation ne peut plus être annulée');
  }

  // Customer cancellation of a confirmed (paid) booking is only free before
  // the cancellation window. After the window the customer must use the
  // dispute flow instead of cancelling without any refund path.
  let refundReason: 'customer_request' | 'provider_cancelled' | 'admin_action' | null = null;
  if (bookingRow.status === 'confirmed') {
    if (actorRole === 'customer') {
      const windowHours = await getCancellationWindowHours(supabase);
      const startsAt = new Date(bookingRow.scheduled_start_at).getTime();
      const deadline = startsAt - windowHours * 3600 * 1000;
      if (Date.now() > deadline) {
        throw new ConflictError(
          'Le délai d\'annulation gratuite est dépassé. Ouvrez un litige pour demander un remboursement.',
        );
      }
      refundReason = 'customer_request';
    } else if (actorRole === 'provider') {
      refundReason = 'provider_cancelled';
    } else {
      refundReason = 'admin_action';
    }
  }

  // Cancel first (conditional on the statuses allowed for this actor), then
  // handle refunds. For an automated full refund, finalizeRefund moves the
  // booking cancelled -> refunded.
  const { data: updated, error } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancelled_by: userId,
      cancellation_reason: params.reason ?? null,
    })
    .eq('id', bookingId)
    .in('status', cancellableStatuses)
    .select('id');

  if (error || !updated || updated.length === 0) {
    throw new ConflictError('Cette réservation a déjà été modifiée');
  }

  await recordTransition(supabase, {
    bookingId,
    fromStatus: bookingRow.status,
    toStatus: 'cancelled',
    actorId: userId,
    actorRole: actorRole,
    reason: params.reason ?? null,
  });

  // Refund policy for paid bookings:
  //  - customer before the window → full refund (customer_request)
  //  - provider cancels a paid booking → full refund (provider_cancelled)
  //  - admin cancels a paid booking → full refund (admin_action)
  let refundInitiated = false;
  if (refundReason) {
    const { data: payment } = await supabase
      .from('payments')
      .select('id, status')
      .eq('booking_id', bookingId)
      .in('status', ['succeeded', 'partially_refunded'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (payment) {
      await requestRefund(supabase, {
        userId,
        isAdmin: actorRole === 'admin',
        paymentId: payment.id,
        reason: refundReason,
      });
      refundInitiated = true;
    }
  }

  const notifyUserId =
    actorRole === 'customer'
      ? await providerUserId(supabase, bookingRow.provider_id)
      : bookingRow.customer_id;

  if (notifyUserId) {
    await createNotification(supabase, {
      userId: notifyUserId,
      type: 'booking_cancelled',
      titleFr: 'Réservation annulée',
      bodyFr: `La réservation a été annulée.${refundInitiated ? ' Un remboursement a été initié.' : ''}`,
      data: { booking_id: bookingId },
    });
  }

  return getBookingDetail(supabase, bookingId, { userId, roleIsProvider: actorRole === 'provider' });
}

export async function startBooking(
  supabase: AdminClient,
  userId: string,
  bookingId: string,
) {
  const booking = await loadBookingForTransition(supabase, bookingId, ['confirmed']);
  await assertProviderOwnership(supabase, booking.provider_id, userId);

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({ status: 'in_progress', actual_start_at: new Date().toISOString() })
    .eq('id', bookingId)
    .eq('status', 'confirmed')
    .select('id');

  if (error || !updated || updated.length === 0) {
    throw new ConflictError('Cette réservation a déjà été modifiée');
  }

  await recordTransition(supabase, {
    bookingId,
    fromStatus: 'confirmed',
    toStatus: 'in_progress',
    actorId: userId,
    actorRole: 'provider',
  });

  await createNotification(supabase, {
    userId: booking.customer_id,
    type: 'account',
    titleFr: 'Prestation en cours',
    bodyFr: 'Votre prestation a démarré.',
    data: { booking_id: bookingId },
  });

  return getBookingDetail(supabase, bookingId, { userId, roleIsProvider: true });
}

export async function completeBooking(
  supabase: AdminClient,
  userId: string,
  bookingId: string,
) {
  const booking = await loadBookingForTransition(supabase, bookingId, ['in_progress']);
  await assertProviderOwnership(supabase, booking.provider_id, userId);

  const { data: updated, error } = await supabase
    .from('bookings')
    .update({ status: 'completed', actual_end_at: new Date().toISOString(), completed_at: new Date().toISOString() })
    .eq('id', bookingId)
    .eq('status', 'in_progress')
    .select('id');

  if (error || !updated || updated.length === 0) {
    throw new ConflictError('Cette réservation a déjà été modifiée');
  }

  // Bump the provider's completed-bookings counter.
  const { error: counterError } = await supabase.rpc('increment_completed_bookings', {
    p_provider_id: booking.provider_id,
  });
  if (counterError) {
    // Non-fatal: the counter is display-only; log and continue.
    // (The function is defined in migration 0006.)
  }

  await recordTransition(supabase, {
    bookingId,
    fromStatus: 'in_progress',
    toStatus: 'completed',
    actorId: userId,
    actorRole: 'provider',
  });

  await createNotification(supabase, {
    userId: booking.customer_id,
    type: 'booking_completed',
    titleFr: 'Prestation terminée',
    bodyFr: 'Votre prestation est terminée. N\'hésitez pas à laisser un avis !',
    data: { booking_id: bookingId },
  });

  return getBookingDetail(supabase, bookingId, { userId, roleIsProvider: true });
}

export async function openDispute(
  supabase: AdminClient,
  userId: string,
  bookingId: string,
  params: { reason: string; description?: string },
) {
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, status, customer_id, provider_id')
    .eq('id', bookingId)
    .maybeSingle();

  if (!booking) {
    throw new NotFoundError('Booking', bookingId);
  }
  if (booking.customer_id !== userId) {
    await assertProviderOwnership(supabase, booking.provider_id, userId);
  }
  if (!['confirmed', 'in_progress', 'completed'].includes(booking.status)) {
    throw new ConflictError('Seules les réservations confirmées ou terminées peuvent être litigieuses');
  }

  const { data: existing } = await supabase
    .from('disputes')
    .select('id')
    .eq('booking_id', bookingId)
    .in('status', ['open', 'under_review'])
    .maybeSingle();

  if (existing) {
    throw new ConflictError('Un litige est déjà ouvert pour cette réservation');
  }

  const { data: payment } = await supabase
    .from('payments')
    .select('id')
    .eq('booking_id', bookingId)
    .in('status', ['succeeded', 'partially_refunded'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  // The partial unique index on active disputes per booking is the final
  // arbiter under concurrency; map its unique violation to a conflict.
  const { data: dispute, error } = await supabase
    .from('disputes')
    .insert({
      booking_id: bookingId,
      payment_id: payment?.id ?? null,
      opened_by: userId,
      opened_by_role: booking.customer_id === userId ? 'customer' : 'provider',
      reason: params.reason,
      description: params.description ?? null,
      status: 'open',
    })
    .select('id')
    .single();

  if (error || !dispute) {
    if (error?.code === '23505') {
      throw new ConflictError('Un litige est déjà ouvert pour cette réservation');
    }
    throw new ValidationError('Échec de l\'ouverture du litige');
  }

  const { data: updatedBooking, error: updateError } = await supabase
    .from('bookings')
    .update({ status: 'disputed' })
    .eq('id', bookingId)
    .in('status', ['confirmed', 'in_progress', 'completed'])
    .select('id');

  if (updateError || !updatedBooking || updatedBooking.length === 0) {
    // Roll back the dispute row so the booking does not lose its real state.
    await supabase.from('disputes').delete().eq('id', dispute.id);
    throw new ConflictError('Cette réservation a été modifiée ; impossible d\'ouvrir le litige');
  }

  await recordTransition(supabase, {
    bookingId,
    fromStatus: booking.status,
    toStatus: 'disputed',
    actorId: userId,
    actorRole: booking.customer_id === userId ? 'customer' : 'provider',
    reason: params.reason,
  });

  return { disputeId: dispute.id };
}