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
//# sourceMappingURL=schemas.js.map