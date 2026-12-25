import { z } from 'zod';
export declare const createPaymentIntentSchema: z.ZodObject<{
    bookingId: z.ZodString;
    paymentMethodType: z.ZodEnum<["card", "orange_money", "wave", "bank_transfer"]>;
    idempotencyKey: z.ZodString;
}, "strip", z.ZodTypeAny, {
    idempotencyKey: string;
    bookingId: string;
    paymentMethodType: "orange_money" | "wave" | "card" | "bank_transfer";
}, {
    idempotencyKey: string;
    bookingId: string;
    paymentMethodType: "orange_money" | "wave" | "card" | "bank_transfer";
}>;
export declare const confirmPaymentSchema: z.ZodObject<{
    paymentId: z.ZodString;
    paymentMethodId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    paymentId: string;
    paymentMethodId?: string | undefined;
}, {
    paymentId: string;
    paymentMethodId?: string | undefined;
}>;
export declare const refundSchema: z.ZodObject<{
    paymentId: z.ZodString;
    amountXof: z.ZodOptional<z.ZodNumber>;
    reason: z.ZodEnum<["customer_request", "provider_cancelled", "admin_action", "dispute_resolution"]>;
}, "strip", z.ZodTypeAny, {
    reason: "customer_request" | "provider_cancelled" | "admin_action" | "dispute_resolution";
    paymentId: string;
    amountXof?: number | undefined;
}, {
    reason: "customer_request" | "provider_cancelled" | "admin_action" | "dispute_resolution";
    paymentId: string;
    amountXof?: number | undefined;
}>;
export type CreatePaymentIntentInput = z.infer<typeof createPaymentIntentSchema>;
export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
export type RefundInput = z.infer<typeof refundSchema>;
//# sourceMappingURL=schemas.d.ts.map