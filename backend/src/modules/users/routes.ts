import { Router, Request, Response, NextFunction } from 'express';
import { validateBody, validateParams } from '../../middleware/validation.js';
import {
  authenticate,
  AuthenticatedRequest,
  authRoute,
} from '../../middleware/auth.js';
import { apiLimiter } from '../../middleware/rateLimiter.js';
import * as userService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Profile
router.get(
  '/me',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const profile = await userService.getProfile(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: profile });
  })
);

router.patch(
  '/me',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const profile = await userService.updateProfile(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.json({ data: profile });
  }),
  validateBody(schemas.updateProfileSchema)
);

router.delete(
  '/me',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    await userService.deleteAccount(req.user!.id, req.headers.authorization!.slice(7));
    res.status(204).send();
  })
);

// Addresses
router.get(
  '/me/addresses',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const addresses = await userService.getAddresses(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: addresses });
  })
);

router.post(
  '/me/addresses',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const address = await userService.createAddress(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.status(201).json({ data: address });
  }),
  validateBody(schemas.createAddressSchema)
);

router.patch(
  '/me/addresses/:id',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const address = await userService.updateAddress(req.user!.id, req.params.id, req.headers.authorization!.slice(7), req.body);
    res.json({ data: address });
  }),
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(schemas.updateAddressSchema)
);

router.delete(
  '/me/addresses/:id',
  ...authRoute(async (req: AuthenticatedRequest, res: Response) => {
    await userService.deleteAddress(req.user!.id, req.params.id, req.headers.authorization!.slice(7));
    res.status(204).send();
  }),
  validateParams(z.object({ id: z.string().uuid() }))
);

export default router;
