import { Router } from 'express';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation.js';
import { adminRoute, } from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as adminService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';
const router = Router();
router.use(apiLimiter);
// Get all providers (admin)
router.get('/providers', adminRoute(async (req, res) => {
    const result = await adminService.getProviders(req.headers.authorization.slice(7), {
        page: req.query.page ?? 1,
        limit: req.query.limit ?? 20,
        verificationStatus: req.query.verificationStatus,
    });
    res.json({ data: result });
}), validateQuery(schemas.getProvidersQuerySchema));
// Update provider verification status (admin)
router.post('/providers/:id/verification', adminRoute(async (req, res) => {
    await adminService.updateProviderVerification(req.params.id, req.headers.authorization.slice(7), req.body);
    res.json({ data: { success: true } });
}), mutationLimiter, validateParams(z.object({ id: z.string().uuid() })), validateBody(schemas.updateProviderVerificationSchema));
// Get bookings overview (admin)
router.get('/bookings', adminRoute(async (req, res) => {
    const result = await adminService.getBookingsOverview(req.headers.authorization.slice(7), {
        page: req.query.page ?? 1,
        limit: req.query.limit ?? 20,
        status: req.query.status,
        providerId: req.query.providerId,
        customerId: req.query.customerId,
    });
    res.json({ data: result });
}), validateQuery(schemas.getBookingsQuerySchema));
// Get financial report (admin)
router.get('/financial-report', adminRoute(async (req, res) => {
    const result = await adminService.getFinancialReport(req.headers.authorization.slice(7), req.query.periodStart, req.query.periodEnd);
    res.json({ data: result });
}), validateQuery(z.object({
    periodStart: z.string().datetime(),
    periodEnd: z.string().datetime(),
})));
// Update platform config (admin)
router.post('/config', adminRoute(async (req, res) => {
    await adminService.updatePlatformConfig(req.headers.authorization.slice(7), req.body);
    res.json({ data: { success: true } });
}), mutationLimiter, validateBody(schemas.updatePlatformConfigSchema));
// Suspend account (admin)
router.post('/users/:id/suspend', adminRoute(async (req, res) => {
    await adminService.suspendAccount(req.params.id, req.headers.authorization.slice(7), req.body.reason);
    res.json({ data: { success: true } });
}), mutationLimiter, validateParams(z.object({ id: z.string().uuid() })), validateBody(z.object({ reason: z.string().optional() })));
// Reactivate account (admin)
router.post('/users/:id/reactivate', adminRoute(async (req, res) => {
    await adminService.reactivateAccount(req.params.id, req.headers.authorization.slice(7));
    res.json({ data: { success: true } });
}), mutationLimiter, validateParams(z.object({ id: z.string().uuid() })));
export default router;
//# sourceMappingURL=routes.js.map