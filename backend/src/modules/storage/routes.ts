import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { config } from '../../config/index.js';
import { NotFoundError } from '../../shared/errors.js';
import { validateQuery } from '../../middleware/validation.js';
import { readLocalSignedDocument } from '../providers/documentStorage.js';

const router = Router();

const localSignedQuerySchema = z.object({
  path: z.string().min(1).max(300),
  expires: z.string().regex(/^\d+$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/i),
});

/**
 * Serves a locally stored verification document through an HMAC-signed,
 * expiring URL (development/E2E driver only). In production Supabase Storage
 * produces its own short-lived signed URLs and this route returns 404.
 */
router.get(
  '/verification-documents/content',
  validateQuery(localSignedQuerySchema),
  asyncHandler(async (req, res) => {
    if (config.storage.driver !== 'local') {
      throw new NotFoundError('Route');
    }
    const q = req.query as unknown as z.infer<typeof localSignedQuerySchema>;
    const file = await readLocalSignedDocument({
      objectPath: q.path,
      expires: q.expires,
      signature: q.signature,
    });
    const safeName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.data.length));
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(file.data);
  }),
);

export default router;
