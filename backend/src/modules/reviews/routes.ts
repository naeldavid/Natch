import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as reviewsService from './service.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

const createReviewSchema = z.object({
  bookingId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  titleFr: z.string().max(120).optional(),
  commentFr: z.string().max(2000).optional(),
});

const respondSchema = z.object({
  response: z.string().min(3).max(1000),
});

const reportSchema = z.object({
  reason: z.enum(['inappropriate', 'spam', 'fake', 'harassment', 'other']),
  details: z.string().max(1000).optional(),
});

const listQuerySchema = z.object({
  serviceId: z.string().uuid().optional(),
  providerId: z.string().uuid().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

// Public listing
router.get(
  '/',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await reviewsService.listReviews(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.use(requireAuth);

router.post(
  '/',
  mutationLimiter,
  validateBody(createReviewSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const review = await reviewsService.createReview(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { review } });
  }),
);

router.get(
  '/mine',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const reviews = await reviewsService.listMyReviews(getSupabaseAdmin(), req.user!.id);
    res.json({ data: { reviews } });
  }),
);

router.get(
  '/provider',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const reviews = await reviewsService.listProviderReviews(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { reviews } });
  }),
);

router.patch(
  '/:id/respond',
  validateParams(idParamSchema),
  validateBody(respondSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await reviewsService.respondToReview(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.body.response,
    );
    res.status(204).end();
  }),
);

router.post(
  '/:id/report',
  validateParams(idParamSchema),
  validateBody(reportSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await reviewsService.reportReview(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.body,
    );
    res.status(201).json({ data: { ok: true } });
  }),
);

router.delete(
  '/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await reviewsService.deleteReview(getSupabaseAdmin(), req.user!.id, req.params.id);
    res.status(204).end();
  }),
);

export default router;