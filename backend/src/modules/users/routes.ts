import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import * as usersService from './service.js';
import {
  createAddressSchema,
  favoriteSchema,
  recentlyViewedSchema,
  updateAddressSchema,
  updateProfileSchema,
} from './schemas.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

router.use(requireAuth);

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

router.get(
  '/me',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await usersService.getMyProfile(req.user!.id);
    res.json({ data: { user } });
  }),
);

router.patch(
  '/me',
  validateBody(updateProfileSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await usersService.updateMyProfile(req.user!.id, req.body);
    res.json({ data: { user } });
  }),
);

router.delete(
  '/me',
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await usersService.deleteAccount(req.user!.id);
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

router.get(
  '/me/addresses',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const addresses = await usersService.listAddresses(req.user!.id);
    res.json({ data: { addresses } });
  }),
);

router.post(
  '/me/addresses',
  mutationLimiter,
  validateBody(createAddressSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const address = await usersService.createAddress(req.user!.id, req.body);
    res.status(201).json({ data: { address } });
  }),
);

router.patch(
  '/me/addresses/:id',
  validateParams(idParamSchema),
  validateBody(updateAddressSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const address = await usersService.updateAddress(
      req.user!.id,
      req.params.id,
      req.body,
    );
    res.json({ data: { address } });
  }),
);

router.delete(
  '/me/addresses/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await usersService.deleteAddress(req.user!.id, req.params.id);
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Favorites & recently viewed
// ---------------------------------------------------------------------------

router.get(
  '/me/favorites',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const favorites = await usersService.listFavorites(req.user!.id);
    res.json({ data: { favorites } });
  }),
);

router.post(
  '/me/favorites',
  mutationLimiter,
  validateBody(favoriteSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await usersService.addFavorite(
      req.user!.id,
      req.body.targetType,
      req.body.targetId,
    );
    res.status(201).json({ data: { ok: true } });
  }),
);

router.delete(
  '/me/favorites/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await usersService.removeFavorite(req.user!.id, req.params.id);
    res.status(204).end();
  }),
);

router.post(
  '/me/recently-viewed',
  validateBody(recentlyViewedSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await usersService.recordRecentlyViewed(req.user!.id, req.body.serviceId);
    res.status(204).end();
  }),
);

router.get(
  '/me/recently-viewed',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const items = await usersService.listRecentlyViewed(req.user!.id);
    res.json({ data: { items } });
  }),
);

export default router;