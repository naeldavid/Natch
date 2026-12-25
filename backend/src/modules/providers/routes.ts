import { Router, Request, Response, NextFunction } from 'express';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { authenticate, AuthenticatedRequest, customerRoute, providerRoute } from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as providerService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Profile
router.get(
  '/me',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const profile = await providerService.getProviderProfile(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: profile });
  })
);

router.patch(
  '/me',
  validateBody(schemas.updateProviderProfileSchema),
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const profile = await providerService.updateProviderProfile(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.json({ data: profile });
  })
);

// Verification Documents
router.post(
  '/me/verification/documents',
  mutationLimiter,
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const documents = req.body.documents;
    const result = await providerService.submitVerificationDocuments(req.user!.id, req.headers.authorization!.slice(7), documents);
    res.status(201).json({ data: result });
  })
);

router.get(
  '/me/verification/documents',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const documents = await providerService.getVerificationDocuments(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: documents });
  })
);

// Payment account onboarding
router.post(
  '/me/payment-account/onboarding',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const link = await providerService.createPaymentAccountOnboarding(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: link });
  })
);

router.get(
  '/provider/me/payment-account',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const account = await providerService.getPaymentAccountStatus(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: account });
  })
);

// Availability - Weekly
router.post(
  '/me/availability/weekly',
  mutationLimiter,
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const slot = await providerService.addWeeklyAvailability(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.status(201).json({ data: slot });
  })
);

router.delete(
  '/me/availability/weekly/:id',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    await providerService.removeWeeklyAvailability(req.user!.id, req.headers.authorization!.slice(7), req.params.id);
    res.status(204).send();
  })
);

router.get(
  '/me/availability/weekly',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const slots = await providerService.getWeeklyAvailability(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: slots });
  })
);

// Availability - Unavailable Dates
router.post(
  '/me/availability/unavailable-dates',
  mutationLimiter,
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const dates = await providerService.addUnavailableDates(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.status(201).json({ data: dates });
  })
);

router.delete(
  '/me/availability/unavailable-dates/:id',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    await providerService.removeUnavailableDates(req.user!.id, req.headers.authorization!.slice(7), req.params.id);
    res.status(204).send();
  })
);

router.get(
  '/me/availability/unavailable-dates',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const dates = await providerService.getUnavailableDates(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: dates });
  })
);

// Dashboard
router.get(
  '/me/dashboard',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const dashboard = await providerService.getProviderDashboard(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: dashboard });
  })
);

export default router;