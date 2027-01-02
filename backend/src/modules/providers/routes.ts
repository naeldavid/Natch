import { Router } from 'express';
import express from 'express';
import { z } from 'zod';
import { config } from '../../config/index.js';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import { downloadLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import { UnsupportedMediaTypeError } from '../../shared/errors.js';
import * as providersService from './service.js';
import {
  createVerificationDocument,
  deleteVerificationDocument,
  getMyDocumentDownloadUrl,
  replaceVerificationDocument,
} from './verificationDocuments.js';
import {
  ALLOWED_VERIFICATION_MIME_LIST,
  normalizeMimeType,
} from './documentStorage.js';
import {
  becomeProviderSchema,
  paymentAccountSchema,
  slotsQuerySchema,
  unavailableDateSchema,
  updateProviderProfileSchema,
  updateWeeklyAvailabilitySchema,
  verificationDocumentUploadQuerySchema,
  weeklyAvailabilitySchema,
} from './schemas.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

/**
 * Raw binary parser restricted to allowlisted document MIME types and the
 * configured maximum size. Non-allowlisted types are not parsed and are
 * rejected explicitly by the handler below.
 */
const rawDocumentUpload = express.raw({
  type: (req) => {
    const mime = normalizeMimeType(req.headers['content-type']);
    return ALLOWED_VERIFICATION_MIME_LIST.includes(mime);
  },
  limit: config.storage.verificationDocMaxBytes,
});

function assertAllowedUploadContentType(contentType: string | undefined): void {
  const mime = normalizeMimeType(contentType);
  if (!ALLOWED_VERIFICATION_MIME_LIST.includes(mime)) {
    throw new UnsupportedMediaTypeError(
      'Format de document non pris en charge (JPEG, PNG, WebP ou PDF uniquement)',
    );
  }
}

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
  validateQuery(verificationDocumentUploadQuerySchema),
  rawDocumentUpload,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    assertAllowedUploadContentType(req.headers['content-type']);
    const q = req.query as unknown as z.infer<typeof verificationDocumentUploadQuerySchema>;
    const document = await createVerificationDocument(
      getSupabaseAdmin(),
      req.user!.id,
      {
        documentType: q.documentType,
        fileName: q.fileName,
        mimeType: req.headers['content-type'],
        data: req.body,
      },
    );
    res.status(201).json({ data: { document } });
  }),
);

router.put(
  '/me/verification/documents/:id',
  mutationLimiter,
  validateParams(idParamSchema),
  validateQuery(verificationDocumentUploadQuerySchema),
  rawDocumentUpload,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    assertAllowedUploadContentType(req.headers['content-type']);
    const q = req.query as unknown as z.infer<typeof verificationDocumentUploadQuerySchema>;
    const document = await replaceVerificationDocument(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      {
        documentType: q.documentType,
        fileName: q.fileName,
        mimeType: req.headers['content-type'],
        data: req.body,
      },
    );
    res.json({ data: { document } });
  }),
);

router.delete(
  '/me/verification/documents/:id',
  mutationLimiter,
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await deleteVerificationDocument(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.status(204).end();
  }),
);

router.get(
  '/me/verification/documents/:id/download',
  downloadLimiter,
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const link = await getMyDocumentDownloadUrl(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.json({ data: link });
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