import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import { mutationLimiter, searchLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin, createUserClient } from '../../shared/supabase.js';
import * as servicesService from './service.js';
import * as providersService from '../providers/service.js';
import {
  serviceInputSchema,
  serviceSearchSchema,
  serviceUpdateSchema,
} from './schemas.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

// ---------------------------------------------------------------------------
// Public catalog
// ---------------------------------------------------------------------------

router.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const categories = await servicesService.listCategories(getSupabaseAdmin(), {
      withCounts: true,
    });
    res.json({ data: { categories } });
  }),
);

router.get(
  '/',
  searchLimiter,
  validateQuery(serviceSearchSchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof serviceSearchSchema>;
    const result = await servicesService.searchServices(getSupabaseAdmin(), {
      query: q.query,
      categoryId: q.categoryId,
      includeSubcategories: q.includeSubcategories,
      minPrice: q.minPrice,
      maxPrice: q.maxPrice,
      sort: q.sort,
      cursor: q.cursor,
      limit: q.limit,
    });
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.get(
  '/featured',
  asyncHandler(async (_req, res) => {
    const services = await servicesService.getFeaturedServices(getSupabaseAdmin());
    res.json({ data: { services } });
  }),
);

router.get(
  '/popular',
  asyncHandler(async (_req, res) => {
    const services = await servicesService.getPopularServices(getSupabaseAdmin());
    res.json({ data: { services } });
  }),
);

// NOTE: registered BEFORE /:id so "mine" is not captured as an id parameter.
router.get(
  '/mine',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const status = (req.query as { status?: string }).status;
    const services = await servicesService.listMyServices(getSupabaseAdmin(), req.user!.id, {
      status,
    });
    res.json({ data: { services } });
  }),
);

router.get(
  '/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    // Optional authentication: public clients see approved/active services,
    // while an authenticated owner can reopen their draft/rejected/inactive
    // service in the editor. Invalid/absent tokens simply stay anonymous.
    let viewerId: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const token = authHeader.slice(7);
        const { data, error } = await createUserClient(token).auth.getUser();
        if (!error && data.user) {
          viewerId = data.user.id;
        }
      } catch {
        viewerId = undefined;
      }
    }
    const service = await servicesService.getServiceDetail(
      getSupabaseAdmin(),
      req.params.id,
      viewerId ? { viewerId } : {},
    );
    // Fire-and-forget view counter (never fails the request).
    void servicesService.incrementViewCount(getSupabaseAdmin(), req.params.id);
    res.json({ data: { service } });
  }),
);

router.get(
  '/:id/availability',
  validateParams(idParamSchema),
  validateQuery(
    z.object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  ),
  asyncHandler(async (req, res) => {
    const q = req.query as { from: string; to: string };
    const slots = await providersService.getAvailableSlots(
      getSupabaseAdmin(),
      req.params.id,
      q.from,
      q.to,
    );
    res.json({ data: { slots } });
  }),
);

// ---------------------------------------------------------------------------
// Provider management
// ---------------------------------------------------------------------------

router.use(requireAuth);

router.post(
  '/',
  mutationLimiter,
  validateBody(serviceInputSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const service = await servicesService.createService(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { service } });
  }),
);

router.patch(
  '/:id',
  validateParams(idParamSchema),
  validateBody(serviceUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const service = await servicesService.updateService(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.body,
    );
    res.json({ data: { service } });
  }),
);

router.post(
  '/:id/submit-review',
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await servicesService.submitServiceForReview(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.status(204).end();
  }),
);

router.post(
  '/:id/deactivate',
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await servicesService.deactivateService(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      false,
    );
    res.status(204).end();
  }),
);

router.post(
  '/:id/activate',
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await servicesService.deactivateService(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      true,
    );
    res.status(204).end();
  }),
);

export default router;