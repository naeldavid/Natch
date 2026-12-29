import { z } from 'zod';

export const createPaymentIntentSchema = z.object({
  bookingId: z.string().uuid(),
  paymentMethod: z
    .enum(['orange_money', 'wave', 'moov_money', 'card', 'bank_transfer'])
    .optional(),
});

export const requestRefundSchema = z.object({
  paymentId: z.string().uuid(),
  amountXof: z.number().int().positive().optional(),
  reason: z.enum([
    'customer_request',
    'provider_cancelled',
    'admin_action',
    'dispute_resolution',
    'payment_failure',
  ]),
});

export const requestPayoutSchema = z.object({
  amountXof: z.number().int().positive(),
});

export const confirmPayoutSchema = z.object({
  providerReference: z.string().max(200).optional(),
});

export const failPayoutSchema = z.object({
  reason: z.string().min(3).max(500),
});

export const confirmRefundSchema = z.object({
  providerReference: z.string().max(200).optional(),
});

export type CreatePaymentIntentInput = z.infer<typeof createPaymentIntentSchema>;