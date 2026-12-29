import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as providersService from './service.js';
import {
  becomeProviderSchema,
  paymentAccountSchema,
  slotsQuerySchema,
  unavailableDateSchema,
  updateProviderProfileSchema,
  updateWeeklyAvailabilitySchema,
  verificationDocumentSchema,
  weeklyAvailabilitySchema,
} from './schemas.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

router.get(
  '/:id/public',
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    const provider = await providersService.getPublicProviderProfile(
      getSupabaseAdmin(),
      req.params.id,
    );
    res.json({ data: { provider } });
  }),
);

// ---------------------------------------------------------------------------
// Authenticated: provider area
// ---------------------------------------------------------------------------

router.use(requireAuth);

router.post(
  '/',
  mutationLimiter,
  validateBody(becomeProviderSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await providersService.becomeProvider(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { profile } });
  }),
);

router.get(
  '/me',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await providersService.getMyProviderProfile(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { profile } });
  }),
);

router.patch(
  '/me',
  validateBody(updateProviderProfileSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await providersService.updateMyProviderProfile(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.json({ data: { profile } });
  }),
);

router.get(
  '/me/dashboard',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const dashboard = await providersService.getProviderDashboard(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: dashboard });
  }),
);

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

router.get(
  '/me/verification/documents',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const documents = await providersService.listMyVerificationDocuments(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { documents } });
  }),
);

router.post(
  '/me/verification/documents',
  mutationLimiter,
  validateBody(verificationDocumentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const document = await providersService.submitVerificationDocument(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { document } });
  }),
);

router.post(
  '/me/verification/submit',
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const profile = await providersService.submitVerification(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { profile } });
  }),
);

router.get(
  '/me/verification/history',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const history = await providersService.listMyVerificationHistory(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { history } });
  }),
);

// ---------------------------------------------------------------------------
// Payment account
// ---------------------------------------------------------------------------

router.get(
  '/me/payment-account',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const account = await providersService.getMyPaymentAccount(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { account } });
  }),
);

router.post(
  '/me/payment-account',
  mutationLimiter,
  validateBody(paymentAccountSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const account = await providersService.submitPayoutAccount(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { account } });
  }),
);

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

router.get(
  '/me/availability/weekly',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const slots = await providersService.listWeeklyAvailability(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { slots } });
  }),
);

router.post(
  '/me/availability/weekly',
  mutationLimiter,
  validateBody(weeklyAvailabilitySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const slot = await providersService.addWeeklyAvailability(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { slot } });
  }),
);

router.patch(
  '/me/availability/weekly/:id',
  validateParams(idParamSchema),
  validateBody(updateWeeklyAvailabilitySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const slot = await providersService.updateWeeklyAvailability(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.body,
    );
    res.json({ data: { slot } });
  }),
);

router.delete(
  '/me/availability/weekly/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await providersService.deleteWeeklyAvailability(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.status(204).end();
  }),
);

router.get(
  '/me/availability/unavailable-dates',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const dates = await providersService.listUnavailableDates(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { dates } });
  }),
);

router.post(
  '/me/availability/unavailable-dates',
  mutationLimiter,
  validateBody(unavailableDateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const date = await providersService.addUnavailableDate(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(201).json({ data: { date } });
  }),
);

router.delete(
  '/me/availability/unavailable-dates/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await providersService.deleteUnavailableDate(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Public slot availability for a service
// ---------------------------------------------------------------------------

router.get(
  '/me/availability/slots/:serviceId',
  validateParams(z.object({ serviceId: z.string().uuid() })),
  validateQuery(slotsQuerySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const q = req.query as unknown as { from: string; to: string };
    const slots = await providersService.getAvailableSlots(
      getSupabaseAdmin(),
      req.params.serviceId,
      q.from,
      q.to,
    );
    res.json({ data: { slots } });
  }),
);

export default router;