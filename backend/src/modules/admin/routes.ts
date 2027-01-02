/**
 * Administration routes — mounted at /api/v1/admin.
 *
 * Every route requires the admin role. Every privileged mutation writes an
 * audit log entry with actor, before/after values, IP and user agent.
 */

import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validation.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as adminService from './service.js';
import * as servicesService from '../services/service.js';
import { categoryInputSchema } from '../services/schemas.js';
import { listAuditLogs } from './audit.js';
import {
  analyticsQuerySchema,
  commissionSchema,
  configUpdateSchema,
  disputeResolveSchema,
  disputeStatusSchema,
  documentDecisionSchema,
  listQuerySchema,
  moderationSchema,
  payoutConfirmSchema,
  payoutFailSchema,
  refundConfirmSchema,
  reportQuerySchema,
  reviewReportResolveSchema,
  suspendUserSchema,
  verificationDecisionSchema,
} from './schemas.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

const idParamSchema = z.object({ id: z.string().uuid() });

function auditContext(req: AuthenticatedRequest) {
  return {
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  };
}

function actorOf(req: AuthenticatedRequest) {
  return { id: req.user!.id, email: req.user!.email };
}

// ---------------------------------------------------------------------------
// Overview & analytics
// ---------------------------------------------------------------------------

router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const overview = await adminService.getOverview(getSupabaseAdmin());
    res.json({ data: overview });
  }),
);

router.get(
  '/analytics',
  validateQuery(analyticsQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
    const analytics = await adminService.getAnalytics(getSupabaseAdmin(), q);
    res.json({ data: analytics });
  }),
);

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

router.get(
  '/users',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await adminService.listUsers(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.get(
  '/users/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    const detail = await adminService.getUserDetail(getSupabaseAdmin(), req.params.id);
    res.json({ data: detail });
  }),
);

