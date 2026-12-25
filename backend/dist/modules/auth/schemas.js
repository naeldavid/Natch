import { z } from 'zod';
export const registerSchema = z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    firstName: z.string().min(1, 'First name is required').max(100),
    lastName: z.string().min(1, 'Last name is required').max(100),
    phone: z.string().regex(/^\+221\d{9}$/, 'Invalid Senegal phone number').optional(),
    role: z.enum(['customer', 'provider']).default('customer'),
});
export const loginSchema = z.object({
    email: z.string().email('Invalid email address'),
    password: z.string().min(1, 'Password is required'),
});
export const appleSignInSchema = z.object({
    identityToken: z.string().min(1, 'Identity token is required'),
    authorizationCode: z.string().optional(),
    fullName: z.object({
        givenName: z.string().optional(),
        familyName: z.string().optional(),
    }).optional(),
});
export const refreshTokenSchema = z.object({
    refreshToken: z.string().min(1, 'Refresh token is required'),
});
export const logoutSchema = z.object({
    refreshToken: z.string().min(1, 'Refresh token is required'),
});
export const passwordResetRequestSchema = z.object({
    email: z.string().email('Invalid email address'),
});
export const passwordResetConfirmSchema = z.object({
    token: z.string().min(1, 'Reset token is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
});
export const emailVerifySchema = z.object({
    token: z.string().min(1, 'Verification token is required'),
});
export const phoneVerifySchema = z.object({
    phone: z.string().regex(/^\+221\d{9}$/, 'Invalid Senegal phone number'),
    code: z.string().length(6, 'Code must be 6 digits'),
});
//# sourceMappingURL=schemas.js.map