import { z } from 'zod';

export const createPaymentIntentSchema = z.object({
  bookingId: z.string().uuid(),
  paymentMethodType: z.enum(['card', 'orange_money', 'wave', 'bank_transfer']),
  idempotencyKey: z.string().min(1),
});

export const confirmPaymentSchema = z.object({
  paymentId: z.string().uuid(),
  paymentMethodId: z.string().optional(),
});

export const refundSchema = z.object({
  paymentId: z.string().uuid(),
  amountXof: z.number().int().positive().optional(),
  reason: z.enum(['customer_request', 'provider_cancelled', 'admin_action', 'dispute_resolution']),
});

export type CreatePaymentIntentInput = z.infer<typeof createPaymentIntentSchema>;
export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
export type RefundInput = z.infer<typeof refundSchema>;