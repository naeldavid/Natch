/**
 * Administration service.
 *
 * Every function here operates with the service-role client AFTER the admin
 * middleware has authorized the caller. Privileged mutations write audit log
 * entries (see audit.ts). Financial configuration changes are the most
 * tightly controlled operations on the platform.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import { createNotification } from '../notifications/service.js';
import { MAX_COMMISSION_BPS } from '../payments/commission.js';
import * as paymentsService from '../payments/service.js';
import { writeAuditLog } from './audit.js';
import { getAdminDocumentDownloadUrl } from '../providers/verificationDocuments.js';
import { fetchAllPages } from './pagination.js';
import type { Json } from '../../types/database.js';

type AdminClient = SupabaseClient<Database>;

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export async function getOverview(supabase: AdminClient) {
  const [
    customers,
    providers,
    verifiedProviders,
    pendingVerifications,
    services,
    pendingReviewServices,
    bookings,
    completedBookings,
    cancelledBookings,
    disputedBookings,
    succeededPayments,
    pendingPayouts,
    openDisputes,
  ] = await Promise.all([
    supabase.from('users').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
    supabase.from('provider_profiles').select('id', { count: 'exact', head: true }),
    supabase.from('provider_profiles').select('id', { count: 'exact', head: true }).eq('verification_status', 'verified'),
    supabase.from('provider_profiles').select('id', { count: 'exact', head: true }).eq('verification_status', 'pending_verification'),
    supabase.from('services').select('id', { count: 'exact', head: true }).is('deleted_at', null),
    supabase.from('services').select('id', { count: 'exact', head: true }).eq('moderation_status', 'pending_review'),
    supabase.from('bookings').select('id', { count: 'exact', head: true }),
    supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
    supabase.from('bookings').select('id', { count: 'exact', head: true }).in('status', ['cancelled', 'rejected']),
    supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('status', 'disputed'),
    fetchAllPages(() =>
      supabase
        .from('payments')
        .select('id, amount_xof, commission_amount_xof, provider_amount_xof')
        .in('status', ['succeeded', 'partially_refunded', 'refunded'])
        .order('id', { ascending: true }),
    ),
    fetchAllPages(() =>
      supabase
        .from('payouts')
        .select('id, amount_xof')
        .in('status', ['pending', 'processing'])
        .order('id', { ascending: true }),
    ),
    supabase.from('disputes').select('id', { count: 'exact', head: true }).in('status', ['open', 'under_review']),
  ]);

  let transactionVolume = 0;
  let commissionRevenue = 0;
  let providerProceeds = 0;
  for (const p of succeededPayments) {
    transactionVolume += p.amount_xof;
    commissionRevenue += p.commission_amount_xof;
    providerProceeds += p.provider_amount_xof;
  }

  const pendingPayoutTotal = pendingPayouts.reduce((sum, p) => sum + p.amount_xof, 0);

  return {
    users: {
      customers: customers.count ?? 0,
      providers: providers.count ?? 0,
      verifiedProviders: verifiedProviders.count ?? 0,
      pendingVerifications: pendingVerifications.count ?? 0,
    },
    catalog: {
      services: services.count ?? 0,
      pendingReview: pendingReviewServices.count ?? 0,
    },
    bookings: {
      total: bookings.count ?? 0,
      completed: completedBookings.count ?? 0,
      cancelled: cancelledBookings.count ?? 0,
      disputed: disputedBookings.count ?? 0,
    },
    financial: {
      transactionVolumeXof: transactionVolume,
      commissionRevenueXof: commissionRevenue,
      providerProceedsXof: providerProceeds,
      pendingPayoutsXof: pendingPayoutTotal,
      pendingPayoutsCount: pendingPayouts?.length ?? 0,
    },
    disputes: { open: openDisputes.count ?? 0 },
  };
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export async function listUsers(
  supabase: AdminClient,
  params: { role?: string; query?: string; status?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  let query = supabase
    .from('users')
    .select(
      'id, email, role, is_active, suspended_at, suspended_reason, deleted_at, created_at, last_login_at, user_profiles ( first_name, last_name, avatar_url )',
    )
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.role) {
    query = query.eq('role', params.role);
  }
  if (params.query) {
    query = query.ilike('email', `%${params.query}%`);
  }
  if (params.status === 'suspended') {
    query = query.eq('is_active', false);
  } else if (params.status === 'active') {
    query = query.eq('is_active', true);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list users');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map((u) => {
      const profile = Array.isArray(u.user_profiles) ? u.user_profiles[0] : u.user_profiles;
      return {
        id: u.id,
        email: u.email,
        role: u.role,
        isActive: u.is_active,
        suspendedAt: u.suspended_at,
        suspendedReason: u.suspended_reason,
        deletedAt: u.deleted_at,
        createdAt: u.created_at,
        lastLoginAt: u.last_login_at,
        firstName: profile?.first_name ?? null,
        lastName: profile?.last_name ?? null,
        avatarUrl: profile?.avatar_url ?? null,
      };
    }),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getUserDetail(supabase: AdminClient, userId: string) {
  const { data: user } = await supabase
    .from('users')
    .select('*, user_profiles ( * )')
    .eq('id', userId)
    .maybeSingle();

  if (!user) {
    throw new NotFoundError('User', userId);
  }

  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  const { count: bookingCount } = await supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', userId);

  return { user, providerProfile, bookingCount: bookingCount ?? 0 };
}

export async function suspendUser(
  supabase: AdminClient,
  actor: { id: string; email: string },
  userId: string,
  reason: string,
  req: { ip?: string; userAgent?: string },
) {
  const { data: user } = await supabase
    .from('users')
    .select('id, email, role, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (!user) {
    throw new NotFoundError('User', userId);
  }
  if (user.role === 'admin') {
    throw new ConflictError('Les comptes administrateur ne peuvent pas être suspendus via cette API');
  }
  if (!user.is_active) {
    throw new ConflictError('Ce compte est déjà suspendu');
  }

  const before: Json = { is_active: true };
  const { data: suspendedRows, error: suspendError } = await supabase
    .from('users')
    .update({
      is_active: false,
      suspended_at: new Date().toISOString(),
      suspended_reason: reason,
    })
    .eq('id', userId)
    .eq('is_active', true)
    .select('id');

  if (suspendError) {
    throw new ValidationError('Échec de la suspension du compte');
  }
  if (!suspendedRows || suspendedRows.length === 0) {
    throw new ConflictError('Ce compte a déjà été modifié');
  }

  // Deactivate provider presence if any.
  const { error: providerError } = await supabase
    .from('provider_profiles')
    .update({ is_available: false })
    .eq('user_id', userId);
  if (providerError) {
    throw new ValidationError('Échec de la désactivation du prestataire');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'user.suspend',
    resourceType: 'user',
    resourceId: userId,
    beforeValues: before,
    afterValues: { is_active: false, reason },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });

  await createNotification(supabase, {
    userId,
    type: 'account',
    titleFr: 'Compte suspendu',
    bodyFr: `Votre compte a été suspendu : ${reason}`,
    data: {},
  });
}

export async function reactivateUser(
  supabase: AdminClient,
  actor: { id: string; email: string },
  userId: string,
  req: { ip?: string; userAgent?: string },
) {
  const { data: user } = await supabase
    .from('users')
    .select('id, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (!user) {
    throw new NotFoundError('User', userId);
  }
  if (user.is_active) {
    throw new ConflictError('Ce compte est déjà actif');
  }

  const { data: reactivatedRows, error: reactivateError } = await supabase
    .from('users')
    .update({ is_active: true, suspended_at: null, suspended_reason: null })
    .eq('id', userId)
    .eq('is_active', false)
    .select('id');

  if (reactivateError) {
    throw new ValidationError('Échec de la réactivation du compte');
  }
  if (!reactivatedRows || reactivatedRows.length === 0) {
    throw new ConflictError('Ce compte a déjà été modifié');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'user.reactivate',
    resourceType: 'user',
    resourceId: userId,
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Providers & verification
// ---------------------------------------------------------------------------

export async function listProviders(
  supabase: AdminClient,
  params: { status?: string; query?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  let query = supabase
    .from('provider_profiles')
    .select(
      'id, business_name, city, verification_status, rejection_reason, average_rating, total_reviews, total_completed_bookings, is_available, created_at, verification_submitted_at, users!provider_profiles_user_id_fkey ( email, user_profiles ( first_name, last_name ) )',
    )
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.status) {
    query = query.eq('verification_status', params.status);
  }
  if (params.query) {
    query = query.ilike('business_name', `%${params.query}%`);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list providers');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map((p) => {
      const userRow = Array.isArray(p.users) ? p.users[0] : p.users;
      const profile = userRow
        ? Array.isArray(userRow.user_profiles)
          ? userRow.user_profiles[0]
          : userRow.user_profiles
        : null;
      return {
        id: p.id,
        businessName: p.business_name,
        city: p.city,
        verificationStatus: p.verification_status,
        rejectionReason: p.rejection_reason,
        averageRating: p.average_rating,
        totalReviews: p.total_reviews,
        totalCompletedBookings: p.total_completed_bookings,
        isAvailable: p.is_available,
        submittedAt: p.verification_submitted_at,
        createdAt: p.created_at,
        email: userRow?.email ?? null,
        firstName: profile?.first_name ?? null,
        lastName: profile?.last_name ?? null,
      };
    }),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getProviderVerificationDetail(
  supabase: AdminClient,
  providerId: string,
) {
  const { data: provider } = await supabase
    .from('provider_profiles')
    .select('*')
    .eq('id', providerId)
    .maybeSingle();

  if (!provider) {
    throw new NotFoundError('Provider', providerId);
  }

  const { data: documents } = await supabase
    .from('provider_verification_documents')
    .select('*')
    .eq('provider_id', providerId)
    .order('created_at', { ascending: true });

  const { data: history } = await supabase
    .from('provider_verification_history')
    .select('*')
    .eq('provider_id', providerId)
    .order('created_at', { ascending: false });

  return { provider, documents: documents ?? [], history: history ?? [] };
}

export async function getVerificationDocumentDownloadUrl(
  supabase: AdminClient,
  actorId: string,
  providerId: string,
  documentId: string,
  req: { ip?: string; userAgent?: string } = {},
) {
  return getAdminDocumentDownloadUrl(
    supabase,
    actorId,
    providerId,
    documentId,
    { ip: req.ip, userAgent: req.userAgent },
  );
}

export async function reviewVerificationDocument(
  supabase: AdminClient,
  actor: { id: string },
  providerId: string,
  documentId: string,
  decision: 'approved' | 'rejected',
  note: string | undefined,
  req: { ip?: string; userAgent?: string } = {},
) {
  const { data: document } = await supabase
    .from('provider_verification_documents')
    .select('id, provider_id, status')
    .eq('id', documentId)
    .maybeSingle();

  if (!document || document.provider_id !== providerId) {
    throw new NotFoundError('Document', documentId);
  }
  if (document.status !== 'pending') {
    throw new ConflictError('Ce document a déjà été examiné');
  }

  const { data: updated, error } = await supabase
    .from('provider_verification_documents')
    .update({
      status: decision,
      reviewed_at: new Date().toISOString(),
      reviewed_by: actor.id,
      review_note: note ?? null,
    })
    .eq('id', documentId)
    .eq('provider_id', providerId)
    .eq('status', 'pending')
    .select('id');

  if (error) {
    throw new ValidationError('Échec de la mise à jour du document');
  }
  if (!updated || updated.length === 0) {
    throw new ConflictError('Ce document a déjà été examiné');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: `provider.document_${decision}`,
    resourceType: 'provider_verification_document',
    resourceId: documentId,
    beforeValues: { status: 'pending', provider_id: providerId },
    afterValues: { status: decision, review_note: note ?? null, provider_id: providerId },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

export async function decideVerification(
  supabase: AdminClient,
  actor: { id: string; email: string },
  providerId: string,
  params: {
    decision: 'approve' | 'reject' | 'suspend';
    reason?: string;
  },
  req: { ip?: string; userAgent?: string },
) {
  const { data: provider } = await supabase
    .from('provider_profiles')
    .select('id, user_id, verification_status, business_name')
    .eq('id', providerId)
    .maybeSingle();

  if (!provider) {
    throw new NotFoundError('Provider', providerId);
  }

  const fromStatus = provider.verification_status;
  let toStatus: string;

  switch (params.decision) {
    case 'approve':
      if (fromStatus !== 'pending_verification') {
        throw new ConflictError('Seules les demandes en attente peuvent être approuvées');
      }
      toStatus = 'verified';
      break;
    case 'reject':
      if (fromStatus !== 'pending_verification') {
        throw new ConflictError('Seules les demandes en attente peuvent être refusées');
      }
      if (!params.reason) {
        throw new ValidationError('Un motif de refus est requis');
      }
      toStatus = 'unverified';
      break;
    case 'suspend':
      if (fromStatus === 'suspended') {
        throw new ConflictError('Ce prestataire est déjà suspendu');
      }
      toStatus = 'suspended';
      break;
    default:
      throw new ValidationError('Décision invalide');
  }

  const updateFields: {
    verification_status: string;
    verification_reviewed_at: string;
    rejection_reason: string | null;
    is_available?: boolean;
  } = {
    verification_status: toStatus,
    verification_reviewed_at: new Date().toISOString(),
    rejection_reason: params.decision === 'reject' ? params.reason ?? null : null,
  };
  if (params.decision === 'suspend') {
    updateFields.is_available = false;
  }

  const { data: updatedProvider, error } = await supabase
    .from('provider_profiles')
    .update(updateFields)
    .eq('id', providerId)
    .eq('verification_status', fromStatus)
    .select('id');

  if (error) {
    throw new ValidationError('Échec de la mise à jour de la vérification');
  }
  if (!updatedProvider || updatedProvider.length === 0) {
    throw new ConflictError('Ce dossier a déjà été traité');
  }

  if (params.decision === 'suspend') {
    // A suspended provider must not remain bookable: take their services
    // offline until a future explicit reinstatement flow exists.
    const { error: servicesError } = await supabase
      .from('services')
      .update({ is_active: false })
      .eq('provider_id', providerId)
      .eq('is_active', true);
    if (servicesError) {
      throw new ValidationError('Échec de la suspension des services du prestataire');
    }
  }

  await supabase.from('provider_verification_history').insert({
    provider_id: providerId,
    from_status: fromStatus,
    to_status: toStatus,
    reason: params.reason ?? null,
    reviewed_by: actor.id,
  });

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: `provider.verification_${params.decision}`,
    resourceType: 'provider_profile',
    resourceId: providerId,
    beforeValues: { verification_status: fromStatus },
    afterValues: { verification_status: toStatus, reason: params.reason ?? null },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });

  await createNotification(supabase, {
    userId: provider.user_id,
    type: 'verification_update',
    titleFr:
      params.decision === 'approve'
        ? 'Compte vérifié 🎉'
        : params.decision === 'reject'
          ? 'Dossier de vérification refusé'
          : 'Compte suspendu',
    bodyFr:
      params.decision === 'approve'
        ? `Votre compte ${provider.business_name} est maintenant vérifié. Vous pouvez publier vos services.`
        : params.decision === 'reject'
          ? `Motif du refus : ${params.reason}. Vous pouvez modifier votre dossier et le soumettre à nouveau.`
          : `Votre compte a été suspendu : ${params.reason ?? ''}`,
    data: { provider_id: providerId },
  });
}

// ---------------------------------------------------------------------------
// Service moderation
// ---------------------------------------------------------------------------

export async function listServicesForModeration(
  supabase: AdminClient,
  params: { status?: string; query?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  // Cursor pagination uses created_at, so ordering must use created_at too.
  let query = supabase
    .from('services')
    .select(
      'id, title_fr, description_fr, base_price_xof, moderation_status, moderation_note, submitted_for_review_at, created_at, provider_profiles ( id, business_name, verification_status ), categories ( id, name_fr )',
    )
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.status) {
    query = query.eq('moderation_status', params.status);
  }
  if (params.query) {
    query = query.ilike('title_fr', `%${params.query}%`);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list services');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map((s) => {
      const provider = Array.isArray(s.provider_profiles) ? s.provider_profiles[0] : s.provider_profiles;
      const category = Array.isArray(s.categories) ? s.categories[0] : s.categories;
      return {
        id: s.id,
        titleFr: s.title_fr,
        descriptionFr: s.description_fr,
        basePriceXof: s.base_price_xof,
        moderationStatus: s.moderation_status,
        moderationNote: s.moderation_note,
        submittedAt: s.submitted_for_review_at,
        createdAt: s.created_at,
        provider: provider
          ? { id: provider.id, businessName: provider.business_name, verificationStatus: provider.verification_status }
          : null,
        category: category ? { id: category.id, nameFr: category.name_fr } : null,
      };
    }),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function moderateService(
  supabase: AdminClient,
  actor: { id: string; email: string },
  serviceId: string,
  params: { decision: 'approved' | 'rejected' | 'suspended'; note?: string },
  req: { ip?: string; userAgent?: string },
) {
  const { data: service } = await supabase
    .from('services')
    .select('id, provider_id, moderation_status, title_fr, provider_profiles ( user_id )')
    .eq('id', serviceId)
    .maybeSingle();

  if (!service) {
    throw new NotFoundError('Service', serviceId);
  }

  const fromStatus = service.moderation_status;
  const updates: {
    moderation_status: 'approved' | 'rejected' | 'suspended';
    moderation_note: string | null;
    approved_at?: string;
    approved_by?: string;
    is_active?: boolean;
  } = {
    moderation_status: params.decision,
    moderation_note: params.note ?? null,
  };

  if (params.decision === 'approved') {
    updates.approved_at = new Date().toISOString();
    updates.approved_by = actor.id;
    updates.is_active = true;
  } else {
    // Rejected or suspended services must never stay publicly active.
    updates.is_active = false;
  }

  const { data: moderatedRows, error } = await supabase
    .from('services')
    .update(updates)
    .eq('id', serviceId)
    .eq('moderation_status', fromStatus)
    .select('id');

  if (error) {
    throw new ValidationError('Échec de la modération');
  }
  if (!moderatedRows || moderatedRows.length === 0) {
    throw new ConflictError('Ce service a déjà été modifié');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: `service.${params.decision}`,
    resourceType: 'service',
    resourceId: serviceId,
    beforeValues: { moderation_status: fromStatus },
    afterValues: { moderation_status: params.decision, note: params.note ?? null },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });

  const providerUser = extractUserId(service.provider_profiles);
  if (providerUser) {
    await createNotification(supabase, {
      userId: providerUser,
      type: 'account',
      titleFr:
        params.decision === 'approved'
          ? 'Service approuvé'
          : params.decision === 'rejected'
            ? 'Service refusé'
            : 'Service suspendu',
      bodyFr: params.note
        ? `"${service.title_fr}" — ${params.note}`
        : `"${service.title_fr}"`,
      data: { service_id: serviceId },
    });
  }
}

function extractUserId(value: unknown): string | null {
  if (!value) return null;
  const row = Array.isArray(value) ? value[0] : value;
  return (row as { user_id?: string } | null)?.user_id ?? null;
}

// ---------------------------------------------------------------------------
// Bookings oversight
// ---------------------------------------------------------------------------

export async function listAllBookings(
  supabase: AdminClient,
  params: { status?: string; query?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  let query = supabase
    .from('bookings')
    .select(
      'id, booking_number, status, scheduled_start_at, total_amount_xof, created_at, customer:users!bookings_customer_id_fkey ( email, user_profiles ( first_name, last_name ) ), provider_profile:provider_profiles!bookings_provider_id_fkey ( id, business_name )',
    )
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.status) {
    query = query.eq('status', params.status);
  }
  if (params.query) {
    query = query.ilike('booking_number', `%${params.query}%`);
  }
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
    data: items.map((b) => {
      const customer = Array.isArray(b.customer) ? b.customer[0] : b.customer;
      const customerProfile = customer
        ? Array.isArray(customer.user_profiles)
          ? customer.user_profiles[0]
          : customer.user_profiles
        : null;
      const provider = Array.isArray(b.provider_profile) ? b.provider_profile[0] : b.provider_profile;
      return {
        id: b.id,
        bookingNumber: b.booking_number,
        status: b.status,
        scheduledStartAt: b.scheduled_start_at,
        totalAmountXof: b.total_amount_xof,
        createdAt: b.created_at,
        customerEmail: customer?.email ?? null,
        customerName: customerProfile
          ? [customerProfile.first_name, customerProfile.last_name].filter(Boolean).join(' ')
          : null,
        providerBusinessName: provider?.business_name ?? null,
      };
    }),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Financial management
// ---------------------------------------------------------------------------

export async function listTransactions(
  supabase: AdminClient,
  params: { status?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  let query = supabase
    .from('payments')
    .select(
      'id, status, amount_xof, commission_amount_xof, provider_amount_xof, refunded_amount_xof, commission_bps_snapshot, payment_provider, payment_method, created_at, paid_at, booking:bookings ( booking_number ), provider_profile:provider_profiles!payments_provider_id_fkey ( business_name )',
    )
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.status) {
    query = query.eq('status', params.status);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list transactions');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map((p) => {
      const booking = Array.isArray(p.booking) ? p.booking[0] : p.booking;
      const provider = Array.isArray(p.provider_profile) ? p.provider_profile[0] : p.provider_profile;
      return {
        id: p.id,
        status: p.status,
        amountXof: p.amount_xof,
        commissionAmountXof: p.commission_amount_xof,
        providerAmountXof: p.provider_amount_xof,
        refundedAmountXof: p.refunded_amount_xof,
        commissionBpsSnapshot: p.commission_bps_snapshot,
        paymentProvider: p.payment_provider,
        paymentMethod: p.payment_method,
        bookingNumber: booking?.booking_number ?? null,
        providerBusinessName: provider?.business_name ?? null,
        createdAt: p.created_at,
        paidAt: p.paid_at,
      };
    }),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.created_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function getFinancialReport(
  supabase: AdminClient,
  params: { from?: string; to?: string },
) {
  let payments;
  let payouts;
  try {
    payments = await fetchAllPages(() => {
      let query = supabase
        .from('payments')
        .select('id, amount_xof, commission_amount_xof, provider_amount_xof, refunded_amount_xof, status, created_at')
        .in('status', ['succeeded', 'partially_refunded', 'refunded'])
        .order('id', { ascending: true });

      if (params.from) {
        query = query.gte('created_at', params.from);
      }
      if (params.to) {
        query = query.lte('created_at', params.to);
      }
      return query;
    });

    payouts = await fetchAllPages(() =>
      supabase
        .from('payouts')
        .select('id, amount_xof, status')
        .in('status', ['pending', 'processing', 'paid'])
        .order('id', { ascending: true }),
    );
  } catch {
    throw new ValidationError('Failed to build financial report');
  }

  let gross = 0;
  let commission = 0;
  let providerProceeds = 0;
  let refunded = 0;
  for (const p of payments) {
    gross += p.amount_xof;
    commission += p.commission_amount_xof;
    providerProceeds += p.provider_amount_xof;
    refunded += p.refunded_amount_xof;
  }

  const pendingPayouts = payouts
    .filter((p) => ['pending', 'processing'].includes(p.status))
    .reduce((sum, p) => sum + p.amount_xof, 0);
  const paidOutPayouts = payouts
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount_xof, 0);

  return {
    period: { from: params.from ?? null, to: params.to ?? null },
    transactionCount: payments.length,
    grossVolumeXof: gross,
    commissionRevenueXof: commission,
    providerProceedsXof: providerProceeds,
    refundedXof: refunded,
    pendingPayoutsXof: pendingPayouts,
    paidOutXof: paidOutPayouts,
  };
}

export async function listPayoutsAdmin(
  supabase: AdminClient,
  params: { status?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  let query = supabase
    .from('payouts')
    .select('id, amount_xof, status, payment_provider, provider_reference, failure_reason, requested_at, initiated_at, settled_at, provider_profile:provider_profiles!payouts_provider_id_fkey ( business_name )')
    .order('requested_at', { ascending: false })
    .limit(limit + 1);

  if (params.status) {
    query = query.eq('status', params.status);
  }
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
    data: items.map((p) => {
      const provider = Array.isArray(p.provider_profile) ? p.provider_profile[0] : p.provider_profile;
      return {
        id: p.id,
        amountXof: p.amount_xof,
        status: p.status,
        paymentProvider: p.payment_provider,
        providerReference: p.provider_reference,
        failureReason: p.failure_reason,
        requestedAt: p.requested_at,
        initiatedAt: p.initiated_at,
        settledAt: p.settled_at,
        providerBusinessName: provider?.business_name ?? null,
      };
    }),
    meta: {
      pagination: {
        cursor: hasMore ? (items[items.length - 1]?.requested_at as string) ?? null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function listRefundsAdmin(
  supabase: AdminClient,
  params: { status?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 50, 200);

  let query = supabase
    .from('refunds')
    .select('id, amount_xof, reason, status, created_at, payment:payments ( id, booking:bookings ( booking_number ) )')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (params.status) {
    query = query.eq('status', params.status);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list refunds');
  }
  return data ?? [];
}

export async function adminConfirmPayout(
  supabase: AdminClient,
  actor: { id: string; email: string },
  payoutId: string,
  providerReference: string | undefined,
  req: { ip?: string; userAgent?: string },
) {
  await paymentsService.confirmPayoutSettledByAdmin(supabase, {
    payoutId,
    providerReference,
  });

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'payout.confirm_settled',
    resourceType: 'payout',
    resourceId: payoutId,
    afterValues: { provider_reference: providerReference ?? null, confirmed_via: 'merchant_console' },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

export async function adminFailPayout(
  supabase: AdminClient,
  actor: { id: string; email: string },
  payoutId: string,
  reason: string,
  req: { ip?: string; userAgent?: string },
) {
  await paymentsService.markPayoutFailedByAdmin(supabase, { payoutId, reason });

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'payout.mark_failed',
    resourceType: 'payout',
    resourceId: payoutId,
    afterValues: { reason },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

export async function adminConfirmRefund(
  supabase: AdminClient,
  actor: { id: string; email: string },
  refundId: string,
  providerReference: string | undefined,
  req: { ip?: string; userAgent?: string },
) {
  await paymentsService.confirmRefundManually(supabase, { refundId, providerReference });

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'refund.confirm_executed',
    resourceType: 'refund',
    resourceId: refundId,
    afterValues: { provider_reference: providerReference ?? null, confirmed_via: 'merchant_console' },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

export async function adminSyncPayment(
  supabase: AdminClient,
  actor: { id: string; email: string },
  paymentId: string,
  req: { ip?: string; userAgent?: string },
) {
  const result = await paymentsService.syncPaymentStatus(supabase, paymentId);

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'payment.sync_status',
    resourceType: 'payment',
    resourceId: paymentId,
    afterValues: result,
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });

  return result;
}

// ---------------------------------------------------------------------------
// Platform configuration (commission & co)
// ---------------------------------------------------------------------------

export interface ConfigEntry {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string | null;
}

export async function listConfig(supabase: AdminClient): Promise<ConfigEntry[]> {
  const { data, error } = await supabase
    .from('platform_config')
    .select('config_key, config_value, description, updated_at, is_secret')
    .order('config_key', { ascending: true });

  if (error) {
    throw new ValidationError('Failed to list config');
  }

  return (data ?? []).map((row) => ({
    key: row.config_key,
    // Secret values are never returned, even to admins.
    value: row.is_secret ? '********' : (row.config_value as { value?: unknown })?.value,
    description: row.description,
    updatedAt: row.updated_at,
  }));
}

/**
 * Set the global commission rate (basis points).
 *
 * This is the single most sensitive configuration on the platform:
 *  - validated 0..10000 integer basis points
 *  - recorded in the audit log with before/after values
 *  - NEVER modifies historical transactions (payments carry their own snapshot)
 */
