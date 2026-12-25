import { z } from 'zod';
export declare const updateProfileSchema: z.ZodObject<{
    firstName: z.ZodOptional<z.ZodString>;
    lastName: z.ZodOptional<z.ZodString>;
    avatarUrl: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    dateOfBirth: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    gender: z.ZodNullable<z.ZodOptional<z.ZodString>>;
    notificationPreferences: z.ZodOptional<z.ZodObject<{
        push: z.ZodOptional<z.ZodBoolean>;
        email: z.ZodOptional<z.ZodBoolean>;
        sms: z.ZodOptional<z.ZodBoolean>;
        bookingUpdates: z.ZodOptional<z.ZodBoolean>;
        messages: z.ZodOptional<z.ZodBoolean>;
        promotions: z.ZodOptional<z.ZodBoolean>;
        payouts: z.ZodOptional<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        email?: boolean | undefined;
        push?: boolean | undefined;
        sms?: boolean | undefined;
        bookingUpdates?: boolean | undefined;
        messages?: boolean | undefined;
        promotions?: boolean | undefined;
        payouts?: boolean | undefined;
    }, {
        email?: boolean | undefined;
        push?: boolean | undefined;
        sms?: boolean | undefined;
        bookingUpdates?: boolean | undefined;
        messages?: boolean | undefined;
        promotions?: boolean | undefined;
        payouts?: boolean | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    firstName?: string | undefined;
    lastName?: string | undefined;
    gender?: string | null | undefined;
    avatarUrl?: string | null | undefined;
    dateOfBirth?: string | null | undefined;
    notificationPreferences?: {
        email?: boolean | undefined;
        push?: boolean | undefined;
        sms?: boolean | undefined;
        bookingUpdates?: boolean | undefined;
        messages?: boolean | undefined;
        promotions?: boolean | undefined;
        payouts?: boolean | undefined;
    } | undefined;
}, {
    firstName?: string | undefined;
    lastName?: string | undefined;
    gender?: string | null | undefined;
    avatarUrl?: string | null | undefined;
    dateOfBirth?: string | null | undefined;
    notificationPreferences?: {
        email?: boolean | undefined;
        push?: boolean | undefined;
        sms?: boolean | undefined;
        bookingUpdates?: boolean | undefined;
        messages?: boolean | undefined;
        promotions?: boolean | undefined;
        payouts?: boolean | undefined;
    } | undefined;
}>;
export declare const createAddressSchema: z.ZodObject<{
    label: z.ZodOptional<z.ZodEnum<["home", "work", "other"]>>;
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
    label?: "home" | "work" | "other" | undefined;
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
    label?: "home" | "work" | "other" | undefined;
    region?: string | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    country?: string | undefined;
    recipientName?: string | undefined;
    addressLine2?: string | undefined;
    postalCode?: string | undefined;
    isDefault?: boolean | undefined;
}>;
export declare const updateAddressSchema: z.ZodObject<{
    label: z.ZodOptional<z.ZodOptional<z.ZodEnum<["home", "work", "other"]>>>;
    recipientName: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    phone: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    addressLine1: z.ZodOptional<z.ZodString>;
    addressLine2: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    city: z.ZodOptional<z.ZodString>;
    region: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    postalCode: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    country: z.ZodOptional<z.ZodDefault<z.ZodString>>;
    latitude: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
    longitude: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
    isDefault: z.ZodOptional<z.ZodOptional<z.ZodBoolean>>;
}, "strip", z.ZodTypeAny, {
    phone?: string | undefined;
    label?: "home" | "work" | "other" | undefined;
    city?: string | undefined;
    region?: string | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    country?: string | undefined;
    recipientName?: string | undefined;
    addressLine1?: string | undefined;
    addressLine2?: string | undefined;
    postalCode?: string | undefined;
    isDefault?: boolean | undefined;
}, {
    phone?: string | undefined;
    label?: "home" | "work" | "other" | undefined;
    city?: string | undefined;
    region?: string | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    country?: string | undefined;
    recipientName?: string | undefined;
    addressLine1?: string | undefined;
    addressLine2?: string | undefined;
    postalCode?: string | undefined;
    isDefault?: boolean | undefined;
}>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;
//# sourceMappingURL=schemas.d.ts.map