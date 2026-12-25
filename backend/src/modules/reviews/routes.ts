import { Router, Request, Response, NextFunction } from 'express';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import {
  authenticate,
  AuthenticatedRequest,
  authRoute,
  customerRoute,
} from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as reviewService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Create a review (customer only)
router.post(
  '/reviews',
  customerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await reviewService.createReview(
      req.user!.id,
      req.headers.authorization!.slice(7),
      req.body
    );
    res.status(201).json({ data: result });
  }),
  mutationLimiter,
  validateBody(schemas.createReviewSchema)
);

// Get reviews for a service or provider
router.get(
  '/reviews',
  validateQuery(schemas.getReviewsQuerySchema),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await reviewService.getReviews({
      serviceId: req.query.serviceId as string | undefined,
      providerId: req.query.providerId as string | undefined,
      page: (req.query.page as unknown as number) ?? 1,
      limit: (req.query.limit as unknown as number) ?? 20,
    });
    res.json({ data: result });
  })
);

// Get review summary (public)
router.get(
  '/reviews/summary',
  validateQuery(z.object({
    providerId: z.string().uuid().optional(),
    serviceId: z.string().uuid().optional(),
  })),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await reviewService.getReviewSummary(
      req.query.providerId as string | undefined,
      req.query.serviceId as string | undefined
    );
    res.json({ data: result });
  })
);

// Delete a review (customer only)
router.delete(
  '/reviews/:id',
  customerRoute(async (req: AuthenticatedRequest, res: Response) => {
    await reviewService.deleteReview(
      req.params.id,
      req.user!.id,
      req.headers.authorization!.slice(7)
    );
    res.json({ data: { success: true } });
  }),
  mutationLimiter,
  validateParams(z.object({ id: z.string().uuid() }))
);

export default router;