export async function setGlobalCommissionBps(
  supabase: AdminClient,
  actor: { id: string; email: string },
  bps: number,
  req: { ip?: string; userAgent?: string },
): Promise<{ previousBps: number | null; newBps: number }> {
  if (!Number.isInteger(bps) || bps < 0 || bps > MAX_COMMISSION_BPS) {
    throw new ValidationError(
      `Le taux de commission doit être un entier entre 0 et ${MAX_COMMISSION_BPS} points de base (10000 = 100 %)`,
    );
  }

  const { data: existing } = await supabase
    .from('platform_config')
    .select('config_value')
    .eq('config_key', 'global_commission_bps')
    .maybeSingle();

  const previous = existing
    ? ((existing.config_value as { value?: unknown }).value as number | undefined) ?? null
    : null;

  if (previous === bps) {
    throw new ConflictError('Ce taux est déjà configuré');
  }

  const { error } = await supabase.from('platform_config').upsert(
    {
      config_key: 'global_commission_bps',
      config_value: { value: bps },
      description:
        'Commission globale Natch en points de base (10000 = 100 %). S\'applique à tous les prestataires et toutes les catégories.',
      updated_by: actor.id,
      is_secret: false,
    },
    { onConflict: 'config_key' },
  );

  if (error) {
    throw new ValidationError('Échec de la mise à jour de la commission');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'config.global_commission_bps',
    resourceType: 'platform_config',
    resourceId: 'global_commission_bps',
    beforeValues: { value: previous },
    afterValues: { value: bps },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });

  return { previousBps: previous, newBps: bps };
}

