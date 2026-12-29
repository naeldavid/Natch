/**
 * Users module: profile, addresses, favorites, recently viewed and account
 * deletion.
 *
 * Account deletion is a SOFT delete: financial records (bookings, payments,
 * ledger, payouts) are preserved for legal and accounting obligations, while
 * the account is deactivated and personal profile fields are anonymized.
 */

import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import { loadUserDto, type UserDto } from '../auth/service.js';
import type { Json } from '../../types/database.js';

export async function getMyProfile(userId: string): Promise<UserDto & { phone: string | null }> {
  const supabase = getSupabaseAdmin();
  const user = await loadUserDto(supabase, userId);
  const { data: userRow } = await supabase
    .from('users')
    .select('phone')
    .eq('id', userId)
    .maybeSingle();

  return { ...user, phone: userRow?.phone ?? null };
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  phone?: string;
  avatarUrl?: string;
  dateOfBirth?: string;
  gender?: 'male' | 'female' | 'other';
  notificationPreferences?: Record<string, unknown>;
  privacySettings?: Record<string, unknown>;
}

export async function updateMyProfile(
  userId: string,
  input: UpdateProfileInput,
): Promise<UserDto> {
  const supabase = getSupabaseAdmin();

  if (input.firstName !== undefined || input.lastName !== undefined) {
    const { data: current } = await supabase
      .from('user_profiles')
      .select('first_name, last_name')
      .eq('user_id', userId)
      .maybeSingle();

    await supabase
      .from('user_profiles')
      .update({
        first_name: input.firstName ?? current?.first_name ?? null,
        last_name: input.lastName ?? current?.last_name ?? null,
      })
      .eq('user_id', userId);
  }

  if (input.avatarUrl !== undefined || input.dateOfBirth !== undefined || input.gender !== undefined) {
    await supabase
      .from('user_profiles')
      .update({
        ...(input.avatarUrl !== undefined ? { avatar_url: input.avatarUrl } : {}),
        ...(input.dateOfBirth !== undefined ? { date_of_birth: input.dateOfBirth } : {}),
        ...(input.gender !== undefined ? { gender: input.gender } : {}),
      })
      .eq('user_id', userId);
  }

  if (input.notificationPreferences !== undefined) {
    await supabase
      .from('user_profiles')
      .update({
        notification_preferences: input.notificationPreferences as NonNullable<Json>,
      })
      .eq('user_id', userId);
  }

  if (input.privacySettings !== undefined) {
    await supabase
      .from('user_profiles')
      .update({ privacy_settings: input.privacySettings as NonNullable<Json> })
      .eq('user_id', userId);
  }

  if (input.phone !== undefined) {
    await supabase.from('users').update({ phone: input.phone }).eq('id', userId);
  }

  return loadUserDto(supabase, userId);
}

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

export async function listAddresses(userId: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('booking_addresses')
    .select('*')
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: true });

  if (error) {
    throw new ValidationError('Failed to list addresses');
  }
  return data ?? [];
}

export interface AddressInput {
  label?: string;
  recipientName?: string;
  phone?: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  region?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  isDefault?: boolean;
}

export async function createAddress(userId: string, input: AddressInput) {
  const supabase = getSupabaseAdmin();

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
      label: input.label ?? null,
      recipient_name: input.recipientName ?? null,
      phone: input.phone ?? null,
      address_line_1: input.addressLine1,
      address_line_2: input.addressLine2 ?? null,
      city: input.city,
      region: input.region ?? null,
      postal_code: input.postalCode ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      is_default: input.isDefault ?? false,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new ValidationError('Failed to create address');
  }
  return data;
}

export async function updateAddress(userId: string, addressId: string, input: Partial<AddressInput>) {
  const supabase = getSupabaseAdmin();

  const { data: existing } = await supabase
    .from('booking_addresses')
    .select('id')
    .eq('id', addressId)
    .eq('user_id', userId)
    .maybeSingle();

  if (!existing) {
    throw new NotFoundError('Address', addressId);
  }

  if (input.isDefault) {
    await supabase
      .from('booking_addresses')
      .update({ is_default: false })
      .eq('user_id', userId);
  }

  const { data, error } = await supabase
    .from('booking_addresses')
    .update({
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.recipientName !== undefined ? { recipient_name: input.recipientName } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.addressLine1 !== undefined ? { address_line_1: input.addressLine1 } : {}),
      ...(input.addressLine2 !== undefined ? { address_line_2: input.addressLine2 } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.region !== undefined ? { region: input.region } : {}),
      ...(input.postalCode !== undefined ? { postal_code: input.postalCode } : {}),
      ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
      ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
      ...(input.isDefault !== undefined ? { is_default: input.isDefault } : {}),
    })
    .eq('id', addressId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new ValidationError('Failed to update address');
  }
  return data;
}

