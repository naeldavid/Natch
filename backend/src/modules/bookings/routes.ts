import { Router, Request, Response, NextFunction } from 'express';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import {
  authenticate,
  AuthenticatedRequest,
  authRoute,
  customerRoute,
  providerRoute,
} from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as bookingService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Create booking (Customer)
router.post(
  '/bookings',
  customerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await bookingService.createBooking(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.status(201).json({ data: result });
  })
);

// List bookings (Customer or Provider)
router.get(
  '/bookings',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const role = req.query.role as 'customer' | 'provider' || 'customer';
    const results = await bookingService.listBookings(req.user!.id, req.headers.authorization!.slice(7), {
      status: req.query.status as string,
      role,
      cursor: req.query.cursor as string,
      limit: parseInt(req.query.limit as string) || 20,
    });
    res.json(results);
  })
);

// Get booking detail
router.get(
  '/bookings/:id',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const booking = await bookingService.getBookingDetail(req.params.id, req.headers.authorization!.slice(7));
    res.json({ data: booking });
  })
);

// Customer actions
router.patch(
  '/bookings/:id/cancel',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(schemas.cancelBookingSchema),
  customerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const booking = await bookingService.cancelBooking(req.params.id, req.user!.id, req.headers.authorization!.slice(7), req.body.reason);
    res.json({ data: booking });
  })
);

router.patch(
  '/bookings/:id/reschedule',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(schemas.rescheduleBookingSchema),
  customerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const booking = await bookingService.rescheduleBooking(req.params.id, req.user!.id, req.headers.authorization!.slice(7), req.body.newStartAt, req.body.reason);
    res.json({ data: booking });
  })
);

// Provider actions
router.patch(
  '/bookings/:id/confirm',
  validateParams(z.object({ id: z.string().uuid() })),
  validateBody(schemas.confirmBookingSchema),
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const booking = await bookingService.confirmBooking(req.params.id, req.user!.id, req.headers.authorization!.slice(7), req.body.providerNotes);
    res.json({ data: booking });
  })
);

router.patch(
  '/bookings/:id/start',
  validateParams(z.object({ id: z.string().uuid() })),
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const booking = await bookingService.startBooking(req.params.id, req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: booking });
  })
);

router.patch(
  '/bookings/:id/complete',
  validateParams(z.object({ id: z.string().uuid() })),
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const booking = await bookingService.completeBooking(req.params.id, req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: booking });
  })
);

export default router;