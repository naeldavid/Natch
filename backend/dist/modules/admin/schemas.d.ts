import { z } from 'zod';
export declare const updateProviderVerificationSchema: z.ZodObject<{
    verificationStatus: z.ZodEnum<["verified", "suspended", "unverified"]>;
    rejectionReason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    verificationStatus: "verified" | "unverified" | "suspended";
    rejectionReason?: string | undefined;
}, {
    verificationStatus: "verified" | "unverified" | "suspended";
    rejectionReason?: string | undefined;
}>;
export declare const getProvidersQuerySchema: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
    verificationStatus: z.ZodOptional<z.ZodEnum<["unverified", "pending_verification", "verified", "suspended"]>>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    page: number;
    verificationStatus?: "verified" | "unverified" | "pending_verification" | "suspended" | undefined;
}, {
    verificationStatus?: "verified" | "unverified" | "pending_verification" | "suspended" | undefined;
    limit?: number | undefined;
    page?: number | undefined;
}>;
export declare const getBookingsQuerySchema: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
    status: z.ZodOptional<z.ZodString>;
    providerId: z.ZodOptional<z.ZodString>;
    customerId: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    page: number;
    status?: string | undefined;
    providerId?: string | undefined;
    customerId?: string | undefined;
}, {
    status?: string | undefined;
    providerId?: string | undefined;
    limit?: number | undefined;
    customerId?: string | undefined;
    page?: number | undefined;
}>;
export declare const updatePlatformConfigSchema: z.ZodObject<{
    globalCommissionRate: z.ZodOptional<z.ZodNumber>;
    minPayoutAmountXof: z.ZodOptional<z.ZodNumber>;
    maxBookingAdvanceDays: z.ZodOptional<z.ZodNumber>;
    cancellationWindowHours: z.ZodOptional<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    globalCommissionRate?: number | undefined;
    minPayoutAmountXof?: number | undefined;
    maxBookingAdvanceDays?: number | undefined;
    cancellationWindowHours?: number | undefined;
}, {
    globalCommissionRate?: number | undefined;
    minPayoutAmountXof?: number | undefined;
    maxBookingAdvanceDays?: number | undefined;
    cancellationWindowHours?: number | undefined;
}>;
export type UpdateProviderVerificationInput = z.infer<typeof updateProviderVerificationSchema>;
export type GetProvidersQuery = z.infer<typeof getProvidersQuerySchema>;
export type GetBookingsQuery = z.infer<typeof getBookingsQuerySchema>;
export type UpdatePlatformConfigInput = z.infer<typeof updatePlatformConfigSchema>;
//# sourceMappingURL=schemas.d.ts.map