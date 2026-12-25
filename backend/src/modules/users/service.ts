import { getSupabaseAdmin, createSupabaseClient } from '../../shared/supabase.js';
import { logger } from '../../shared/logger.js';
import { NotFoundError, ValidationError, AuthorizationError } from '../../shared/errors.js';

export async function getProfile(userId: string, accessToken: string) {
  const supabase = createSupabaseClient(accessToken);
  
  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id, email, role, email_verified, phone, phone_verified, last_login_at, created_at')
    .eq('id', userId)
    .single();

  if (userError || !user) {
    throw new NotFoundError('User');
  }

  const { data: profile } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('user_id', userId)
    .single();

  return {
    ...user,
    profile,
  };
}

export async function updateProfile(
  userId: string,
  accessToken: string,
  input: {
    firstName?: string;
    lastName?: string;
    avatarUrl?: string | null;
    dateOfBirth?: string | null;
    gender?: string | null;
    notificationPreferences?: Record<string, unknown>;
  }
) {
  const supabase = createSupabaseClient(accessToken);

  const updates: Record<string, unknown> = {};
  
  if (input.firstName !== undefined) updates.first_name = input.firstName;
  if (input.lastName !== undefined) updates.last_name = input.lastName;
  if (input.avatarUrl !== undefined) updates.avatar_url = input.avatarUrl;
  if (input.dateOfBirth !== undefined) updates.date_of_birth = input.dateOfBirth;
  if (input.gender !== undefined) updates.gender = input.gender;
  if (input.notificationPreferences !== undefined) {
    updates.notification_preferences = input.notificationPreferences;
  }

  if (Object.keys(updates).length === 0) {
    throw new ValidationError('No fields to update');
  }

  const { data, error } = await supabase
    .from('user_profiles')
    .update(updates)
    .eq('user_id', userId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to update profile');
    throw new ValidationError('Failed to update profile');
  }

  return data;
}

export async function deleteAccount(userId: string, accessToken: string) {
  const supabase = createSupabaseClient(accessToken);
  
  // Soft delete - mark as deleted
  const { error } = await supabase
    .from('users')
    .update({ 
      deleted_at: new Date().toISOString(),
      is_active: false,
    })
    .eq('id', userId);

  if (error) {
    logger.error({ err: error }, 'Failed to delete account');
    throw new ValidationError('Failed to delete account');
  }

  // Also revoke all sessions
  await supabase.auth.admin.signOut(userId);
}

export async function getAddresses(userId: string, accessToken: string) {
  const supabase = createSupabaseClient(accessToken);
  
  const { data, error } = await supabase
    .from('booking_addresses')
    .select('*')
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    logger.error({ err: error }, 'Failed to get addresses');
    throw new ValidationError('Failed to get addresses');
  }

  return data || [];
}

export async function createAddress(
  userId: string,
  accessToken: string,
  input: {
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
  }
) {
  const supabase = createSupabaseClient(accessToken);

  // If setting as default, unset other defaults
  if (input.isDefault) {
    await supabase
      .from('booking_addresses')
      .update({ is_default: false })
      .eq('user_id', userId);
  }

  const { data, error } = await supabase
    .from('booking_addresses')
    .insert({
      user_id: userId,
      label: input.label,
      recipient_name: input.recipientName,
      phone: input.phone,
      address_line_1: input.addressLine1,
      address_line_2: input.addressLine2,
      city: input.city,
      region: input.region,
      postal_code: input.postalCode,
      country: input.country || 'SN',
      latitude: input.latitude,
      longitude: input.longitude,
      is_default: input.isDefault || false,
    })
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to create address');
    throw new ValidationError('Failed to create address');
  }

  return data;
}

export async function updateAddress(
  userId: string,
  addressId: string,
  accessToken: string,
  input: Partial<{
    label: string;
    recipientName: string;
    phone: string;
    addressLine1: string;
    addressLine2: string;
    city: string;
    region: string;
    postalCode: string;
    country: string;
    latitude: number;
    longitude: number;
    isDefault: boolean;
  }>
) {
  const supabase = createSupabaseClient(accessToken);

  // Verify ownership
  const { data: existing } = await supabase
    .from('booking_addresses')
    .select('id')
    .eq('id', addressId)
    .eq('user_id', userId)
    .single();

  if (!existing) {
    throw new NotFoundError('Address');
  }

  // If setting as default, unset other defaults
  if (input.isDefault) {
    await supabase
      .from('booking_addresses')
      .update({ is_default: false })
      .eq('user_id', userId);
  }

  const updates: Record<string, unknown> = {};
  if (input.label !== undefined) updates.label = input.label;
  if (input.recipientName !== undefined) updates.recipient_name = input.recipientName;
  if (input.phone !== undefined) updates.phone = input.phone;
  if (input.addressLine1 !== undefined) updates.address_line_1 = input.addressLine1;
  if (input.addressLine2 !== undefined) updates.address_line_2 = input.addressLine2;
  if (input.city !== undefined) updates.city = input.city;
  if (input.region !== undefined) updates.region = input.region;
  if (input.postalCode !== undefined) updates.postal_code = input.postalCode;
  if (input.country !== undefined) updates.country = input.country;
  if (input.latitude !== undefined) updates.latitude = input.latitude;
  if (input.longitude !== undefined) updates.longitude = input.longitude;
  if (input.isDefault !== undefined) updates.is_default = input.isDefault;

  const { data, error } = await supabase
    .from('booking_addresses')
    .update(updates)
    .eq('id', addressId)
    .select()
    .single();

  if (error) {
    logger.error({ err: error }, 'Failed to update address');
    throw new ValidationError('Failed to update address');
  }

  return data;
}

export async function deleteAddress(
  userId: string,
  addressId: string,
  accessToken: string
) {
  const supabase = createSupabaseClient(accessToken);

  const { error } = await supabase
    .from('booking_addresses')
    .delete()
    .eq('id', addressId)
    .eq('user_id', userId);

  if (error) {
    logger.error({ err: error }, 'Failed to delete address');
    throw new ValidationError('Failed to delete address');
  }
}