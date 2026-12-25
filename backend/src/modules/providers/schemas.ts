import { z } from 'zod';

export const updateProviderProfileSchema = z.object({
  businessName: z.string().max(200).optional(),
  description: z.string().optional(),
  coverageRadiusKm: z.number().int().min(1).max(200).optional(),
  baseLatitude: z.number().min(-90).max(90).optional(),
  baseLongitude: z.number().min(-180).max(180).optional(),
  isAvailable: z.boolean().optional(),
});

export const uploadVerificationDocumentSchema = z.object({
  documentType: z.enum(['id_card', 'business_license', 'insurance', 'certification']),
});

export const weeklyAvailabilitySchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
});

export const unavailableDatesSchema = z.object({
  startDate: z.string().date(),
  endDate: z.string().date(),
  reason: z.string().max(255).optional(),
});

export type UpdateProviderProfileInput = z.infer<typeof updateProviderProfileSchema>;
export type UploadVerificationDocumentInput = z.infer<typeof uploadVerificationDocumentSchema>;
export type WeeklyAvailabilityInput = z.infer<typeof weeklyAvailabilitySchema>;
export type UnavailableDatesInput = z.infer<typeof unavailableDatesSchema>;