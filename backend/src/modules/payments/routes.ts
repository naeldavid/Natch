import { Router, Request, Response, NextFunction } from 'express';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import {
  AuthenticatedRequest,
  authRoute,
  customerRoute,
  providerRoute,
} from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as paymentService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Create payment intent (Customer)
router.post(
  '/payments/intent',
  customerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const intent = await paymentService.createPaymentIntent(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.json({ data: intent });
  })
);

// Confirm payment (webhook or customer)
router.post(
  '/payments/confirm',
  mutationLimiter,
  validateBody(schemas.confirmPaymentSchema),
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await paymentService.confirmPayment(req.body.paymentId, req.headers.authorization!.slice(7));
    res.json({ data: result });
  })
);

// Refund
router.post(
  '/payments/refund',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await paymentService.createRefund(req.user!.id, req.headers.authorization!.slice(7), req.body);
    res.json({ data: result });
  })
);

// Get payment detail
router.get(
  '/payments/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const payment = await paymentService.getPaymentDetail(req.params.id, req.headers.authorization!.slice(7));
    res.json({ data: payment });
  })
);

// Provider payouts
router.get(
  '/provider/me/payouts',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const payouts = await paymentService.listPayouts(req.user!.id, req.headers.authorization!.slice(7), {
      status: req.query.status as string,
      cursor: req.query.cursor as string,
      limit: parseInt(req.query.limit as string) || 20,
    });
    res.json(payouts);
  })
);

router.get(
  '/provider/me/earnings',
  providerRoute(async (req: AuthenticatedRequest, res: Response) => {
    const earnings = await paymentService.getEarningsSummary(req.user!.id, req.headers.authorization!.slice(7));
    res.json({ data: earnings });
  })
);

// PayDunya webhook
router.post(
  '/webhooks/paydunya',
  asyncHandler(async (req: Request, res: Response) => {
    const signature = req.headers['paydunya-signature'] as string;
    const payload = req.body;
    
    const webhookEvent = await paymentService.verifyWebhook(payload, signature);
    if (!webhookEvent) {
      res.status(400).json({ error: 'Invalid signature' });
      return;
    }
    
    // Handle webhook event
    if (webhookEvent.type === 'payment.succeeded') {
      await paymentService.handlePaymentSucceeded(webhookEvent);
    } else if (webhookEvent.type === 'payment.failed') {
      await paymentService.handlePaymentFailed(webhookEvent);
    }
    
    res.status(200).json({ received: true });
  })
);

export default router;