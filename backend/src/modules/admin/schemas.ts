import { z } from 'zod';

export const updateProviderVerificationSchema = z.object({
  verificationStatus: z.enum(['verified', 'suspended', 'unverified']),
  rejectionReason: z.string().optional(),
});

export const getProvidersQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  verificationStatus: z.enum(['unverified', 'pending_verification', 'verified', 'suspended']).optional(),
});

export const getBookingsQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  status: z.string().optional(),
  providerId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
});

export const updatePlatformConfigSchema = z.object({
  globalCommissionRate: z.number().min(0).max(100).optional(),
  minPayoutAmountXof: z.number().int().positive().optional(),
  maxBookingAdvanceDays: z.number().int().positive().optional(),
  cancellationWindowHours: z.number().int().positive().optional(),
});

export type UpdateProviderVerificationInput = z.infer<typeof updateProviderVerificationSchema>;
export type GetProvidersQuery = z.infer<typeof getProvidersQuerySchema>;
export type GetBookingsQuery = z.infer<typeof getBookingsQuerySchema>;
export type UpdatePlatformConfigInput = z.infer<typeof updatePlatformConfigSchema>;
