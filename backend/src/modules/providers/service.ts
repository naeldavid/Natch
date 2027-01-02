/**
 * Providers module: onboarding, public profile, verification workflow,
 * availability management and the provider dashboard.
 *
 * Verification lifecycle (never auto-approved):
 *   unverified → pending_verification (provider submits documents)
 *   pending_verification → verified | unverified (admin decision, audited)
 *   any → suspended (admin decision, audited)
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../types/database.js';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { getProviderBalance } from '../payments/ledger.js';

type AdminClient = SupabaseClient<Database>;

// ---------------------------------------------------------------------------
// Onboarding & profile
// ---------------------------------------------------------------------------

export interface BecomeProviderInput {
  businessName: string;
  description?: string;
  phone?: string;
  city?: string;
  address?: string;
  yearsExperience?: number;
  coverageAreas?: string[];
}

export async function becomeProvider(
  supabase: AdminClient,
  userId: string,
  input: BecomeProviderInput,
) {
  const { data: existing } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) {
    throw new ConflictError('Vous êtes déjà prestataire');
  }

  const { data, error } = await supabase
    .from('provider_profiles')
    .insert({
      user_id: userId,
      business_name: input.businessName,
      description: input.description ?? null,
      phone: input.phone ?? null,
      city: input.city ?? null,
      address: input.address ?? null,
      years_experience: input.yearsExperience ?? null,
      coverage_areas: input.coverageAreas ?? null,
      verification_status: 'unverified',
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de la création du profil prestataire');
  }

  // Create the (empty) payment account row for the payout onboarding flow.
  await supabase
    .from('provider_payment_accounts')
    .insert({ provider_id: data.id, account_status: 'not_started' });

  return data;
}

export async function getMyProviderProfile(supabase: AdminClient, userId: string) {
  const { data, error } = await supabase
    .from('provider_profiles')
    .select(
      `*,
       payment_account:provider_payment_accounts (
         id, account_status, payment_provider, payout_method,
         payout_destination_masked, external_account_id
       )`,
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new ValidationError('Failed to load provider profile');
  }
  if (!data) {
    throw new NotFoundError('Provider profile');
  }
  return data;
}

export interface UpdateProviderProfileInput {
  businessName?: string;
  description?: string;
  phone?: string;
  city?: string;
  address?: string;
  avatarUrl?: string;
  yearsExperience?: number;
  coverageAreas?: string[];
  isAvailable?: boolean;
  slotDurationMinutes?: number;
  maxConcurrentBookings?: number;
}

export async function updateMyProviderProfile(
  supabase: AdminClient,
  userId: string,
  input: UpdateProviderProfileInput,
) {
  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    throw new NotFoundError('Provider profile');
  }

  const { data, error } = await supabase
    .from('provider_profiles')
    .update({
      ...(input.businessName !== undefined ? { business_name: input.businessName } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.avatarUrl !== undefined ? { avatar_url: input.avatarUrl } : {}),
      ...(input.yearsExperience !== undefined ? { years_experience: input.yearsExperience } : {}),
      ...(input.coverageAreas !== undefined ? { coverage_areas: input.coverageAreas } : {}),
      ...(input.isAvailable !== undefined ? { is_available: input.isAvailable } : {}),
      ...(input.slotDurationMinutes !== undefined
        ? { slot_duration_minutes: input.slotDurationMinutes }
        : {}),
      ...(input.maxConcurrentBookings !== undefined
        ? { max_concurrent_bookings: input.maxConcurrentBookings }
        : {}),
    })
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de la mise à jour du profil prestataire');
  }
  return data;
}

/** Public marketplace view of a provider (limited fields). */
export async function getPublicProviderProfile(
  supabase: AdminClient,
  providerId: string,
) {
  const { data, error } = await supabase
    .from('provider_profiles')
    .select(
      `id, business_name, description, city, avatar_url, verification_status,
       average_rating, total_reviews, total_completed_bookings, is_available,
       created_at,
       services:services!inner ( id )`,
    )
    .eq('id', providerId)
    .eq('is_available', true)
    .maybeSingle();

  if (error || !data) {
    throw new NotFoundError('Provider', providerId);
  }

  const { count: approvedServices } = await supabase
    .from('services')
    .select('id', { count: 'exact', head: true })
    .eq('provider_id', providerId)
    .eq('moderation_status', 'approved')
    .eq('is_active', true)
    .is('deleted_at', null);

  return {
    id: data.id,
    businessName: data.business_name,
    description: data.description,
    city: data.city,
    avatarUrl: data.avatar_url,
    verificationStatus: data.verification_status,
    averageRating: data.average_rating,
    totalReviews: data.total_reviews,
    totalCompletedBookings: data.total_completed_bookings,
    isAvailable: data.is_available,
    memberSince: data.created_at,
    approvedServicesCount: approvedServices ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

export interface VerificationDocumentInput {
  documentType: 'national_id' | 'passport' | 'business_permit' | 'certificate' | 'other';
  filePath: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

export async function submitVerificationDocument(
  supabase: AdminClient,
  userId: string,
  input: VerificationDocumentInput,
) {
  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('id, verification_status')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    throw new NotFoundError('Provider profile');
  }
  if (profile.verification_status === 'verified') {
    throw new ConflictError('Vous êtes déjà vérifié');
  }

  const { data, error } = await supabase
    .from('provider_verification_documents')
    .insert({
      provider_id: profile.id,
      document_type: input.documentType,
      file_path: input.filePath,
      file_name: input.fileName,
      mime_type: input.mimeType,
      file_size_bytes: input.fileSizeBytes,
      status: 'pending',
    })
    .select('id, document_type, file_path, file_name, mime_type, file_size_bytes, status, review_note, created_at')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de l\'ajout du document');
  }
  return data;
}

