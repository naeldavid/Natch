import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError } from '../../shared/errors.js';

export interface ReviewListItem {
  id: string;
  bookingId: string;
  customerId: string;
  providerId: string;
  serviceId: string;
  rating: number;
  titleFr?: string;
  commentFr?: string;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  customer?: {
    id: string;
    firstName?: string;
    lastName?: string;
    avatarUrl?: string | null;
  };
}

export interface ReviewSummary {
  averageRating: number;
  total: number;
  distribution: { five: number; four: number; three: number; two: number; one: number };
}

export async function createReview(
  customerId: string,
  accessToken: string,
  input: {
    bookingId: string;
    rating: number;
    titleFr?: string;
    commentFr?: string;
    isPublic?: boolean;
  }
): Promise<ReviewListItem> {
  const supabase = createSupabaseClient(accessToken);

  // Verify booking exists and belongs to customer
  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .select(`
      *,
      service:services!bookings_service_id_fkey (
        id,
        provider_id
      )
    `)
    .eq('id', input.bookingId)
    .single();

  if (bookingError || !booking) {
    throw new NotFoundError('Booking');
  }

  if (booking.customer_id !== customerId) {
    throw new AuthorizationError('You can only review your own bookings');
  }

  if (booking.status !== 'completed') {
    throw new ValidationError('Only completed bookings can be reviewed');
  }

  // Check if review already exists
  const { data: existing } = await supabase
    .from('reviews')
    .select('id')
    .eq('booking_id', input.bookingId)
    .single();

  if (existing) {
    throw new ValidationError('A review already exists for this booking');
  }

  // Create review
  const { data: review, error: reviewError } = await supabase
    .from('reviews')
    .insert({
      booking_id: input.bookingId,
      customer_id: customerId,
      provider_id: booking.service.provider_id,
      service_id: booking.service.id,
      rating: input.rating,
      title_fr: input.titleFr,
      comment_fr: input.commentFr,
      is_public: input.isPublic ?? true,
    })
    .select()
    .single();

  if (reviewError || !review) {
    logger.error({ err: reviewError }, 'Failed to create review');
    throw new ValidationError('Failed to create review');
  }

  // Update provider's average rating
  await updateProviderRating(booking.service.provider_id);

  return {
    id: review.id,
    bookingId: review.booking_id,
    customerId: review.customer_id,
    providerId: review.provider_id,
    serviceId: review.service_id,
    rating: review.rating,
    titleFr: review.title_fr,
    commentFr: review.comment_fr,
    isPublic: review.is_public,
    createdAt: review.created_at,
    updatedAt: review.updated_at,
  };
}

export async function getReviews(
  input: {
    serviceId?: string;
    providerId?: string;
    page: number;
    limit: number;
  }
): Promise<{ reviews: ReviewListItem[]; total: number; page: number; limit: number }> {
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from('reviews')
    .select(`
      *,
      customer:users!reviews_customer_id_fkey (
        id,
        email,
        user_profiles(first_name, last_name, avatar_url)
      )
    `, { count: 'exact' })
    .eq('is_public', true)
    .order('created_at', { ascending: false });

  if (input.serviceId) {
    query = query.eq('service_id', input.serviceId);
  }

  if (input.providerId) {
    query = query.eq('provider_id', input.providerId);
  }

  const from = (input.page - 1) * input.limit;
  const to = from + input.limit - 1;
  query = query.range(from, to);

  const { data: reviews, error, count } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to get reviews');
    throw new ValidationError('Failed to get reviews');
  }

  return {
    reviews: (reviews || []).map(r => ({
      id: r.id,
      bookingId: r.booking_id,
      customerId: r.customer_id,
      providerId: r.provider_id,
      serviceId: r.service_id,
      rating: r.rating,
      titleFr: r.title_fr,
      commentFr: r.comment_fr,
      isPublic: r.is_public,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      customer: r.customer ? {
        id: r.customer.id,
        firstName: r.customer.user_profiles?.[0]?.first_name,
        lastName: r.customer.user_profiles?.[0]?.last_name,
        avatarUrl: r.customer.user_profiles?.[0]?.avatar_url,
      } : undefined,
    })),
    total: count ?? 0,
    page: input.page,
    limit: input.limit,
  };
}

export async function getReviewSummary(
  providerId?: string,
  serviceId?: string
): Promise<ReviewSummary> {
  const supabase = getSupabaseAdmin();

  let query = supabase
    .from('reviews')
    .select('rating')
    .eq('is_public', true);

  if (providerId) {
    query = query.eq('provider_id', providerId);
  }

  if (serviceId) {
    query = query.eq('service_id', serviceId);
  }

  const { data: reviews, error } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to get review summary');
    throw new ValidationError('Failed to get review summary');
  }

  const data = reviews || [];
  const total = data.length;
  const distribution = { five: 0, four: 0, three: 0, two: 0, one: 0 };
  let sum = 0;

  for (const r of data) {
    sum += r.rating;
    if (r.rating === 5) distribution.five++;
    else if (r.rating === 4) distribution.four++;
    else if (r.rating === 3) distribution.three++;
    else if (r.rating === 2) distribution.two++;
    else if (r.rating === 1) distribution.one++;
  }

  return {
    averageRating: total > 0 ? sum / total : 0,
    total,
    distribution,
  };
}

async function updateProviderRating(providerId: string): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { data: reviews } = await supabase
    .from('reviews')
    .select('rating')
    .eq('provider_id', providerId)
    .eq('is_public', true);

  if (!reviews || reviews.length === 0) {
    return;
  }

  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  const averageRating = sum / reviews.length;

  await supabase
    .from('provider_profiles')
    .update({ average_rating: averageRating, total_reviews: reviews.length })
    .eq('user_id', providerId);
}

export async function deleteReview(
  reviewId: string,
  userId: string,
  accessToken: string
): Promise<void> {
  const supabase = createSupabaseClient(accessToken);

  // Verify ownership
  const { data: review } = await supabase
    .from('reviews')
    .select('customer_id, provider_id')
    .eq('id', reviewId)
    .single();

  if (!review) {
    throw new NotFoundError('Review');
  }

  if (review.customer_id !== userId) {
    throw new AuthorizationError('You can only delete your own reviews');
  }

  const { error } = await supabase
    .from('reviews')
    .delete()
    .eq('id', reviewId);

  if (error) {
    logger.error({ err: error }, 'Failed to delete review');
    throw new ValidationError('Failed to delete review');
  }

  // Update provider's average rating
  await updateProviderRating(review.provider_id);
}
