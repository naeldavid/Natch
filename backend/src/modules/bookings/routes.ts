import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as bookingsService from './service.js';
import {
  bookingListQuerySchema,
  cancelBookingSchema,
  createBookingSchema,
  disputeSchema,
  rejectBookingSchema,
} from './schemas.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

router.use(requireAuth);

router.post(
  '/',
  mutationLimiter,
  validateBody(createBookingSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const idempotencyKey =
      (req.headers['idempotency-key'] as string | undefined) ??
      `${req.user!.id}:${req.body.serviceId}:${req.body.scheduledStart}`;

    const booking = await bookingsService.createBooking(getSupabaseAdmin(), req.user!.id, {
      ...req.body,
      idempotencyKey,
    });
    res.status(201).json({ data: { booking } });
  }),
);

router.get(
  '/',
  validateQuery(bookingListQuerySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const q = req.query as unknown as z.infer<typeof bookingListQuerySchema>;
    const result = await bookingsService.listBookings(getSupabaseAdmin(), req.user!.id, {
      role: q.role,
      status: q.status as bookingsService.BookingStatus | undefined,
      cursor: q.cursor,
      limit: q.limit,
    });
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.get(
  '/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingsService.getBookingDetail(
      getSupabaseAdmin(),
      req.params.id,
      { userId: req.user!.id, roleIsProvider: true },
    );
    res.json({ data: { booking } });
  }),
);

router.patch(
  '/:id/accept',
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingsService.acceptBooking(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.json({ data: { booking } });
  }),
);

router.patch(
  '/:id/reject',
  validateParams(idParamSchema),
  validateBody(rejectBookingSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingsService.rejectBooking(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.body.reason,
    );
    res.json({ data: { booking } });
  }),
);

router.patch(
  '/:id/cancel',
  validateParams(idParamSchema),
  validateBody(cancelBookingSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingsService.cancelBooking(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      { reason: req.body.reason },
    );
    res.json({ data: { booking } });
  }),
);

router.patch(
  '/:id/start',
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingsService.startBooking(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.json({ data: { booking } });
  }),
);

router.patch(
  '/:id/complete',
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const booking = await bookingsService.completeBooking(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.json({ data: { booking } });
  }),
);

router.post(
  '/:id/dispute',
  validateParams(idParamSchema),
  validateBody(disputeSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await bookingsService.openDispute(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.body,
    );
    res.status(201).json({ data: result });
  }),
);

export default router;