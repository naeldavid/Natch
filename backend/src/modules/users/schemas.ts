import { z } from 'zod';

export const updateProfileSchema = z.object({
  firstName: z.string().min(1).max(80).optional(),
  lastName: z.string().min(1).max(80).optional(),
  phone: z.string().regex(/^\+?[0-9 ]{8,20}$/, 'Numéro invalide').optional(),
  avatarUrl: z.string().url().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  gender: z.enum(['male', 'female', 'other']).optional(),
  notificationPreferences: z.record(z.unknown()).optional(),
  privacySettings: z.record(z.unknown()).optional(),
});

export const createAddressSchema = z.object({
  label: z.string().max(60).optional(),
  recipientName: z.string().max(120).optional(),
  phone: z.string().max(30).optional(),
  addressLine1: z.string().min(3).max(200),
  addressLine2: z.string().max(200).optional(),
  city: z.string().min(1).max(100),
  region: z.string().max(100).optional(),
  postalCode: z.string().max(20).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  isDefault: z.boolean().optional(),
});

export const updateAddressSchema = createAddressSchema.partial();

export const favoriteSchema = z.object({
  targetType: z.enum(['service', 'provider']),
  targetId: z.string().uuid(),
});

export const recentlyViewedSchema = z.object({
  serviceId: z.string().uuid(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateAddressInput = z.infer<typeof createAddressSchema>;