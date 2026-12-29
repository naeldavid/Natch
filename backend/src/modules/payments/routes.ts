/**
 * Payment HTTP routes.
 *
 * Mounted paths (see src/index.ts):
 *   /api/v1/payments            — intents, status, sync, mock checkout (dev)
 *   /api/v1/payments/webhooks/* — provider webhooks (raw body, mounted first)
 *   /api/v1/payouts             — provider payout requests & history
 *   /api/v1/refunds             — refund requests
 *   /api/v1/admin/financial/*   — admin financial operations (admin module)
 */

import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import { config } from '../../config/index.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import { getPaymentProvider } from '../../shared/payment-provider.js';
import { NotFoundError } from '../../shared/errors.js';
import * as paymentsService from './service.js';
import { createPaymentIntentSchema } from './schemas.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

// ---------------------------------------------------------------------------
// Payment intents (customer)
// ---------------------------------------------------------------------------

router.post(
  '/intent',
  requireAuth,
  requireRole('customer', 'provider', 'admin'),
  mutationLimiter,
  validateBody(createPaymentIntentSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const idempotencyKey =
      (req.headers['idempotency-key'] as string | undefined) ??
      `${req.user!.id}:${req.body.bookingId}`;

    const intent = await paymentsService.createPaymentIntent(getSupabaseAdmin(), {
      userId: req.user!.id,
      bookingId: req.body.bookingId,
      paymentMethod: req.body.paymentMethod,
      idempotencyKey,
    });
    res.status(201).json({ data: intent });
  }),
);

router.get(
  '/:id',
  requireAuth,
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const payment = await paymentsService.getPaymentDetail(getSupabaseAdmin(), {
      userId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
      paymentId: req.params.id,
    });
    res.json({ data: { payment } });
  }),
);

/** Re-confirm a payment's status with the provider (participants only). */
router.post(
  '/:id/sync',
  requireAuth,
  validateParams(idParamSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    // Authorization: only participants may trigger a sync.
    const detail = await paymentsService.getPaymentDetail(getSupabaseAdmin(), {
      userId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
      paymentId: req.params.id,
    });
    void detail;

    const result = await paymentsService.syncPaymentStatus(
      getSupabaseAdmin(),
      req.params.id,
    );
    res.json({ data: result });
  }),
);

// ---------------------------------------------------------------------------
// Mock checkout (development / testing ONLY — never mounted in production)
// ---------------------------------------------------------------------------

if (!config.isProduction) {
  const mockRouter = Router();

  mockRouter.get(
    '/mock/checkout/:reference',
    asyncHandler(async (req, res) => {
      const reference = req.params.reference;
      if (!reference.startsWith('mock_')) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Paiement mock introuvable' } });
        return;
      }

      const { data: payment } = await getSupabaseAdmin()
        .from('payments')
        .select('id, amount_xof, status, booking:bookings ( booking_number )')
        .eq('provider_reference', reference)
        .maybeSingle();

      const booking = payment?.booking as unknown;
      const bookingRow = Array.isArray(booking) ? booking[0] : booking;

      res.type('html').send(`<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Natch — Paiement simulé</title>
<style>
  body { font-family: -apple-system, system-ui, sans-serif; background: #0f172a; color: #f8fafc;
         display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
  .card { background: #1e293b; border-radius: 16px; padding: 32px; max-width: 420px; width: 90%;
          text-align: center; }
  .badge { background: #f59e0b; color: #0f172a; font-size: 12px; font-weight: 700;
           padding: 4px 10px; border-radius: 999px; text-transform: uppercase; }
  h1 { font-size: 20px; margin: 16px 0 8px; }
  .amount { font-size: 32px; font-weight: 800; margin: 8px 0 24px; }
  button { display: block; width: 100%; padding: 14px; border: 0; border-radius: 10px;
           font-size: 16px; font-weight: 600; cursor: pointer; margin-bottom: 12px; }
  .pay { background: #22c55e; color: #052e16; }
  .fail { background: #334155; color: #f8fafc; }
  .note { font-size: 12px; color: #94a3b8; margin-top: 8px; }
</style></head>
<body>
  <div class="card">
    <span class="badge">Simulation</span>
    <h1>Paiement simulé — environnement de développement</h1>
    <div class="amount">${(payment?.amount_xof ?? 0).toLocaleString('fr-SN')} FCFA</div>
    <p>Réservation ${String((bookingRow as { booking_number?: string } | null)?.booking_number ?? '')}</p>
    <p>Statut actuel : <strong>${payment?.status ?? 'inconnu'}</strong></p>
    <button class="pay" onclick="act('pay')">Simuler un paiement réussi</button>
    <button class="fail" onclick="act('fail')">Simuler un échec</button>
    <p class="note">Aucun argent réel n'est impliqué. Cette page n'existe pas en production.</p>
  </div>
  <script>
    async function act(action) {
      const res = await fetch('/api/v1/payments/mock/${reference}/' + action, { method: 'POST' });
      const json = await res.json().catch(() => ({}));
      alert(json.message ?? JSON.stringify(json));
      location.reload();
    }
  </script>
</body></html>`);
    }),
  );

  for (const action of ['pay', 'fail'] as const) {
    mockRouter.post(
      `/mock/:reference/${action}`,
      asyncHandler(async (req, res) => {
        const reference = req.params.reference;
        const { MockPaymentProvider } = await import('./adapters/mock-provider.js');
        const mock = getPaymentProvider('mock');
        if (!(mock instanceof MockPaymentProvider)) {
          throw new NotFoundError('Mock provider');
        }

        const ok =
          action === 'pay'
            ? mock.simulateSuccess(reference)
            : mock.simulateFailure(reference);

        if (!ok) {
          res.status(409).json({ message: 'Paiement déjà traité ou référence inconnue' });
          return;
        }

        // Apply through the same authoritative path as a webhook: re-confirm
        // with the provider and run the state machine.
        const { data: payment } = await getSupabaseAdmin()
          .from('payments')
          .select('id, status, booking_id, customer_id, provider_id, amount_xof, commission_bps_snapshot')
          .eq('provider_reference', reference)
          .maybeSingle();

        if (payment) {
          const statusResult = await mock.getPaymentStatus(reference);
          if (statusResult.status === 'succeeded') {
            await paymentsService.applyPaymentSucceeded(getSupabaseAdmin(), payment, {
              providerTransactionId: statusResult.providerTransactionId,
              amountXof: statusResult.amountXof,
              paidAt: statusResult.paidAt,
              source: 'mock',
            });
          } else if (statusResult.status === 'failed') {
            await paymentsService.applyPaymentFailed(getSupabaseAdmin(), payment, {
              reason: 'failed',
              source: 'mock',
            });
          }
        }

        res.json({
          message:
            action === 'pay'
              ? 'Paiement simulé réussi — la réservation est confirmée'
              : 'Échec simulé enregistré',
        });
      }),
    );
  }

  router.use(mockRouter);
}

export default router;