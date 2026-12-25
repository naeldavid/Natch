import { Router, Request, Response, NextFunction } from 'express';
import { validateBody } from '../../middleware/validation.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { authenticate, AuthenticatedRequest } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimiter.js';
import * as authService from './service.js';
import * as schemas from './schemas.js';

const router = Router();

// Apply auth rate limiter to all auth routes
router.use(authLimiter);

const wrapAuth = (handler: (req: AuthenticatedRequest, res: Response) => Promise<void>) => 
  asyncHandler(async (req: Request, res: Response, next: NextFunction) => {
    await handler(req as AuthenticatedRequest, res);
  });

router.post(
  '/register',
  validateBody(schemas.registerSchema),
  asyncHandler(async (req, res) => {
    const result = await authService.register(req.body);
    res.status(201).json({ data: result });
  })
);

router.post(
  '/login',
  validateBody(schemas.loginSchema),
  asyncHandler(async (req, res) => {
    const result = await authService.login(req.body.email, req.body.password);
    res.json({ data: result });
  })
);

router.post(
  '/apple',
  validateBody(schemas.appleSignInSchema),
  asyncHandler(async (req, res) => {
    const result = await authService.signInWithApple(
      req.body.identityToken,
      req.body.authorizationCode,
      req.body.fullName
    );
    res.json({ data: result });
  })
);

router.post(
  '/refresh',
  validateBody(schemas.refreshTokenSchema),
  asyncHandler(async (req, res) => {
    const result = await authService.refreshAccessToken(req.body.refreshToken);
    res.json({ data: result });
  })
);

router.post(
  '/logout',
  validateBody(schemas.logoutSchema),
  asyncHandler(async (req, res) => {
    await authService.logout(req.body.refreshToken);
    res.status(204).send();
  })
);

router.post(
  '/password/reset/request',
  validateBody(schemas.passwordResetRequestSchema),
  asyncHandler(async (req, res) => {
    await authService.requestPasswordReset(req.body.email);
    res.status(204).send();
  })
);

router.post(
  '/password/reset/confirm',
  validateBody(schemas.passwordResetConfirmSchema),
  asyncHandler(async (req, res) => {
    await authService.confirmPasswordReset(req.body.token, req.body.password);
    res.status(204).send();
  })
);

router.post(
  '/email/verify',
  validateBody(schemas.emailVerifySchema),
  asyncHandler(async (req, res) => {
    await authService.verifyEmail(req.body.token);
    res.status(204).send();
  })
);

router.post(
  '/phone/verify',
  validateBody(schemas.phoneVerifySchema),
  asyncHandler(async (req, res) => {
    await authService.verifyPhone(req.body.phone, req.body.code);
    res.status(204).send();
  })
);

// Protected route to get current user
router.get(
  '/me',
  wrapAuth(async (req: AuthenticatedRequest, res) => {
    const user = await authService.getCurrentUser(req.headers.authorization!.slice(7));
    res.json({ data: user });
  })
);

export default router;