const ADMIN_SETTABLE_KEYS = new Set([
  'payments_enabled',
  'payment_provider',
  'min_payout_amount_xof',
  'max_booking_advance_days',
  'cancellation_window_hours',
  'payment_expiry_minutes',
]);

export async function updateConfigKey(
  supabase: AdminClient,
  actor: { id: string; email: string },
  key: string,
  value: Json,
  req: { ip?: string; userAgent?: string },
) {
  if (!ADMIN_SETTABLE_KEYS.has(key)) {
    throw new ValidationError(
      `Clé de configuration non modifiable via cette API : ${key}. ` +
        'La commission globale utilise l\'endpoint dédié.',
    );
  }

  if (key === 'payments_enabled' && typeof value !== 'boolean') {
    throw new ValidationError('payments_enabled doit être un booléen');
  }
  if (typeof value === 'number' && (!Number.isInteger(value) || value < 0)) {
    throw new ValidationError('Les valeurs numériques doivent être des entiers positifs');
  }

  const { data: existing } = await supabase
    .from('platform_config')
    .select('config_value')
    .eq('config_key', key)
    .maybeSingle();

  const previous: Json = existing
    ? ((existing.config_value as { value?: Json }).value ?? null)
    : null;

  const { error } = await supabase
    .from('platform_config')
    .upsert(
      {
        config_key: key,
        config_value: { value },
        updated_by: actor.id,
      },
      { onConflict: 'config_key' },
    );

  if (error) {
    throw new ValidationError('Échec de la mise à jour');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: `config.${key}`,
    resourceType: 'platform_config',
    resourceId: key,
    beforeValues: { value: previous },
    afterValues: { value },
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export async function getAnalytics(
  supabase: AdminClient,
  params: { days?: number },
) {
  const days = Math.min(Math.max(params.days ?? 30, 7), 365);
  const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();

  const bookings = await fetchAllPages(() =>
    supabase
      .from('bookings')
      .select('id, created_at, status, total_amount_xof')
      .gte('created_at', since)
      .order('id', { ascending: true }),
  );

  const payments = await fetchAllPages(() =>
    supabase
      .from('payments')
      .select('id, created_at, amount_xof, commission_amount_xof, status')
      .in('status', ['succeeded', 'partially_refunded', 'refunded'])
      .gte('created_at', since)
      .order('id', { ascending: true }),
  );

  // Bucket by day (Africa/Dakar is UTC+0 year-round, so UTC dates align).
  const dayMap = new Map<
    string,
    { bookings: number; completed: number; volume: number; commission: number }
  >();
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 24 * 3600 * 1000).toISOString().slice(0, 10);
    dayMap.set(d, { bookings: 0, completed: 0, volume: 0, commission: 0 });
  }

  for (const b of bookings) {
    const day = b.created_at.slice(0, 10);
    const entry = dayMap.get(day);
    if (entry) {
      entry.bookings += 1;
      if (b.status === 'completed') entry.completed += 1;
    }
  }
  for (const p of payments) {
    const day = p.created_at.slice(0, 10);
    const entry = dayMap.get(day);
    if (entry) {
      entry.volume += p.amount_xof;
      entry.commission += p.commission_amount_xof;
    }
  }

  const series = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, values]) => ({ date, ...values }));

  // Popular categories (approved services grouped by category).
  const categoryCounts = await fetchAllPages(() =>
    supabase
      .from('services')
      .select('id, categories ( name_fr )')
      .eq('moderation_status', 'approved')
      .is('deleted_at', null)
      .order('id', { ascending: true }),
  );

  const categoryMap = new Map<string, number>();
  for (const row of categoryCounts) {
    const category = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    const name = (category as { name_fr?: string } | null)?.name_fr;
    if (name) {
      categoryMap.set(name, (categoryMap.get(name) ?? 0) + 1);
    }
  }
  const popularCategories = [...categoryMap.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  return { days, series, popularCategories };
}

