import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError, ConflictError } from '../../shared/errors.js';
import { v4 as uuidv4 } from 'uuid';

export interface BookingListItem {
  id: string;
  bookingNumber: string;
  serviceId: string;
  customerId: string;
  providerId: string;
  status: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  actualStartAt: string | null;
  actualEndAt: string | null;
  serviceAddressId: string | null;
  customerNotes: string | null;
  providerNotes: string | null;
  cancellationReason: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  confirmedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  service?: {
    id: string;
    titleFr: string;
    primaryImageUrl: string | null;
  };
  customer?: {
    id: string;
    name: string;
    phone: string;
  };
  provider?: {
    id: string;
    businessName: string;
    avatarUrl: string | null;
  };
  address?: {
    addressLine1: string;
    city: string;
    region: string | null;
  };
  totalAmountXof: number;
  canCancel: boolean;
  canReschedule: boolean;
}

export async function createBooking(
  customerId: string,
  accessToken: string,
  input: {
    serviceId: string;
    scheduledStartAt: string;
    addressId?: string;
    address?: {
      label?: string;
      recipientName?: string;
      phone?: string;
      addressLine1: string;
      addressLine2?: string;
      city: string;
      region?: string;
      postalCode?: string;
      country?: string;
      latitude?: number;
      longitude?: number;
      isDefault?: boolean;
    };
    customerNotes?: string;
    selectedOptions: string[];
    idempotencyKey: string;
  }
): Promise<{ booking: BookingListItem; paymentIntent: { clientSecret: string; amountXof: number } }> {
  const supabase = createSupabaseClient(accessToken);

  // Check idempotency
  const { data: existingBooking } = await supabase
    .from('bookings')
    .select('id')
    .eq('idempotency_key', input.idempotencyKey)
    .single();

  if (existingBooking) {
    throw new ConflictError('Booking with this idempotency key already exists');
  }

  // Get service details
  const { data: service, error: serviceError } = await supabase
    .from('services')
    .select(`
      *,
      provider:provider_profiles!services_provider_id_fkey (
        id,
        business_name,
        verification_status,
        is_available
      ),
      options:service_options (id, additional_price_xof),
      locations:service_locations (id, location_type, travel_fee_xof)
    `)
    .eq('id', input.serviceId)
    .single();

  if (serviceError || !service) {
    throw new NotFoundError('Service');
  }

  if (!service.is_active) {
    throw new ValidationError('Service is not available');
  }

  if (service.provider.verification_status !== 'verified') {
    throw new ValidationError('Provider is not verified');
  }

  if (!service.provider.is_available) {
    throw new ValidationError('Provider is not available');
  }

  // Check availability for the requested time slot
  const startAt = new Date(input.scheduledStartAt);
  const dayOfWeek = startAt.getDay();
  const timeStr = startAt.toTimeString().slice(0, 5);

  const { data: availability } = await supabase
    .from('provider_availability')
    .select('*')
    .eq('provider_id', service.provider.id)
    .eq('day_of_week', dayOfWeek)
    .eq('is_active', true)
    .lte('start_time', timeStr)
    .gte('end_time', timeStr);

  if (!availability || availability.length === 0) {
    throw new ValidationError('Provider is not available at the requested time');
  }

  // Check for unavailable dates
  const dateStr = startAt.toISOString().split('T')[0];
  const { data: unavailable } = await supabase
    .from('provider_unavailable_dates')
    .select('*')
    .eq('provider_id', service.provider.id)
    .lte('start_date', dateStr)
    .gte('end_date', dateStr);

  if (unavailable && unavailable.length > 0) {
    throw new ValidationError('Provider is unavailable on the requested date');
  }

  // Check for conflicting bookings
  const { data: conflicts } = await supabase
    .from('bookings')
    .select('id')
    .eq('provider_id', service.provider.id)
    .in('status', ['pending', 'confirmed', 'in_progress'])
    .lte('scheduled_start_at', new Date(new Date(input.scheduledStartAt).getTime() + (service.estimated_duration_minutes || 60) * 60000).toISOString())
    .gte('scheduled_end_at', input.scheduledStartAt);

  if (conflicts && conflicts.length > 0) {
    throw new ConflictError('Time slot is already booked');
  }

  // Calculate total price
  let totalPrice = service.base_price_xof;
  
  // Add selected options
  if (input.selectedOptions.length > 0) {
    const optionIds = input.selectedOptions;
    const { data: options } = await supabase
      .from('service_options')
      .select('id, additional_price_xof')
      .in('id', optionIds)
      .eq('service_id', input.serviceId);

    if (options) {
      totalPrice += options.reduce((sum, opt) => sum + opt.additional_price_xof, 0);
    }
  }

  // Add travel fee if applicable
  if (service.locations && service.locations.length > 0) {
    const primaryLocation = service.locations.find((l: { is_primary: boolean; location_type: string; travel_fee_xof: number }) => l.is_primary);
    if (primaryLocation && primaryLocation.location_type === 'provider_travels') {
      totalPrice += primaryLocation.travel_fee_xof;
    }
  }

  // Handle address
  let addressId = input.addressId;
  if (!addressId && input.address) {
    const { data: newAddress } = await supabase
      .from('booking_addresses')
      .insert({
        user_id: customerId,
        label: input.address.label,
        recipient_name: input.address.recipientName,
        phone: input.address.phone,
        address_line_1: input.address.addressLine1,
        address_line_2: input.address.addressLine2,
        city: input.address.city,
        region: input.address.region,
        postal_code: input.address.postalCode,
        country: input.address.country ?? 'SN',
        latitude: input.address.latitude,
        longitude: input.address.longitude,
        is_default: input.address.isDefault ?? false,
      })
      .select('id')
      .single();
    
    addressId = newAddress?.id;
  }

  // Calculate end time
  const endAt = new Date(startAt.getTime() + (service.estimated_duration_minutes || 60) * 60000);

  // Create booking
  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .insert({
      customer_id: customerId,
      provider_id: service.provider.id,
      service_id: input.serviceId,
      scheduled_start_at: input.scheduledStartAt,
      scheduled_end_at: endAt.toISOString(),
      service_address_id: addressId,
      customer_notes: input.customerNotes,
      idempotency_key: input.idempotencyKey,
      status: 'pending',
    })
    .select()
    .single();

  if (bookingError || !booking) {
    logger.error({ err: bookingError }, 'Failed to create booking');
    throw new ValidationError('Failed to create booking');
  }

  // Create payment intent
  const { data: paymentIntent } = await supabase
    .from('payments')
    .insert({
      booking_id: booking.id,
      amount_xof: totalPrice,
      status: 'pending',
      idempotency_key: input.idempotencyKey,
    })
    .select('id, client_secret, amount_xof')
    .single();

  return {
    booking: mapBookingToListItem(booking, service, totalPrice),
    paymentIntent: {
      clientSecret: paymentIntent?.client_secret || '',
      amountXof: totalPrice,
    },
  };
}

