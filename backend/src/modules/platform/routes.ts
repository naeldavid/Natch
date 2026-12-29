/**
 * Public platform configuration — mounted at /api/v1/platform.
 *
 * Exposes only non-sensitive, client-relevant configuration (payments
 * enabled flag, currency, timezone, limits). Secret values are excluded by
 * RLS and by this endpoint's explicit key allowlist.
 */

import { Router } from 'express';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import {
  getPlatformConfigMap,
  PUBLIC_CONFIG_KEYS,
} from './config-service.js';

const router = Router();

router.get(
  '/config',
  asyncHandler(async (_req, res) => {
    // Single batched query for all public keys (secret values are excluded by
    // the explicit allowlist and by RLS).
    const config = await getPlatformConfigMap(getSupabaseAdmin(), PUBLIC_CONFIG_KEYS);
    res.json({ data: { config } });
  }),
);

export default router;