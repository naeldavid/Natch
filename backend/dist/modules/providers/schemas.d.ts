import { z } from 'zod';
export declare const updateProviderProfileSchema: z.ZodObject<{
    businessName: z.ZodOptional<z.ZodString>;
    description: z.ZodOptional<z.ZodString>;
    coverageRadiusKm: z.ZodOptional<z.ZodNumber>;
    baseLatitude: z.ZodOptional<z.ZodNumber>;
    baseLongitude: z.ZodOptional<z.ZodNumber>;
    isAvailable: z.ZodOptional<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    description?: string | undefined;
    businessName?: string | undefined;
    coverageRadiusKm?: number | undefined;
    baseLatitude?: number | undefined;
    baseLongitude?: number | undefined;
    isAvailable?: boolean | undefined;
}, {
    description?: string | undefined;
    businessName?: string | undefined;
    coverageRadiusKm?: number | undefined;
    baseLatitude?: number | undefined;
    baseLongitude?: number | undefined;
    isAvailable?: boolean | undefined;
}>;
export declare const uploadVerificationDocumentSchema: z.ZodObject<{
    documentType: z.ZodEnum<["id_card", "business_license", "insurance", "certification"]>;
}, "strip", z.ZodTypeAny, {
    documentType: "id_card" | "business_license" | "insurance" | "certification";
}, {
    documentType: "id_card" | "business_license" | "insurance" | "certification";
}>;
export declare const weeklyAvailabilitySchema: z.ZodObject<{
    dayOfWeek: z.ZodNumber;
    startTime: z.ZodString;
    endTime: z.ZodString;
}, "strip", z.ZodTypeAny, {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
}, {
    dayOfWeek: number;
    startTime: string;
    endTime: string;
}>;
export declare const unavailableDatesSchema: z.ZodObject<{
    startDate: z.ZodString;
    endDate: z.ZodString;
    reason: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    startDate: string;
    endDate: string;
    reason?: string | undefined;
}, {
    startDate: string;
    endDate: string;
    reason?: string | undefined;
}>;
export type UpdateProviderProfileInput = z.infer<typeof updateProviderProfileSchema>;
export type UploadVerificationDocumentInput = z.infer<typeof uploadVerificationDocumentSchema>;
export type WeeklyAvailabilityInput = z.infer<typeof weeklyAvailabilitySchema>;
export type UnavailableDatesInput = z.infer<typeof unavailableDatesSchema>;
//# sourceMappingURL=schemas.d.ts.map