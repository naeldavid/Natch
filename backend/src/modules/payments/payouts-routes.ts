/**
 * Payout and refund routes (provider-facing).
 *
 * Mounted at /api/v1/payouts and /api/v1/refunds.
 * Admin financial operations live in the admin module.
 */

import { Router } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as paymentsService from './service.js';
import { requestPayoutSchema, requestRefundSchema } from './schemas.js';

// ---------------------------------------------------------------------------
// Payouts (provider)
// ---------------------------------------------------------------------------

export const payoutsRouter = Router();

payoutsRouter.use(requireAuth);

payoutsRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const cursor = (req.query as { cursor?: string }).cursor;
    const limit = Number((req.query as { limit?: string }).limit ?? 20);
    const result = await paymentsService.listProviderPayouts(
      getSupabaseAdmin(),
      req.user!.id,
      { cursor, limit: Number.isFinite(limit) ? limit : 20 },
    );
    res.json({ data: result.data, meta: result.meta });
  }),
);

payoutsRouter.get(
  '/earnings',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const earnings = await paymentsService.getProviderEarnings(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: earnings });
  }),
);

payoutsRouter.post(
  '/',
  mutationLimiter,
  validateBody(requestPayoutSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const idempotencyKey =
      (req.headers['idempotency-key'] as string | undefined) ??
      `${req.user!.id}:payout:${req.body.amountXof}`;

    const result = await paymentsService.requestPayout(getSupabaseAdmin(), {
      userId: req.user!.id,
      amountXof: req.body.amountXof,
      idempotencyKey,
    });
    res.status(201).json({ data: result });
  }),
);

// ---------------------------------------------------------------------------
// Refunds (customer / provider request)
// ---------------------------------------------------------------------------

export const refundsRouter = Router();

refundsRouter.use(requireAuth);

refundsRouter.post(
  '/',
  mutationLimiter,
  validateBody(requestRefundSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await paymentsService.requestRefund(getSupabaseAdmin(), {
      userId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
      paymentId: req.body.paymentId,
      amountXof: req.body.amountXof,
      reason: req.body.reason,
    });
    res.status(201).json({ data: result });
  }),
);