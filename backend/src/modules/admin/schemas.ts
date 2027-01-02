import { z } from 'zod';

export const suspendUserSchema = z.object({
  reason: z.string().min(3).max(500),
});

export const verificationDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject', 'suspend']),
  reason: z.string().max(500).optional(),
});

export const documentDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(500).optional(),
});

export const moderationSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'suspended']),
  note: z.string().max(500).optional(),
});

export const commissionSchema = z.object({
  commissionBps: z.number().int().min(0).max(10000),
});

export const configUpdateSchema = z.object({
  value: z.union([z.string(), z.number(), z.boolean()]),
});

export const payoutConfirmSchema = z.object({
  providerReference: z.string().max(200).optional(),
});

export const payoutFailSchema = z.object({
  reason: z.string().min(3).max(500),
});

export const refundConfirmSchema = z.object({
  providerReference: z.string().max(200).optional(),
});

export const disputeResolveSchema = z.object({
  resolution: z.string().min(3).max(2000),
  resolutionType: z.enum(['full_refund', 'partial_refund', 'no_refund', 'other']),
  refundAmountXof: z.number().int().positive().optional(),
  finalBookingStatus: z.enum(['refunded', 'completed', 'cancelled']).optional(),
});

export const disputeStatusSchema = z.object({
  status: z.enum(['under_review', 'closed']),
});

export const reviewReportResolveSchema = z.object({
  action: z.enum(['actioned', 'dismissed']),
  hideReview: z.boolean().optional(),
});

export const listQuerySchema = z.object({
  status: z.string().max(40).optional(),
  query: z.string().max(120).optional(),
  role: z.string().max(20).optional(),
  action: z.string().max(60).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export const analyticsQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(365).optional(),
});

export const reportQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});