/**
 * Provider webhook endpoints.
 *
 * Mounted BEFORE the global JSON body parser (see src/index.ts) with
 * express.raw so the adapter can verify signatures against the exact bytes.
 *
 * Security model: webhook events are treated as NOTIFICATIONS ONLY. The
 * service layer re-confirms every terminal status with the provider API
 * before touching payments, bookings or the ledger. A forged or replayed
 * webhook can therefore never move money or state.
 */

import { Router } from 'express';
import express from 'express';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { webhookLimiter } from '../../middleware/rateLimiter.js';
import { logger } from '../../shared/logger.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as paymentsService from './service.js';

const router = Router();

// Raw body for signature verification (all content types).
router.use(express.raw({ type: () => true, limit: '1mb' }));

router.post(
  '/paydunya',
  webhookLimiter,
  asyncHandler(async (req, res) => {
    const rawBody =
      typeof req.body === 'string' ? req.body : Buffer.from(req.body ?? '').toString('utf8');

    const result = await paymentsService.handleProviderWebhook(
      getSupabaseAdmin(),
      rawBody,
      req.headers as Record<string, string | string[] | undefined>,
    );

    logger.info({ processed: result.processed, reason: result.reason }, 'PayDunya webhook processed');
    // Always 200 for known-shape payloads: force the provider to stop
    // retrying. Unknown references are logged, not rejected.
    res.status(200).json({ received: true });
  }),
);

export default router;