export async function listMyVerificationDocuments(
  supabase: AdminClient,
  userId: string,
) {
  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    throw new NotFoundError('Provider profile');
  }

  const { data, error } = await supabase
    .from('provider_verification_documents')
    .select('id, document_type, file_path, file_name, mime_type, file_size_bytes, status, review_note, created_at, reviewed_at')
    .eq('provider_id', profile.id)
    .order('created_at', { ascending: true });

  if (error) {
    throw new ValidationError('Failed to list documents');
  }
  return data ?? [];
}

/**
 * Provider submits the verification dossier: requires at least one document
 * and moves the profile to pending_verification.
 */
export async function submitVerification(
  supabase: AdminClient,
  userId: string,
) {
  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('id, verification_status')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    throw new NotFoundError('Provider profile');
  }
  if (profile.verification_status === 'verified') {
    throw new ConflictError('Vous êtes déjà vérifié');
  }
  if (profile.verification_status === 'pending_verification') {
    throw new ConflictError('Votre dossier est déjà en cours d\'examen');
  }

  const { count } = await supabase
    .from('provider_verification_documents')
    .select('id', { count: 'exact', head: true })
    .eq('provider_id', profile.id);

  if ((count ?? 0) === 0) {
    throw new ValidationError(
      'Ajoutez au moins un document avant de soumettre votre dossier',
    );
  }

  const { data, error } = await supabase
    .from('provider_profiles')
    .update({
      verification_status: 'pending_verification',
      verification_submitted_at: new Date().toISOString(),
      rejection_reason: null,
    })
    .eq('id', profile.id)
    .select('*')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de la soumission du dossier');
  }

  // Notify all admins? Notifications target users; admins see the queue in
  // the dashboard. Record history only.
  return data;
}

export async function listMyVerificationHistory(
  supabase: AdminClient,
  userId: string,
) {
  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!profile) {
    throw new NotFoundError('Provider profile');
  }

  const { data, error } = await supabase
    .from('provider_verification_history')
    .select('id, from_status, to_status, reason, created_at')
    .eq('provider_id', profile.id)
    .order('created_at', { ascending: false });

  if (error) {
    throw new ValidationError('Failed to list verification history');
  }
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

export interface WeeklyAvailabilityInput {
  dayOfWeek: number; // 0 = Monday … 6 = Sunday
  startTime: string; // HH:MM
  endTime: string; // HH:MM
}

export async function listWeeklyAvailability(
  supabase: AdminClient,
  userId: string,
) {
  const profileId = await requireProviderId(supabase, userId);
  const { data, error } = await supabase
    .from('provider_availability')
    .select('id, day_of_week, start_time, end_time, is_active')
    .eq('provider_id', profileId)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });

  if (error) {
    throw new ValidationError('Failed to list availability');
  }
  return data ?? [];
}

export async function addWeeklyAvailability(
  supabase: AdminClient,
  userId: string,
  input: WeeklyAvailabilityInput,
) {
  const profileId = await requireProviderId(supabase, userId);

  if (input.endTime <= input.startTime) {
    throw new ValidationError('L\'heure de fin doit être après l\'heure de début');
  }

  const { data, error } = await supabase
    .from('provider_availability')
    .insert({
      provider_id: profileId,
      day_of_week: input.dayOfWeek,
      start_time: input.startTime,
      end_time: input.endTime,
    })
    .select('id, day_of_week, start_time, end_time, is_active')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new ConflictError('Créneau déjà défini');
    }
    throw new ValidationError('Échec de l\'ajout du créneau');
  }
  return data;
}

