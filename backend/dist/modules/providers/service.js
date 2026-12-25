import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, ConflictError } from '../../shared/errors.js';
import { config } from '../../config/index.js';
export async function getProviderProfile(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    const { data: provider, error } = await supabase
        .from('provider_profiles')
        .select(`
      *,
      user:users!inner(id, email, role, email_verified),
      payment_account:provider_payment_accounts(*)
    `)
        .eq('user_id', providerId)
        .single();
    if (error || !provider) {
        throw new NotFoundError('Provider profile');
    }
    return provider;
}
export async function updateProviderProfile(providerId, accessToken, input) {
    const supabase = createSupabaseClient(accessToken);
    const updates = {};
    if (input.businessName !== undefined)
        updates.business_name = input.businessName;
    if (input.description !== undefined)
        updates.description = input.description;
    if (input.coverageRadiusKm !== undefined)
        updates.coverage_radius_km = input.coverageRadiusKm;
    if (input.baseLatitude !== undefined)
        updates.base_latitude = input.baseLatitude;
    if (input.baseLongitude !== undefined)
        updates.base_longitude = input.baseLongitude;
    if (input.isAvailable !== undefined)
        updates.is_available = input.isAvailable;
    const { data, error } = await supabase
        .from('provider_profiles')
        .update(updates)
        .eq('user_id', providerId)
        .select()
        .single();
    if (error) {
        logger.error({ err: error }, 'Failed to update provider profile');
        throw new ValidationError('Failed to update provider profile');
    }
    return data;
}
export async function submitVerificationDocuments(providerId, accessToken, documents) {
    const supabase = createSupabaseClient(accessToken);
    // Check provider exists
    const { data: provider } = await supabase
        .from('provider_profiles')
        .select('verification_status')
        .eq('user_id', providerId)
        .single();
    if (!provider) {
        throw new NotFoundError('Provider profile');
    }
    if (provider.verification_status === 'verified') {
        throw new ConflictError('Provider is already verified');
    }
    // Insert documents
    const { data, error } = await supabase
        .from('provider_verification_documents')
        .insert(documents.map(doc => ({
        provider_id: providerId,
        document_type: doc.documentType,
        file_url: doc.fileUrl,
        file_name: doc.fileName,
        mime_type: doc.mimeType,
        file_size_bytes: doc.fileSizeBytes,
        status: 'pending',
    })))
        .select();
    if (error) {
        logger.error({ err: error }, 'Failed to submit verification documents');
        throw new ValidationError('Failed to submit documents');
    }
    // Update provider status to pending_verification
    await supabase
        .from('provider_profiles')
        .update({
        verification_status: 'pending_verification',
        verification_submitted_at: new Date().toISOString(),
    })
        .eq('user_id', providerId);
    return data;
}
export async function getVerificationDocuments(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    const { data, error } = await supabase
        .from('provider_verification_documents')
        .select('*')
        .eq('provider_id', providerId)
        .order('created_at', { ascending: false });
    if (error) {
        logger.error({ err: error }, 'Failed to get verification documents');
        throw new ValidationError('Failed to get documents');
    }
    return data || [];
}
export async function createPaymentAccountOnboarding(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    // Get or create payment account
    let { data: paymentAccount } = await supabase
        .from('provider_payment_accounts')
        .select('*')
        .eq('provider_id', providerId)
        .single();
    if (!paymentAccount) {
        // Get provider email
        const { data: user } = await supabase
            .from('users')
            .select('email')
            .eq('id', providerId)
            .single();
        if (!user) {
            throw new NotFoundError('User');
        }
        // Save payment account record (PayDunya onboarding will be completed externally)
        const { data: newAccount, error } = await supabase
            .from('provider_payment_accounts')
            .insert({
            provider_id: providerId,
            paydunya_account_id: null,
            account_type: 'paydunya',
            onboarding_complete: false,
        })
            .select()
            .single();
        if (error) {
            logger.error({ err: error }, 'Failed to save payment account');
            throw new ValidationError('Failed to create payment account');
        }
        paymentAccount = newAccount;
    }
    // Return onboarding link (to be implemented by PayDunya provider)
    return {
        onboardingUrl: `${config.apiUrl}/provider/payment-account/onboarding`,
        expiresAt: new Date(Date.now() + 86400000).toISOString(), // 24 hours
    };
}
export async function getPaymentAccountStatus(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    const { data, error } = await supabase
        .from('provider_payment_accounts')
        .select('*')
        .eq('provider_id', providerId)
        .single();
    if (error || !data) {
        return null;
    }
    return data;
}
export async function syncPaymentAccount(providerId) {
    const supabase = getSupabaseAdmin();
    const { data: paymentAccount } = await supabase
        .from('provider_payment_accounts')
        .select('*')
        .eq('provider_id', providerId)
        .single();
    if (!paymentAccount) {
        return null;
    }
    // This would be called from webhook or cron job
    return paymentAccount;
}
export async function addWeeklyAvailability(providerId, accessToken, input) {
    const supabase = createSupabaseClient(accessToken);
    // Validate time range
    const start = input.startTime;
    const end = input.endTime;
    if (start >= end) {
        throw new ValidationError('Start time must be before end time');
    }
    const { data, error } = await supabase
        .from('provider_availability')
        .insert({
        provider_id: providerId,
        day_of_week: input.dayOfWeek,
        start_time: input.startTime,
        end_time: input.endTime,
    })
        .select()
        .single();
    if (error) {
        if (error.code === '23505') { // Unique violation
            throw new ConflictError('This availability slot already exists');
        }
        logger.error({ err: error }, 'Failed to add availability');
        throw new ValidationError('Failed to add availability');
    }
    return data;
}
export async function removeWeeklyAvailability(providerId, accessToken, availabilityId) {
    const supabase = createSupabaseClient(accessToken);
    const { error } = await supabase
        .from('provider_availability')
        .delete()
        .eq('id', availabilityId)
        .eq('provider_id', providerId);
    if (error) {
        logger.error({ err: error }, 'Failed to remove availability');
        throw new ValidationError('Failed to remove availability');
    }
}
export async function getWeeklyAvailability(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    const { data, error } = await supabase
        .from('provider_availability')
        .select('*')
        .eq('provider_id', providerId)
        .eq('is_active', true)
        .order('day_of_week')
        .order('start_time');
    if (error) {
        logger.error({ err: error }, 'Failed to get availability');
        throw new ValidationError('Failed to get availability');
    }
    return data || [];
}
export async function addUnavailableDates(providerId, accessToken, input) {
    const supabase = createSupabaseClient(accessToken);
    const { data, error } = await supabase
        .from('provider_unavailable_dates')
        .insert({
        provider_id: providerId,
        start_date: input.startDate,
        end_date: input.endDate,
        reason: input.reason,
    })
        .select()
        .single();
    if (error) {
        logger.error({ err: error }, 'Failed to add unavailable dates');
        throw new ValidationError('Failed to add unavailable dates');
    }
    return data;
}
export async function removeUnavailableDates(providerId, accessToken, unavailableId) {
    const supabase = createSupabaseClient(accessToken);
    const { error } = await supabase
        .from('provider_unavailable_dates')
        .delete()
        .eq('id', unavailableId)
        .eq('provider_id', providerId);
    if (error) {
        logger.error({ err: error }, 'Failed to remove unavailable dates');
        throw new ValidationError('Failed to remove unavailable dates');
    }
}
export async function getUnavailableDates(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    const { data, error } = await supabase
        .from('provider_unavailable_dates')
        .select('*')
        .eq('provider_id', providerId)
        .gte('end_date', new Date().toISOString().split('T')[0])
        .order('start_date');
    if (error) {
        logger.error({ err: error }, 'Failed to get unavailable dates');
        throw new ValidationError('Failed to get unavailable dates');
    }
    return data || [];
}
export async function getProviderDashboard(providerId, accessToken) {
    const supabase = createSupabaseClient(accessToken);
    // Get today's bookings
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const [todayBookings, pendingBookings, upcomingBookings, earnings, recentReviews] = await Promise.all([
        // Today's bookings
        supabase
            .from('bookings')
            .select(`
        *,
        service:services(title_fr, primary_image:service_images!inner(image_url)),
        customer:users!bookings_customer_id_fkey(id, email, user_profiles(first_name, last_name, avatar_url))
      `)
            .eq('provider_id', providerId)
            .gte('scheduled_start_at', today.toISOString())
            .lt('scheduled_start_at', tomorrow.toISOString())
            .in('status', ['confirmed', 'in_progress'])
            .order('scheduled_start_at'),
        // Pending requests
        supabase
            .from('bookings')
            .select(`
        *,
        service:services(title_fr),
        customer:users!bookings_customer_id_fkey(id, email, user_profiles(first_name, last_name))
      `)
            .eq('provider_id', providerId)
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(10),
        // Upcoming (next 7 days)
        supabase
            .from('bookings')
            .select(`
        *,
        service:services(title_fr),
        customer:users!bookings_customer_id_fkey(user_profiles(first_name, last_name))
      `)
            .eq('provider_id', providerId)
            .gte('scheduled_start_at', tomorrow.toISOString())
            .lt('scheduled_start_at', new Date(tomorrow.getTime() + 7 * 86400000).toISOString())
            .in('status', ['confirmed'])
            .order('scheduled_start_at')
            .limit(10),
        // Earnings summary
        supabase
            .from('payouts')
            .select('amount_xof, status')
            .eq('provider_id', providerId),
        // Recent reviews
        supabase
            .from('reviews')
            .select(`
        *,
        service:services(title_fr),
        customer:users!reviews_customer_id_fkey(user_profiles(first_name, last_name))
      `)
            .eq('provider_id', providerId)
            .order('created_at', { ascending: false })
            .limit(5),
    ]);
    const totalEarnings = earnings.data?.reduce((sum, p) => sum + p.amount_xof, 0) || 0;
    const pendingPayouts = earnings.data?.filter(p => p.status === 'pending' || p.status === 'processing')
        .reduce((sum, p) => sum + p.amount_xof, 0) || 0;
    const availableBalance = totalEarnings - pendingPayouts;
    return {
        todayBookings: todayBookings.data || [],
        pendingBookings: pendingBookings.data || [],
        upcomingBookings: upcomingBookings.data || [],
        earnings: {
            totalEarningsXof: totalEarnings,
            pendingPayoutsXof: pendingPayouts,
            availableBalanceXof: Math.max(0, availableBalance),
            thisMonthXof: 0, // Would calculate from date range
        },
        recentReviews: recentReviews.data || [],
    };
}
//# sourceMappingURL=service.js.map