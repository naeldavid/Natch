import { z } from 'zod';
export declare const registerSchema: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
    firstName: z.ZodString;
    lastName: z.ZodString;
    phone: z.ZodOptional<z.ZodString>;
    role: z.ZodDefault<z.ZodEnum<["customer", "provider"]>>;
}, "strip", z.ZodTypeAny, {
    email: string;
    role: "customer" | "provider";
    password: string;
    firstName: string;
    lastName: string;
    phone?: string | undefined;
}, {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    role?: "customer" | "provider" | undefined;
    phone?: string | undefined;
}>;
export declare const loginSchema: z.ZodObject<{
    email: z.ZodString;
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    email: string;
    password: string;
}, {
    email: string;
    password: string;
}>;
export declare const appleSignInSchema: z.ZodObject<{
    identityToken: z.ZodString;
    authorizationCode: z.ZodOptional<z.ZodString>;
    fullName: z.ZodOptional<z.ZodObject<{
        givenName: z.ZodOptional<z.ZodString>;
        familyName: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        givenName?: string | undefined;
        familyName?: string | undefined;
    }, {
        givenName?: string | undefined;
        familyName?: string | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    identityToken: string;
    authorizationCode?: string | undefined;
    fullName?: {
        givenName?: string | undefined;
        familyName?: string | undefined;
    } | undefined;
}, {
    identityToken: string;
    authorizationCode?: string | undefined;
    fullName?: {
        givenName?: string | undefined;
        familyName?: string | undefined;
    } | undefined;
}>;
export declare const refreshTokenSchema: z.ZodObject<{
    refreshToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
}, {
    refreshToken: string;
}>;
export declare const logoutSchema: z.ZodObject<{
    refreshToken: z.ZodString;
}, "strip", z.ZodTypeAny, {
    refreshToken: string;
}, {
    refreshToken: string;
}>;
export declare const passwordResetRequestSchema: z.ZodObject<{
    email: z.ZodString;
}, "strip", z.ZodTypeAny, {
    email: string;
}, {
    email: string;
}>;
export declare const passwordResetConfirmSchema: z.ZodObject<{
    token: z.ZodString;
    password: z.ZodString;
}, "strip", z.ZodTypeAny, {
    password: string;
    token: string;
}, {
    password: string;
    token: string;
}>;
export declare const emailVerifySchema: z.ZodObject<{
    token: z.ZodString;
}, "strip", z.ZodTypeAny, {
    token: string;
}, {
    token: string;
}>;
export declare const phoneVerifySchema: z.ZodObject<{
    phone: z.ZodString;
    code: z.ZodString;
}, "strip", z.ZodTypeAny, {
    code: string;
    phone: string;
}, {
    code: string;
    phone: string;
}>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AppleSignInInput = z.infer<typeof appleSignInSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type LogoutInput = z.infer<typeof logoutSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type EmailVerifyInput = z.infer<typeof emailVerifySchema>;
export type PhoneVerifyInput = z.infer<typeof phoneVerifySchema>;
//# sourceMappingURL=schemas.d.ts.map