function mapBookingToListItem(booking: any, service: any, totalAmount: number): BookingListItem {
  return {
    id: booking.id,
    bookingNumber: booking.booking_number,
    serviceId: booking.service_id,
    customerId: booking.customer_id,
    providerId: booking.provider_id,
    status: booking.status,
    scheduledStartAt: booking.scheduled_start_at,
    scheduledEndAt: booking.scheduled_end_at,
    actualStartAt: booking.actual_start_at,
    actualEndAt: booking.actual_end_at,
    serviceAddressId: booking.service_address_id,
    customerNotes: booking.customer_notes,
    providerNotes: booking.provider_notes,
    cancellationReason: booking.cancellation_reason,
    cancelledBy: booking.cancelled_by,
    cancelledAt: booking.cancelled_at,
    confirmedAt: booking.confirmed_at,
    completedAt: booking.completed_at,
    createdAt: booking.created_at,
    updatedAt: booking.updated_at,
    service: service ? { id: service.id, titleFr: service.title_fr, primaryImageUrl: null } : undefined,
    totalAmountXof: totalAmount,
    canCancel: ['pending', 'confirmed'].includes(booking.status),
    canReschedule: ['pending', 'confirmed'].includes(booking.status),
  };
}

export async function getBookingDetail(bookingId: string, accessToken: string): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: booking, error } = await supabase
    .from('bookings')
    .select(`
      *,
      service:services (id, title_fr, primary_image_url),
      customer:users!bookings_customer_id_fkey (id, email, user_profiles (first_name, last_name, avatar_url)),
      provider:provider_profiles!bookings_provider_id_fkey (id, business_name, avatar_url, user:users!inner (email)),
      payment:payments (id, amount_xof, status, paid_at),
      status_history:booking_status_history (from_status, to_status, changed_by, reason, created_at),
      address:booking_addresses (address_line_1, address_line_2, city, region, postal_code, country)
    `)
    .eq('id', bookingId)
    .single();

  if (error || !booking) {
    throw new NotFoundError('Booking');
  }

  return booking;
}

