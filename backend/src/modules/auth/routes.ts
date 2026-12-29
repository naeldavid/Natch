import { Router } from 'express';
import { authLimiter } from '../../middleware/rateLimiter.js';
import { validateBody } from '../../middleware/validation.js';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import type { AuthenticatedRequest } from '../../middleware/auth.js';
import {
  login,
  refreshSession,
  register,
  requestPasswordReset,
  resendEmailVerification,
  signInWithApple,
  updatePassword,
  logout,
  loadUserDto,
} from './service.js';
import {
  appleSignInSchema,
  loginSchema,
  passwordResetRequestSchema,
  passwordUpdateSchema,
  refreshSchema,
  registerSchema,
} from './schemas.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';

const router = Router();

router.post(
  '/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await register(req.body);
    res.status(201).json({ data: result });
  }),
);

router.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await login(req.body);
    res.json({ data: result });
  }),
);

router.post(
  '/apple',
  authLimiter,
  validateBody(appleSignInSchema),
  asyncHandler(async (req, res) => {
    const result = await signInWithApple(req.body);
    res.json({ data: result });
  }),
);

router.post(
  '/refresh',
  validateBody(refreshSchema),
  asyncHandler(async (req, res) => {
    const session = await refreshSession(req.body.refreshToken);
    res.json({ data: { session } });
  }),
);

router.post(
  '/logout',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const token = req.headers.authorization?.slice(7);
    if (token) {
      await logout(token);
    }
    res.status(204).end();
  }),
);

router.post(
  '/password/reset/request',
  authLimiter,
  validateBody(passwordResetRequestSchema),
  asyncHandler(async (req, res) => {
    await requestPasswordReset(req.body.email);
    res.status(204).end();
  }),
);

router.post(
  '/password/update',
  requireAuth,
  validateBody(passwordUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const token = req.headers.authorization?.slice(7) ?? '';
    await updatePassword(token, req.body.newPassword);
    res.status(204).end();
  }),
);

router.post(
  '/email/resend-verification',
  authLimiter,
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const token = req.headers.authorization?.slice(7) ?? '';
    await resendEmailVerification(token);
    res.status(204).end();
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await loadUserDto(getSupabaseAdmin(), req.user!.id);
    res.json({ data: { user } });
  }),
);

export default router;