export async function updateWeeklyAvailability(
  supabase: AdminClient,
  userId: string,
  availabilityId: string,
  input: Partial<WeeklyAvailabilityInput> & { isActive?: boolean },
) {
  const profileId = await requireProviderId(supabase, userId);

  const { data: existing } = await supabase
    .from('provider_availability')
    .select('id')
    .eq('id', availabilityId)
    .eq('provider_id', profileId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError('Availability', availabilityId);
  }

  const { data, error } = await supabase
    .from('provider_availability')
    .update({
      ...(input.dayOfWeek !== undefined ? { day_of_week: input.dayOfWeek } : {}),
      ...(input.startTime !== undefined ? { start_time: input.startTime } : {}),
      ...(input.endTime !== undefined ? { end_time: input.endTime } : {}),
      ...(input.isActive !== undefined ? { is_active: input.isActive } : {}),
    })
    .eq('id', availabilityId)
    .select('id, day_of_week, start_time, end_time, is_active')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de la mise à jour du créneau');
  }
  return data;
}

export async function deleteWeeklyAvailability(
  supabase: AdminClient,
  userId: string,
  availabilityId: string,
): Promise<void> {
  const profileId = await requireProviderId(supabase, userId);
  const { error } = await supabase
    .from('provider_availability')
    .delete()
    .eq('id', availabilityId)
    .eq('provider_id', profileId);

  if (error) {
    throw new ValidationError('Échec de la suppression du créneau');
  }
}

export interface UnavailableDateInput {
  startDate: string; // YYYY-MM-DD
  endDate: string;
  reason?: string;
}

export async function listUnavailableDates(
  supabase: AdminClient,
  userId: string,
) {
  const profileId = await requireProviderId(supabase, userId);
  const { data, error } = await supabase
    .from('provider_unavailable_dates')
    .select('id, start_date, end_date, reason')
    .eq('provider_id', profileId)
    .gte('end_date', new Date().toISOString().slice(0, 10))
    .order('start_date', { ascending: true });

  if (error) {
    throw new ValidationError('Failed to list unavailable dates');
  }
  return data ?? [];
}

export async function addUnavailableDate(
  supabase: AdminClient,
  userId: string,
  input: UnavailableDateInput,
) {
  const profileId = await requireProviderId(supabase, userId);

  if (input.endDate < input.startDate) {
    throw new ValidationError('Date de fin invalide');
  }

  const { data, error } = await supabase
    .from('provider_unavailable_dates')
    .insert({
      provider_id: profileId,
      start_date: input.startDate,
      end_date: input.endDate,
      reason: input.reason ?? null,
    })
    .select('id, start_date, end_date, reason')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de l\'ajout de la période d\'indisponibilité');
  }
  return data;
}

export async function deleteUnavailableDate(
  supabase: AdminClient,
  userId: string,
  dateId: string,
): Promise<void> {
  const profileId = await requireProviderId(supabase, userId);
  const { error } = await supabase
    .from('provider_unavailable_dates')
    .delete()
    .eq('id', dateId)
    .eq('provider_id', profileId);

  if (error) {
    throw new ValidationError('Échec de la suppression');
  }
}