export async function listBookings(
  userId: string,
  accessToken: string,
  params: {
    status?: string;
    role?: 'customer' | 'provider';
    cursor?: string;
    limit?: number;
  }
): Promise<{ data: BookingListItem[]; meta: { pagination: { cursor: string | null; hasMore: boolean; limit: number } } }> {
  const supabase = createSupabaseClient(accessToken);

  const role = params.role || 'customer';
  const column = role === 'customer' ? 'customer_id' : 'provider_id';

  let query = supabase
    .from('bookings')
    .select(`
      *,
      service:services (id, title_fr, primary_image:service_images!inner (image_url)),
      customer:users!bookings_customer_id_fkey (id, email, user_profiles (first_name, last_name, avatar_url)),
      provider:provider_profiles!bookings_provider_id_fkey (id, business_name, avatar_url)
    `, { count: 'exact' })
    .eq(column, userId)
    .order('scheduled_start_at', { ascending: false });

  if (params.status) {
    const statuses = params.status.split(',');
    query = query.in('status', statuses);
  }

  const limit = params.limit ?? 20;
  if (params.cursor) {
    query = query.lt('id', params.cursor);
  }
  query = query.limit(limit + 1);

  const { data, error, count } = await query;

  if (error) {
    logger.error({ err: error }, 'Failed to list bookings');
    throw new ValidationError('Failed to list bookings');
  }

  const bookings = data || [];
  const hasMore = bookings.length > limit;
  const results = hasMore ? bookings.slice(0, limit) : bookings;

  const listItems: BookingListItem[] = results.map(booking => ({
    id: booking.id,
    bookingNumber: booking.booking_number,
    serviceId: booking.service_id,
    customerId: booking.customer_id,
    providerId: booking.provider_id,
    status: booking.status,
    scheduledStartAt: booking.scheduled_start_at,
    scheduledEndAt: booking.scheduled_end_at,
    actualStartAt: booking.actual_start_at,
    actualEndAt: booking.actual_end_at,
    serviceAddressId: booking.service_address_id,
    customerNotes: booking.customer_notes,
    providerNotes: booking.provider_notes,
    cancellationReason: booking.cancellation_reason,
    cancelledBy: booking.cancelled_by,
    cancelledAt: booking.cancelled_at,
    confirmedAt: booking.confirmed_at,
    completedAt: booking.completed_at,
    createdAt: booking.created_at,
    updatedAt: booking.updated_at,
    service: booking.service ? {
      id: booking.service.id,
      titleFr: booking.service.title_fr,
      primaryImageUrl: booking.service.primary_image?.[0]?.image_url || null,
    } : undefined,
    customer: booking.customer ? {
      id: booking.customer.id,
      name: `${booking.customer.user_profiles?.first_name || ''} ${booking.customer.user_profiles?.last_name || ''}`.trim(),
      phone: booking.customer.user_profiles?.phone || '',
    } : undefined,
    provider: booking.provider ? {
      id: booking.provider.id,
      businessName: booking.provider.business_name,
      avatarUrl: booking.provider.avatar_url,
    } : undefined,
    address: booking.address ? {
      addressLine1: booking.address.address_line_1,
      city: booking.address.city,
      region: booking.address.region,
    } : undefined,
    totalAmountXof: booking.payment?.amount_xof || 0,
    canCancel: ['pending', 'confirmed'].includes(booking.status),
    canReschedule: ['pending', 'confirmed'].includes(booking.status),
  }));

  return {
    data: listItems,
    meta: {
      pagination: {
        cursor: hasMore ? results[results.length - 1]?.id || null : null,
        hasMore,
        limit,
      },
    },
  };
}

