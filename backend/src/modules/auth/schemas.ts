import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email('Email invalide'),
  password: z
    .string()
    .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
    .max(128),
  firstName: z.string().min(1, 'Prénom requis').max(80),
  lastName: z.string().min(1, 'Nom requis').max(80),
  phone: z
    .string()
    .regex(/^\+?[0-9 ]{8,20}$/, 'Numéro de téléphone invalide')
    .optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Email invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
});

export const appleSignInSchema = z.object({
  identityToken: z.string().min(1, 'Jeton Apple requis'),
  authorizationCode: z.string().optional(),
  fullName: z
    .object({
      givenName: z.string().optional(),
      familyName: z.string().optional(),
    })
    .optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token requis'),
});

export const passwordResetRequestSchema = z.object({
  email: z.string().email('Email invalide'),
});

export const passwordUpdateSchema = z.object({
  newPassword: z
    .string()
    .min(8, 'Le mot de passe doit contenir au moins 8 caractères')
    .max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AppleSignInInput = z.infer<typeof appleSignInSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;