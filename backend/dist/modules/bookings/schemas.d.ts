import { z } from 'zod';
export declare const createBookingSchema: z.ZodObject<{
    serviceId: z.ZodString;
    scheduledStartAt: z.ZodString;
    addressId: z.ZodOptional<z.ZodString>;
    address: z.ZodOptional<z.ZodObject<{
        label: z.ZodOptional<z.ZodString>;
        recipientName: z.ZodOptional<z.ZodString>;
        phone: z.ZodOptional<z.ZodString>;
        addressLine1: z.ZodString;
        addressLine2: z.ZodOptional<z.ZodString>;
        city: z.ZodString;
        region: z.ZodOptional<z.ZodString>;
        postalCode: z.ZodOptional<z.ZodString>;
        country: z.ZodDefault<z.ZodString>;
        latitude: z.ZodOptional<z.ZodNumber>;
        longitude: z.ZodOptional<z.ZodNumber>;
        isDefault: z.ZodOptional<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        city: string;
        country: string;
        addressLine1: string;
        phone?: string | undefined;
        label?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        recipientName?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        isDefault?: boolean | undefined;
    }, {
        city: string;
        addressLine1: string;
        phone?: string | undefined;
        label?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        country?: string | undefined;
        recipientName?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        isDefault?: boolean | undefined;
    }>>;
    customerNotes: z.ZodOptional<z.ZodString>;
    selectedOptions: z.ZodDefault<z.ZodArray<z.ZodString, "many">>;
    idempotencyKey: z.ZodString;
}, "strip", z.ZodTypeAny, {
    serviceId: string;
    scheduledStartAt: string;
    selectedOptions: string[];
    idempotencyKey: string;
    address?: {
        city: string;
        country: string;
        addressLine1: string;
        phone?: string | undefined;
        label?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        recipientName?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        isDefault?: boolean | undefined;
    } | undefined;
    addressId?: string | undefined;
    customerNotes?: string | undefined;
}, {
    serviceId: string;
    scheduledStartAt: string;
    idempotencyKey: string;
    address?: {
        city: string;
        addressLine1: string;
        phone?: string | undefined;
        label?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        country?: string | undefined;
        recipientName?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        isDefault?: boolean | undefined;
    } | undefined;
    addressId?: string | undefined;
    customerNotes?: string | undefined;
    selectedOptions?: string[] | undefined;
}>;
export declare const cancelBookingSchema: z.ZodObject<{
    reason: z.ZodString;
}, "strip", z.ZodTypeAny, {
    reason: string;
}, {
    reason: string;
}>;
export declare const rescheduleBookingSchema: z.ZodObject<{
    newStartAt: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    newStartAt: string;
    reason?: string | undefined;
}, {
    newStartAt: string;
    reason?: string | undefined;
}>;
export declare const confirmBookingSchema: z.ZodObject<{
    providerNotes: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    providerNotes?: string | undefined;
}, {
    providerNotes?: string | undefined;
}>;
export declare const completeBookingSchema: z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>;
export declare const bookingQuerySchema: z.ZodObject<{
    status: z.ZodOptional<z.ZodString>;
    role: z.ZodOptional<z.ZodEnum<["customer", "provider"]>>;
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    role?: "customer" | "provider" | undefined;
    status?: string | undefined;
    cursor?: string | undefined;
}, {
    role?: "customer" | "provider" | undefined;
    status?: string | undefined;
    cursor?: string | undefined;
    limit?: number | undefined;
}>;
export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;
export type ConfirmBookingInput = z.infer<typeof confirmBookingSchema>;
export type CompleteBookingInput = z.infer<typeof completeBookingSchema>;
export type BookingQueryParams = z.infer<typeof bookingQuerySchema>;
//# sourceMappingURL=schemas.d.ts.map