// ---------------------------------------------------------------------------
// Disputes
// ---------------------------------------------------------------------------

export async function listDisputes(
  supabase: AdminClient,
  params: { status?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 25, 100);

  let query = supabase
    .from('disputes')
    .select(
      'id, reason, description, status, resolution, resolution_type, refund_amount_xof, created_at, resolved_at, opened_by_role, booking:bookings ( id, booking_number, total_amount_xof, scheduled_start_at ), payment:payments ( id, amount_xof, status )',
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (params.status) {
    query = query.eq('status', params.status);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list disputes');
  }

  return (data ?? []).map((d) => {
    const booking = Array.isArray(d.booking) ? d.booking[0] : d.booking;
    const payment = Array.isArray(d.payment) ? d.payment[0] : d.payment;
    return {
      id: d.id,
      reason: d.reason,
      description: d.description,
      status: d.status,
      resolution: d.resolution,
      resolutionType: d.resolution_type,
      refundAmountXof: d.refund_amount_xof,
      openedByRole: d.opened_by_role,
      createdAt: d.created_at,
      resolvedAt: d.resolved_at,
      booking: booking
        ? {
            id: booking.id,
            bookingNumber: booking.booking_number,
            totalAmountXof: booking.total_amount_xof,
            scheduledStartAt: booking.scheduled_start_at,
          }
        : null,
      payment: payment ? { id: payment.id, amountXof: payment.amount_xof, status: payment.status } : null,
    };
  });
}

export async function resolveDispute(
  supabase: AdminClient,
  actor: { id: string; email: string },
  disputeId: string,
  params: {
    resolution: string;
    resolutionType: 'full_refund' | 'partial_refund' | 'no_refund' | 'other';
    refundAmountXof?: number;
    finalBookingStatus?: 'refunded' | 'completed' | 'cancelled';
  },
  req: { ip?: string; userAgent?: string },
) {
  const { data: dispute } = await supabase
    .from('disputes')
    .select('id, booking_id, payment_id, status')
    .eq('id', disputeId)
    .maybeSingle();

  if (!dispute) {
    throw new NotFoundError('Dispute', disputeId);
  }
  if (!['open', 'under_review'].includes(dispute.status)) {
    throw new ConflictError('Ce litige est déjà résolu');
  }

  let refundAmount: number | null = null;
  if (params.resolutionType === 'partial_refund' || params.resolutionType === 'full_refund') {
    if (!dispute.payment_id) {
      throw new ConflictError('Aucun paiement associé à ce litige');
    }
    const { data: payment } = await supabase
      .from('payments')
      .select('id, amount_xof, refunded_amount_xof, status')
      .eq('id', dispute.payment_id)
      .maybeSingle();
    if (!payment) {
      throw new ConflictError('Aucun paiement associé à ce litige');
    }
    const remaining = payment.amount_xof - payment.refunded_amount_xof;
    if (remaining <= 0 || !['succeeded', 'partially_refunded'].includes(payment.status)) {
      throw new ConflictError('Ce paiement a déjà été remboursé');
    }

    if (params.resolutionType === 'partial_refund') {
      if (!params.refundAmountXof || params.refundAmountXof <= 0) {
        throw new ValidationError('Montant de remboursement partiel requis');
      }
      if (params.refundAmountXof > remaining) {
        throw new ValidationError('Le montant remboursé dépasse le paiement');
      }
      refundAmount = params.refundAmountXof;
    } else {
      // Full refund persists the actual remaining amount on the dispute row.
      refundAmount = remaining;
    }

    await paymentsService.requestRefund(supabase, {
      userId: actor.id,
      isAdmin: true,
      paymentId: dispute.payment_id,
      amountXof: refundAmount,
      reason: 'dispute_resolution',
    });
  }

  const { data: resolvedRows, error } = await supabase
    .from('disputes')
    .update({
      status: 'resolved',
      resolution: params.resolution,
      resolution_type: params.resolutionType,
      refund_amount_xof: refundAmount,
      resolved_by: actor.id,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', disputeId)
    .in('status', ['open', 'under_review'])
    .select('id');

  if (error) {
    throw new ValidationError('Échec de la résolution du litige');
  }
  if (!resolvedRows || resolvedRows.length === 0) {
    throw new ConflictError('Ce litige a déjà été résolu');
  }

  if (params.finalBookingStatus) {
    const { data: bookingBefore } = await supabase
      .from('bookings')
      .select('status')
      .eq('id', dispute.booking_id)
      .maybeSingle();
    if (!bookingBefore) {
      throw new NotFoundError('Booking', dispute.booking_id);
    }
    if (bookingBefore.status !== params.finalBookingStatus) {
      const { data: bookingRows, error: bookingError } = await supabase
        .from('bookings')
        .update({ status: params.finalBookingStatus })
        .eq('id', dispute.booking_id)
        .eq('status', 'disputed')
        .select('id');
      if (bookingError) {
        throw new ValidationError('Échec de la mise à jour de la réservation');
      }
      if (!bookingRows || bookingRows.length === 0) {
        throw new ConflictError('La réservation a déjà été modifiée');
      }
      await supabase.from('booking_status_history').insert({
        booking_id: dispute.booking_id,
        from_status: bookingBefore.status,
        to_status: params.finalBookingStatus,
        changed_by: actor.id,
        changed_by_role: 'admin',
        reason: `Résolution du litige: ${params.resolution}`,
      });
    }
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: 'dispute.resolve',
    resourceType: 'dispute',
    resourceId: disputeId,
    afterValues: params,
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

export async function updateDisputeStatus(
  supabase: AdminClient,
  actor: { id: string; email: string },
  disputeId: string,
  status: 'under_review' | 'closed',
  req: { ip?: string; userAgent?: string },
) {
  const { data: updatedRows, error } = await supabase
    .from('disputes')
    .update({ status })
    .eq('id', disputeId)
    .in('status', ['open', 'under_review'])
    .select('id');

  if (error) {
    throw new ValidationError('Échec de la mise à jour du litige');
  }
  if (!updatedRows || updatedRows.length === 0) {
    throw new ConflictError('Ce litige n\'est plus modifiable');
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: `dispute.${status}`,
    resourceType: 'dispute',
    resourceId: disputeId,
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Review reports
// ---------------------------------------------------------------------------

export async function listReviewReports(supabase: AdminClient) {
  const { data, error } = await supabase
    .from('review_reports')
    .select('id, reason, details, status, created_at, review:reviews ( id, rating, comment_fr, is_public, customer:users!reviews_customer_id_fkey ( email ) )')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) {
    throw new ValidationError('Failed to list review reports');
  }
  return data ?? [];
}

export async function resolveReviewReport(
  supabase: AdminClient,
  actor: { id: string; email: string },
  reportId: string,
  params: { action: 'actioned' | 'dismissed'; hideReview?: boolean },
  req: { ip?: string; userAgent?: string },
) {
  const { data: report } = await supabase
    .from('review_reports')
    .select('id, review_id, status')
    .eq('id', reportId)
    .maybeSingle();

  if (!report) {
    throw new NotFoundError('Review report', reportId);
  }
  if (report.status !== 'pending') {
    throw new ConflictError('Ce signalement a déjà été traité');
  }

  const { data: resolvedRows, error: reportError } = await supabase
    .from('review_reports')
    .update({
      status: params.action,
      resolved_by: actor.id,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', reportId)
    .eq('status', 'pending')
    .select('id');

  if (reportError) {
    throw new ValidationError('Échec de la résolution du signalement');
  }
  if (!resolvedRows || resolvedRows.length === 0) {
    throw new ConflictError('Ce signalement a déjà été traité');
  }

  if (params.action === 'actioned' && params.hideReview) {
    const { data: hiddenRows, error: hideError } = await supabase
      .from('reviews')
      .update({ is_public: false })
      .eq('id', report.review_id)
      .select('id');
    if (hideError) {
      throw new ValidationError('Échec du masquage de l\'avis');
    }
    if (!hiddenRows || hiddenRows.length === 0) {
      throw new NotFoundError('Review', report.review_id);
    }
  }

  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action: `review_report.${params.action}`,
    resourceType: 'review_report',
    resourceId: reportId,
    afterValues: params,
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Category audit helper
// ---------------------------------------------------------------------------

export async function logCategoryChange(
  supabase: AdminClient,
  actor: { id: string; email: string },
  action: string,
  categoryId: string,
  values: Json | null,
  req: { ip?: string; userAgent?: string },
) {
  await writeAuditLog(supabase, {
    actorId: actor.id,
    actorRole: 'admin',
    action,
    resourceType: 'category',
    resourceId: categoryId,
    afterValues: values,
    ipAddress: req.ip,
    userAgent: req.userAgent,
  });
}

// ---------------------------------------------------------------------------
// Maintenance
// ---------------------------------------------------------------------------

export async function runExpirySweep(supabase: AdminClient) {
  return paymentsService.expireStaleBookings(supabase);
}

export { getSupabaseAdmin };