export async function deleteAddress(userId: string, addressId: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('booking_addresses')
    .delete()
    .eq('id', addressId)
    .eq('user_id', userId);

  if (error) {
    throw new ValidationError('Failed to delete address');
  }
}

// ---------------------------------------------------------------------------
// Favorites & recently viewed
// ---------------------------------------------------------------------------

export async function listFavorites(userId: string, targetType?: 'service' | 'provider') {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('favorites')
    .select('id, target_type, target_id, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (targetType) {
    query = query.eq('target_type', targetType);
  }

  const { data, error } = await query;
  if (error) {
    throw new ValidationError('Failed to list favorites');
  }
  return data ?? [];
}

export async function addFavorite(
  userId: string,
  targetType: 'service' | 'provider',
  targetId: string,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('favorites')
    .upsert(
      { user_id: userId, target_type: targetType, target_id: targetId },
      { onConflict: 'user_id,target_type,target_id', ignoreDuplicates: true },
    );

  if (error) {
    throw new ValidationError('Failed to add favorite');
  }
}

export async function removeFavorite(
  userId: string,
  favoriteId: string,
): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('favorites')
    .delete()
    .eq('id', favoriteId)
    .eq('user_id', userId);

  if (error) {
    throw new ValidationError('Failed to remove favorite');
  }
}

export async function recordRecentlyViewed(userId: string, serviceId: string): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { error } = await supabase
    .from('recently_viewed')
    .upsert(
      { user_id: userId, service_id: serviceId, viewed_at: new Date().toISOString() },
      { onConflict: 'user_id,service_id' },
    );

  if (error) {
    // Best effort — never fail the request because of analytics.
    return;
  }

  // Keep at most 50 entries per user.
  const { data: stale } = await supabase
    .from('recently_viewed')
    .select('service_id')
    .eq('user_id', userId)
    .order('viewed_at', { ascending: false })
    .range(50, 1000);

  if (stale && stale.length > 0) {
    await supabase
      .from('recently_viewed')
      .delete()
      .eq('user_id', userId)
      .in('service_id', stale.map((s) => s.service_id));
  }
}

export async function listRecentlyViewed(userId: string, limit = 20) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('recently_viewed')
    .select('service_id, viewed_at, service:services ( id, title_fr, base_price_xof, pricing_model, moderation_status, provider_id )')
    .eq('user_id', userId)
    .order('viewed_at', { ascending: false })
    .limit(limit);

  if (error) {
    throw new ValidationError('Failed to list recently viewed');
  }
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Account deletion (soft)
// ---------------------------------------------------------------------------

export async function deleteAccount(userId: string): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { data: user } = await supabase
    .from('users')
    .select('id, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (!user) {
    throw new NotFoundError('User', userId);
  }
  if (!user.is_active) {
    throw new ConflictError('Ce compte est déjà désactivé');
  }

  // Anonymize personal profile data (financial records are preserved by design).
  await supabase
    .from('user_profiles')
    .update({
      first_name: null,
      last_name: null,
      avatar_url: null,
      date_of_birth: null,
      gender: null,
    })
    .eq('user_id', userId);

  await supabase
    .from('users')
    .update({
      deleted_at: new Date().toISOString(),
      is_active: false,
      phone: null,
      apple_user_id: null,
    })
    .eq('id', userId);

  // Deactivate provider profiles if any (bookings history stays intact).
  await supabase
    .from('provider_profiles')
    .update({ is_available: false })
    .eq('user_id', userId);

  // Note: the Supabase Auth user is kept (needed to prevent re-registration
  // with the same email and to preserve audit trails). Hard deletion of the
  // auth user can be performed later via a compliance process.
}