/** Public slot availability for a service on a date range. */
export async function getAvailableSlots(
  supabase: AdminClient,
  serviceId: string,
  dateFrom: string,
  dateTo: string,
) {
  const { data: service } = await supabase
    .from('services')
    .select('id, provider_id')
    .eq('id', serviceId)
    .maybeSingle();

  if (!service) {
    throw new NotFoundError('Service', serviceId);
  }

  const { data, error } = await supabase.rpc('compute_available_slots', {
    p_provider_id: service.provider_id,
    p_date_from: dateFrom,
    p_date_to: dateTo,
  });

  if (error) {
    throw new ValidationError('Failed to compute slots');
  }
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Payment account (payout onboarding)
// ---------------------------------------------------------------------------

export interface PaymentAccountInput {
  payoutMethod: 'orange_money' | 'wave' | 'moov_money' | 'bank';
  payoutDestination: string; // full number/IBAN — stored masked upstream by provider
}

/**
 * Provider submits payout account details. Because PayDunya sub-account
 * onboarding via API is UNVERIFIED for this merchant (see
 * docs/PAYMENT_PROVIDERS.md), the account is moved to `ready` only after an
 * administrator confirms the onboarding in the provider's merchant console
 * (audited action). The raw destination is never stored in Natch: the
 * provider enters it in the merchant console; Natch stores a masked hint.
 */
export async function submitPayoutAccount(
  supabase: AdminClient,
  userId: string,
  input: PaymentAccountInput,
) {
  const profileId = await requireProviderId(supabase, userId);

  const { data: profile } = await supabase
    .from('provider_profiles')
    .select('verification_status')
    .eq('id', profileId)
    .maybeSingle();

  if (profile?.verification_status !== 'verified') {
    throw new ConflictError(
      'Votre compte doit être vérifié avant de configurer un compte de paiement',
    );
  }

  const masked = maskDestination(input.payoutDestination);

  const { data, error } = await supabase
    .from('provider_payment_accounts')
    .upsert(
      {
        provider_id: profileId,
        payout_method: input.payoutMethod,
        payout_destination_masked: masked,
        account_status: 'pending',
      },
      { onConflict: 'provider_id' },
    )
    .select('*')
    .single();

  if (error || !data) {
    throw new ValidationError('Échec de la configuration du compte de paiement');
  }
  return data;
}

function maskDestination(destination: string): string {
  const cleaned = destination.replace(/\s/g, '');
  if (cleaned.length <= 4) return '****';
  return `${cleaned.slice(0, 2)}${'*'.repeat(Math.min(cleaned.length - 4, 8))}${cleaned.slice(-2)}`;
}

export async function getMyPaymentAccount(supabase: AdminClient, userId: string) {
  const profileId = await requireProviderId(supabase, userId);
  const { data, error } = await supabase
    .from('provider_payment_accounts')
    .select('*')
    .eq('provider_id', profileId)
    .maybeSingle();

  if (error) {
    throw new ValidationError('Failed to load payment account');
  }
  return data;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export async function getProviderDashboard(supabase: AdminClient, userId: string) {
  const profile = await getMyProviderProfile(supabase, userId);
  const profileId = profile.id;

  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const in7Days = new Date(now.getTime() + 7 * 24 * 3600 * 1000);

  const [pendingRes, todayRes, upcomingRes, activeRes, completedRes, balance, reviewsRes] =
    await Promise.all([
      supabase
        .from('bookings')
        .select('id, booking_number, scheduled_start_at, total_amount_xof, status, created_at, customer:users!bookings_customer_id_fkey ( user_profiles ( first_name, last_name, avatar_url ) )', { count: 'exact' })
        .eq('provider_id', profileId)
        .eq('status', 'pending')
        .order('created_at', { ascending: true }),
      supabase
        .from('bookings')
        .select('id, booking_number, scheduled_start_at, scheduled_end_at, status, total_amount_xof, customer:users!bookings_customer_id_fkey ( user_profiles ( first_name, last_name ) )')
        .eq('provider_id', profileId)
        .in('status', ['confirmed', 'in_progress'])
        .gte('scheduled_start_at', startOfToday.toISOString())
        .lte('scheduled_start_at', endOfToday.toISOString())
        .order('scheduled_start_at', { ascending: true }),
      supabase
        .from('bookings')
        .select('id, booking_number, scheduled_start_at, status, total_amount_xof')
        .eq('provider_id', profileId)
        .eq('status', 'confirmed')
        .gt('scheduled_start_at', endOfToday.toISOString())
        .lte('scheduled_start_at', in7Days.toISOString())
        .order('scheduled_start_at', { ascending: true }),
      supabase
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('provider_id', profileId)
        .eq('status', 'in_progress'),
      supabase
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('provider_id', profileId)
        .eq('status', 'completed'),
      getProviderBalance(supabase, profileId),
      supabase
        .from('reviews')
        .select('id, rating, title_fr, comment_fr, created_at, customer:users!reviews_customer_id_fkey ( user_profiles ( first_name, last_name, avatar_url ) )')
        .eq('provider_id', profileId)
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

  return {
    profile: {
      id: profile.id,
      businessName: profile.business_name,
      verificationStatus: profile.verification_status,
      rejectionReason: profile.rejection_reason,
      averageRating: profile.average_rating,
      totalReviews: profile.total_reviews,
      isAvailable: profile.is_available,
    },
    paymentAccount: profile.payment_account,
    counters: {
      pendingRequests: pendingRes.count ?? 0,
      activeBookings: activeRes.count ?? 0,
      completedBookings: completedRes.count ?? 0,
    },
    pendingRequests: pendingRes.data ?? [],
    todayBookings: todayRes.data ?? [],
    upcomingBookings: upcomingRes.data ?? [],
    balance,
    recentReviews: reviewsRes.data ?? [],
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function requireProviderId(supabase: AdminClient, userId: string): Promise<string> {
  const { data } = await supabase
    .from('provider_profiles')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();

  if (!data) {
    throw new NotFoundError('Provider profile');
  }
  return data.id;
}