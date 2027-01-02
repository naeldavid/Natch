import { z } from 'zod';

export const becomeProviderSchema = z.object({
  businessName: z.string().min(2).max(120),
  description: z.string().max(2000).optional(),
  phone: z.string().max(30).optional(),
  city: z.string().max(100).optional(),
  address: z.string().max(300).optional(),
  yearsExperience: z.number().int().min(0).max(70).optional(),
  coverageAreas: z.array(z.string().max(80)).max(20).optional(),
});

export const updateProviderProfileSchema = z.object({
  businessName: z.string().min(2).max(120).optional(),
  description: z.string().max(2000).optional(),
  phone: z.string().max(30).optional(),
  city: z.string().max(100).optional(),
  address: z.string().max(300).optional(),
  avatarUrl: z.string().url().optional(),
  yearsExperience: z.number().int().min(0).max(70).optional(),
  coverageAreas: z.array(z.string().max(80)).max(20).optional(),
  isAvailable: z.boolean().optional(),
  slotDurationMinutes: z.number().int().min(15).max(480).optional(),
  maxConcurrentBookings: z.number().int().min(1).max(20).optional(),
});

// Verification documents are uploaded as raw binary with the declared
// document type and optional display file name in the query string. The
// storage path is always generated server-side (see verificationDocuments.ts).
export const verificationDocumentUploadQuerySchema = z.object({
  documentType: z.enum(['national_id', 'passport', 'business_permit', 'certificate', 'other']),
  fileName: z.string().min(1).max(255).optional(),
});

export const weeklyAvailabilitySchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM attendu'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM attendu'),
});

export const updateWeeklyAvailabilitySchema = weeklyAvailabilitySchema
  .partial()
  .extend({ isActive: z.boolean().optional() });

export const unavailableDateSchema = z.object({
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD attendu'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD attendu'),
  reason: z.string().max(200).optional(),
});

export const paymentAccountSchema = z.object({
  payoutMethod: z.enum(['orange_money', 'wave', 'moov_money', 'bank']),
  payoutDestination: z.string().min(4).max(120),
});

export const slotsQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD attendu'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD attendu'),
});

export type BecomeProviderInput = z.infer<typeof becomeProviderSchema>;