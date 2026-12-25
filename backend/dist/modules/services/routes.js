import { Router } from 'express';
import { validateQuery, validateParams } from '../../middleware/validation.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { adminRoute, providerRoute, } from '../../middleware/auth.js';
import { apiLimiter, searchLimiter } from '../../middleware/rateLimiter.js';
import * as serviceService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';
const router = Router();
router.use(apiLimiter);
// Public routes
router.get('/categories', searchLimiter, validateQuery(z.object({ include_inactive: z.coerce.boolean().optional() })), asyncHandler(async (req, res) => {
    const categories = await serviceService.getCategories(req.query.include_inactive === 'true');
    res.json({ data: categories });
}));
router.get('/services', searchLimiter, validateQuery(schemas.serviceSearchSchema), asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const results = await serviceService.searchServices(accessToken, req.query);
    res.json(results);
}));
router.get('/services/:id', validateParams(z.object({ id: z.string().uuid() })), asyncHandler(async (req, res) => {
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const service = await serviceService.getServiceDetail(req.params.id, accessToken);
    res.json({ data: service });
}));
// Protected routes
router.post('/services', providerRoute(async (req, res) => {
    const service = await serviceService.createService(req.user.id, req.headers.authorization.slice(7), req.body);
    res.status(201).json({ data: service });
}));
router.patch('/services/:id', validateParams(z.object({ id: z.string().uuid() })), providerRoute(async (req, res) => {
    const service = await serviceService.updateService(req.params.id, req.user.id, req.headers.authorization.slice(7), req.body);
    res.json({ data: service });
}));
router.delete('/services/:id', providerRoute(async (req, res) => {
    await serviceService.deleteService(req.params.id, req.user.id, req.headers.authorization.slice(7));
    res.status(204).send();
}));
// Category management (Admin only)
router.post('/categories', adminRoute(async (req, res) => {
    const category = await serviceService.createCategory(req.body);
    res.status(201).json({ data: category });
}));
router.patch('/categories/:id', validateParams(z.object({ id: z.string().uuid() })), adminRoute(async (req, res) => {
    const category = await serviceService.updateCategory(req.params.id, req.body);
    res.json({ data: category });
}));
router.delete('/categories/:id', adminRoute(async (req, res) => {
    await serviceService.deleteCategory(req.params.id);
    res.status(204).send();
}));
export default router;
//# sourceMappingURL=routes.js.map