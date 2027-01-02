/**
 * Reviews module.
 *
 * Eligibility: only the customer of a COMPLETED booking may review it, once.
 * Providers may respond publicly. Reviews can be reported; reports are
 * reviewed by admins (moderation hides reviews by setting is_public=false).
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

type AdminClient = SupabaseClient<Database>;

export interface CreateReviewInput {
  bookingId: string;
  rating: number;
  titleFr?: string;
  commentFr?: string;
}

export async function createReview(
  supabase: AdminClient,
  customerId: string,
  input: CreateReviewInput,
) {
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, status, customer_id, provider_id, service_id')
    .eq('id', input.bookingId)
    .maybeSingle();

  if (!booking) {
    throw new NotFoundError('Booking', input.bookingId);
  }
  if (booking.customer_id !== customerId) {
    throw new AuthorizationError('Vous ne pouvez évaluer que vos propres réservations');
  }
  if (booking.status !== 'completed') {
    throw new ConflictError('Seules les réservation terminées peuvent être évaluées');
  }

  const { data: existing } = await supabase
    .from('reviews')
    .select('id')
    .eq('booking_id', input.bookingId)
    .maybeSingle();

  if (existing) {
    throw new ConflictError('Cette réservation a déjà été évaluée');
  }

  const { data: review, error } = await supabase
    .from('reviews')
    .insert({
      booking_id: input.bookingId,
      customer_id: customerId,
      provider_id: booking.provider_id,
      service_id: booking.service_id,
      rating: input.rating,
      title_fr: input.titleFr ?? null,
      comment_fr: input.commentFr ?? null,
    })
    .select('id, rating, title_fr, comment_fr, created_at')
    .single();

  if (error || !review) {
    if (error?.code === '23505') {
      throw new ConflictError('Cette réservation a déjà été évaluée');
    }
    throw new ValidationError('Échec de la publication de l\'avis');
  }

  // Notify the provider.
  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('user_id')
    .eq('id', booking.provider_id)
    .maybeSingle();

  if (providerProfile?.user_id) {
    await createNotification(supabase, {
      userId: providerProfile.user_id,
      type: 'review_received',
      titleFr: 'Nouvel avis reçu',
      bodyFr: `Un client a laissé un avis ${input.rating}/5.`,
      data: { review_id: review.id, booking_id: input.bookingId },
    });
  }

  return review;
}

export async function listReviews(
  supabase: AdminClient,
  params: { serviceId?: string; providerId?: string; cursor?: string; limit?: number },
) {
  const limit = Math.min(params.limit ?? 20, 50);

  let query = supabase
    .from('reviews')
    .select(
      `id, rating, title_fr, comment_fr, provider_response, responded_at, created_at,
       service:services ( id, title_fr ),
       customer:users!reviews_customer_id_fkey ( user_profiles ( first_name, last_name, avatar_url ) )`,
    )
    .eq('is_public', true)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (params.serviceId) {
    query = query.eq('service_id', params.serviceId);
  }
  if (params.providerId) {
    query = query.eq('provider_id', params.providerId);
  }
  if (params.cursor) {
    query = query.lt('created_at', params.cursor);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list reviews');
  }

  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;

  return {
    data: items.map((r) => {
      const customer = Array.isArray(r.customer) ? r.customer[0] : r.customer;
      const profile = customer
        ? Array.isArray(customer.user_profiles)
          ? customer.user_profiles[0]
          : customer.user_profiles
        : null;
      const service = Array.isArray(r.service) ? r.service[0] : r.service;
      return {
        id: r.id,
        rating: r.rating,
        titleFr: r.title_fr,
        commentFr: r.comment_fr,
        providerResponse: r.provider_response,
        respondedAt: r.responded_at,
        createdAt: r.created_at,
        service: service ? { id: service.id, titleFr: service.title_fr } : null,
        customer: profile
          ? {
              displayName:
                [profile.first_name, profile.last_name].filter(Boolean).join(' ') || 'Client',
              avatarUrl: profile.avatar_url,
            }
          : { displayName: 'Client', avatarUrl: null },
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

export async function respondToReview(
  supabase: AdminClient,
  providerUserId: string,
  reviewId: string,
  response: string,
) {
  const { data: review } = await supabase
    .from('reviews')
    .select('id, provider_id, customer_id')
    .eq('id', reviewId)
    .maybeSingle();

  if (!review) {
    throw new NotFoundError('Review', reviewId);
  }

  const { data: providerProfile } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('id', review.provider_id)
    .eq('user_id', providerUserId)
    .maybeSingle();

  if (!providerProfile) {
    throw new AuthorizationError('Cet avis ne vous appartient pas');
  }
  if (response.length > 1000) {
    throw new ValidationError('Réponse trop longue');
  }

  const { data: updated, error } = await supabase
    .from('reviews')
    .update({ provider_response: response, responded_at: new Date().toISOString() })
    .eq('id', reviewId)
    .eq('provider_id', providerProfile.id)
    .select('id');

  if (error) {
    throw new ValidationError('Échec de la réponse à l\'avis');
  }
  if (!updated || updated.length === 0) {
    throw new ConflictError('Cet avis a été modifié ; réessayez');
  }

  await createNotification(supabase, {
    userId: review.customer_id,
    type: 'review_received',
    titleFr: 'Le prestataire a répondu à votre avis',
    data: { review_id: reviewId },
  });
}

export async function deleteReview(
  supabase: AdminClient,
  customerId: string,
  reviewId: string,
) {
  const { data: review } = await supabase
    .from('reviews')
    .select('id, customer_id')
    .eq('id', reviewId)
    .maybeSingle();

  if (!review) {
    throw new NotFoundError('Review', reviewId);
  }
  if (review.customer_id !== customerId) {
    throw new AuthorizationError('Cet avis ne vous appartient pas');
  }

  const { data: deleted, error } = await supabase
    .from('reviews')
    .delete()
    .eq('id', reviewId)
    .eq('customer_id', customerId)
    .select('id');
  if (error) {
    throw new ValidationError('Échec de la suppression de l\'avis');
  }
  if (!deleted || deleted.length === 0) {
    throw new ConflictError('Cet avis a déjà été supprimé');
  }
}

export async function reportReview(
  supabase: AdminClient,
  reporterId: string,
  reviewId: string,
  params: { reason: 'inappropriate' | 'spam' | 'fake' | 'harassment' | 'other'; details?: string },
) {
  const { data: review } = await supabase
    .from('reviews')
    .select('id')
    .eq('id', reviewId)
    .maybeSingle();

  if (!review) {
    throw new NotFoundError('Review', reviewId);
  }

  const { error } = await supabase.from('review_reports').insert({
    review_id: reviewId,
    reporter_id: reporterId,
    reason: params.reason,
    details: params.details ?? null,
  });

  if (error) {
    if (error.code === '23505') {
      throw new ConflictError('Vous avez déjà signalé cet avis');
    }
    throw new ValidationError('Échec du signalement');
  }
}

export async function listMyReviews(supabase: AdminClient, customerId: string) {
  const { data, error } = await supabase
    .from('reviews')
    .select(
      `id, rating, title_fr, comment_fr, provider_response, responded_at, created_at,
       service:services ( id, title_fr )`,
    )
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new ValidationError('Failed to list reviews');
  }
  return data ?? [];
}

export async function listProviderReviews(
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

  const { data, error } = await supabase
    .from('reviews')
    .select(
      `id, rating, title_fr, comment_fr, provider_response, responded_at, created_at,
       service:services ( id, title_fr ),
       customer:users!reviews_customer_id_fkey ( user_profiles ( first_name, last_name, avatar_url ) )`,
    )
    .eq('provider_id', providerProfile.id)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new ValidationError('Failed to list reviews');
  }

  return (data ?? []).map((r) => {
    const customer = Array.isArray(r.customer) ? r.customer[0] : r.customer;
    const profile = customer
      ? Array.isArray(customer.user_profiles)
        ? customer.user_profiles[0]
        : customer.user_profiles
      : null;
    const service = Array.isArray(r.service) ? r.service[0] : r.service;
    return {
      id: r.id,
      rating: r.rating,
      titleFr: r.title_fr,
      commentFr: r.comment_fr,
      providerResponse: r.provider_response,
      respondedAt: r.responded_at,
      createdAt: r.created_at,
      service: service ? { id: service.id, titleFr: service.title_fr } : null,
      customer: profile
        ? {
            displayName:
              [profile.first_name, profile.last_name].filter(Boolean).join(' ') || 'Client',
            avatarUrl: profile.avatar_url ?? null,
          }
        : { displayName: 'Client', avatarUrl: null },
    };
  });
}