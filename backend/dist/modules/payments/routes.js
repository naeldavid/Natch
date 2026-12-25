import { Router } from 'express';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { authRoute, customerRoute, providerRoute, } from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as paymentService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';
const router = Router();
router.use(apiLimiter);
// Create payment intent (Customer)
router.post('/payments/intent', customerRoute(async (req, res) => {
    const intent = await paymentService.createPaymentIntent(req.user.id, req.headers.authorization.slice(7), req.body);
    res.json({ data: intent });
}));
// Confirm payment (webhook or customer)
router.post('/payments/confirm', mutationLimiter, validateBody(schemas.confirmPaymentSchema), authRoute(async (req, res) => {
    const result = await paymentService.confirmPayment(req.body.paymentId, req.headers.authorization.slice(7));
    res.json({ data: result });
}));
// Refund
router.post('/payments/refund', authRoute(async (req, res) => {
    const result = await paymentService.createRefund(req.user.id, req.headers.authorization.slice(7), req.body);
    res.json({ data: result });
}));
// Get payment detail
router.get('/payments/:id', validateParams(z.object({ id: z.string().uuid() })), authRoute(async (req, res) => {
    const payment = await paymentService.getPaymentDetail(req.params.id, req.headers.authorization.slice(7));
    res.json({ data: payment });
}));
// Provider payouts
router.get('/provider/me/payouts', providerRoute(async (req, res) => {
    const payouts = await paymentService.listPayouts(req.user.id, req.headers.authorization.slice(7), {
        status: req.query.status,
        cursor: req.query.cursor,
        limit: parseInt(req.query.limit) || 20,
    });
    res.json(payouts);
}));
router.get('/provider/me/earnings', providerRoute(async (req, res) => {
    const earnings = await paymentService.getEarningsSummary(req.user.id, req.headers.authorization.slice(7));
    res.json({ data: earnings });
}));
// PayDunya webhook
router.post('/webhooks/paydunya', asyncHandler(async (req, res) => {
    const signature = req.headers['paydunya-signature'];
    const payload = req.body;
    const webhookEvent = await paymentService.verifyWebhook(payload, signature);
    if (!webhookEvent) {
        res.status(400).json({ error: 'Invalid signature' });
        return;
    }
    // Handle webhook event
    if (webhookEvent.type === 'payment.succeeded') {
        await paymentService.handlePaymentSucceeded(webhookEvent);
    }
    else if (webhookEvent.type === 'payment.failed') {
        await paymentService.handlePaymentFailed(webhookEvent);
    }
    res.status(200).json({ received: true });
}));
export default router;
//# sourceMappingURL=routes.js.map