router.post(
  '/users/:id/suspend',
  validateParams(idParamSchema),
  validateBody(suspendUserSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.suspendUser(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body.reason,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

router.post(
  '/users/:id/reactivate',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.reactivateUser(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Providers & verification
// ---------------------------------------------------------------------------

router.get(
  '/providers',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await adminService.listProviders(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.get(
  '/providers/:id/verification',
  validateParams(idParamSchema),
  asyncHandler(async (req, res) => {
    const detail = await adminService.getProviderVerificationDetail(
      getSupabaseAdmin(),
      req.params.id,
    );
    res.json({ data: detail });
  }),
);

router.get(
  '/providers/:id/verification/documents/:documentId/download',
  validateParams(
    z.object({ id: z.string().uuid(), documentId: z.string().uuid() }),
  ),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const link = await adminService.getVerificationDocumentDownloadUrl(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
      req.params.documentId,
      auditContext(req),
    );
    res.json({ data: link });
  }),
);

router.post(
  '/providers/:id/verification/documents/:documentId',
  validateParams(
    z.object({ id: z.string().uuid(), documentId: z.string().uuid() }),
  ),
  validateBody(documentDecisionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.reviewVerificationDocument(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.params.documentId,
      req.body.decision,
      req.body.note,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

router.post(
  '/providers/:id/verification',
  validateParams(idParamSchema),
  validateBody(verificationDecisionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.decideVerification(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Service moderation
// ---------------------------------------------------------------------------

router.get(
  '/services',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await adminService.listServicesForModeration(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.post(
  '/services/:id/moderate',
  validateParams(idParamSchema),
  validateBody(moderationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.moderateService(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Category management
// ---------------------------------------------------------------------------

router.post(
  '/categories',
  validateBody(categoryInputSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const category = await servicesService.createCategory(
      getSupabaseAdmin(),
      req.body,
    );
    await adminService.logCategoryChange(getSupabaseAdmin(), actorOf(req), 'category.create', category.id, req.body, auditContext(req));
    res.status(201).json({ data: { category } });
  }),
);

router.patch(
  '/categories/:id',
  validateParams(idParamSchema),
  validateBody(categoryInputSchema.partial()),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const category = await servicesService.updateCategory(
      getSupabaseAdmin(),
      req.params.id,
      req.body,
    );
    await adminService.logCategoryChange(getSupabaseAdmin(), actorOf(req), 'category.update', req.params.id, req.body, auditContext(req));
    res.json({ data: { category } });
  }),
);

router.delete(
  '/categories/:id',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await servicesService.deleteCategory(getSupabaseAdmin(), req.params.id);
    await adminService.logCategoryChange(getSupabaseAdmin(), actorOf(req), 'category.delete', req.params.id, null, auditContext(req));
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Bookings
// ---------------------------------------------------------------------------

router.get(
  '/bookings',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await adminService.listAllBookings(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

// ---------------------------------------------------------------------------
// Financial management
// ---------------------------------------------------------------------------

router.get(
  '/financial/transactions',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await adminService.listTransactions(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.get(
  '/financial/report',
  validateQuery(reportQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof reportQuerySchema>;
    const report = await adminService.getFinancialReport(getSupabaseAdmin(), q);
    res.json({ data: report });
  }),
);

router.get(
  '/financial/payouts',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await adminService.listPayoutsAdmin(getSupabaseAdmin(), q);
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.post(
  '/financial/payouts/:id/confirm',
  validateParams(idParamSchema),
  validateBody(payoutConfirmSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.adminConfirmPayout(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body.providerReference,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

router.post(
  '/financial/payouts/:id/fail',
  validateParams(idParamSchema),
  validateBody(payoutFailSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.adminFailPayout(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body.reason,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

router.get(
  '/financial/refunds',
  validateQuery(listQuerySchema.pick({ status: true, limit: true })),
  asyncHandler(async (req, res) => {
    const q = req.query as { status?: string; limit?: string };
    const refunds = await adminService.listRefundsAdmin(getSupabaseAdmin(), {
      status: q.status,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    res.json({ data: { refunds } });
  }),
);

router.post(
  '/financial/refunds/:id/confirm',
  validateParams(idParamSchema),
  validateBody(refundConfirmSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.adminConfirmRefund(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body.providerReference,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

router.post(
  '/financial/payments/:id/sync',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await adminService.adminSyncPayment(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      auditContext(req),
    );
    res.json({ data: result });
  }),
);

// ---------------------------------------------------------------------------
// Platform configuration
// ---------------------------------------------------------------------------

router.get(
  '/config',
  asyncHandler(async (_req, res) => {
    const config = await adminService.listConfig(getSupabaseAdmin());
    res.json({ data: { config } });
  }),
);

router.put(
  '/config/commission',
  validateBody(commissionSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await adminService.setGlobalCommissionBps(
      getSupabaseAdmin(),
      actorOf(req),
      req.body.commissionBps,
      auditContext(req),
    );
    res.json({ data: result });
  }),
);

router.put(
  '/config/:key',
  validateParams(z.object({ key: z.string().min(1).max(60) })),
  validateBody(configUpdateSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.updateConfigKey(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.key,
      req.body.value,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Disputes
// ---------------------------------------------------------------------------

router.get(
  '/disputes',
  validateQuery(listQuerySchema.pick({ status: true, limit: true })),
  asyncHandler(async (req, res) => {
    const q = req.query as { status?: string; limit?: string };
    const disputes = await adminService.listDisputes(getSupabaseAdmin(), {
      status: q.status,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    res.json({ data: { disputes } });
  }),
);

router.patch(
  '/disputes/:id/status',
  validateParams(idParamSchema),
  validateBody(disputeStatusSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.updateDisputeStatus(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body.status,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

router.post(
  '/disputes/:id/resolve',
  validateParams(idParamSchema),
  validateBody(disputeResolveSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.resolveDispute(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Review reports
// ---------------------------------------------------------------------------

router.get(
  '/review-reports',
  asyncHandler(async (_req, res) => {
    const reports = await adminService.listReviewReports(getSupabaseAdmin());
    res.json({ data: { reports } });
  }),
);

router.post(
  '/review-reports/:id/resolve',
  validateParams(idParamSchema),
  validateBody(reviewReportResolveSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await adminService.resolveReviewReport(
      getSupabaseAdmin(),
      actorOf(req),
      req.params.id,
      req.body,
      auditContext(req),
    );
    res.status(204).end();
  }),
);

// ---------------------------------------------------------------------------
// Audit logs & maintenance
// ---------------------------------------------------------------------------

router.get(
  '/audit-logs',
  validateQuery(listQuerySchema),
  asyncHandler(async (req, res) => {
    const q = req.query as unknown as z.infer<typeof listQuerySchema>;
    const result = await listAuditLogs(getSupabaseAdmin(), {
      cursor: q.cursor,
      limit: q.limit,
      action: q.action,
    });
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.post(
  '/maintenance/expire-bookings',
  asyncHandler(async (_req, res) => {
    const expired = await adminService.runExpirySweep(getSupabaseAdmin());
    res.json({ data: { expired } });
  }),
);

export default router;