export async function cancelBooking(
  bookingId: string,
  userId: string,
  accessToken: string,
  reason: string
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .single();

  if (!booking) {
    throw new NotFoundError('Booking');
  }

  // Check permissions
  const isCustomer = booking.customer_id === userId;
  const isProvider = booking.provider_id === userId;

  if (!isCustomer && !isProvider) {
    throw new AuthorizationError('Not authorized to cancel this booking');
  }

  if (!['pending', 'confirmed'].includes(booking.status)) {
    throw new ValidationError('Booking cannot be cancelled in current status');
  }

  const cancelledBy = isCustomer ? 'customer' : 'provider';
  const newStatus = isCustomer ? 'cancelled_by_customer' : 'cancelled_by_provider';

  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: newStatus,
      cancellation_reason: reason,
      cancelled_by: userId,
      cancelled_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to cancel booking');
    throw new ValidationError('Failed to cancel booking');
  }

  // If payment was made, initiate refund
  if (booking.payment?.status === 'succeeded') {
    // Refund logic would go here
  }

  return data;
}

export async function rescheduleBooking(
  bookingId: string,
  userId: string,
  accessToken: string,
  newStartAt: string,
  reason?: string
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .single();

  if (!booking) {
    throw new NotFoundError('Booking');
  }

  // Check permissions
  const isCustomer = booking.customer_id === userId;
  const isProvider = booking.provider_id === userId;

  if (!isCustomer && !isProvider) {
    throw new AuthorizationError('Not authorized to reschedule this booking');
  }

  if (!['pending', 'confirmed'].includes(booking.status)) {
    throw new ValidationError('Booking cannot be rescheduled in current status');
  }

  // Check availability for new time
  const startAt = new Date(newStartAt);
  const dayOfWeek = startAt.getDay();
  const timeStr = startAt.toTimeString().slice(0, 5);

  const { data: availability } = await supabase
    .from('provider_availability')
    .select('*')
    .eq('provider_id', booking.provider_id)
    .eq('day_of_week', dayOfWeek)
    .eq('is_active', true)
    .lte('start_time', timeStr)
    .gte('end_time', timeStr);

  if (!availability || availability.length === 0) {
    throw new ValidationError('Provider is not available at the requested time');
  }

  // Check for conflicts
  const endAt = new Date(startAt.getTime() + 60 * 60000); // Default 60 min
  const { data: conflicts } = await supabase
    .from('bookings')
    .select('id')
    .eq('provider_id', booking.provider_id)
    .in('status', ['pending', 'confirmed', 'in_progress'])
    .lte('scheduled_start_at', endAt.toISOString())
    .gte('scheduled_end_at', newStartAt)
    .neq('id', bookingId);

  if (conflicts && conflicts.length > 0) {
    throw new ConflictError('Time slot is already booked');
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({
      scheduled_start_at: newStartAt,
      scheduled_end_at: endAt.toISOString(),
      customer_notes: reason ? `${booking.customer_notes || ''}\nRescheduled: ${reason}`.trim() : booking.customer_notes,
    })
    .eq('id', bookingId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to reschedule booking');
    throw new ValidationError('Failed to reschedule booking');
  }

  return data;
}

export async function confirmBooking(
  bookingId: string,
  providerId: string,
  accessToken: string,
  providerNotes?: string
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .eq('provider_id', providerId)
    .single();

  if (!booking) {
    throw new NotFoundError('Booking');
  }

  if (booking.status !== 'pending') {
    throw new ValidationError('Booking cannot be confirmed in current status');
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'confirmed',
      provider_notes: providerNotes,
      confirmed_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to confirm booking');
    throw new ValidationError('Failed to confirm booking');
  }

  return data;
}

export async function startBooking(
  bookingId: string,
  providerId: string,
  accessToken: string
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .eq('provider_id', providerId)
    .single();

  if (!booking) {
    throw new NotFoundError('Booking');
  }

  if (booking.status !== 'confirmed') {
    throw new ValidationError('Booking cannot be started in current status');
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'in_progress',
      actual_start_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to start booking');
    throw new ValidationError('Failed to start booking');
  }

  return data;
}

export async function completeBooking(
  bookingId: string,
  providerId: string,
  accessToken: string
): Promise<any> {
  const supabase = createSupabaseClient(accessToken);

  const { data: booking } = await supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .eq('provider_id', providerId)
    .single();

  if (!booking) {
    throw new NotFoundError('Booking');
  }

  if (booking.status !== 'in_progress') {
    throw new ValidationError('Booking cannot be completed in current status');
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'completed',
      actual_end_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    })
    .eq('id', bookingId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to complete booking');
    throw new ValidationError('Failed to complete booking');
  }

  return data;
}