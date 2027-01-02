import assert from 'node:assert/strict';
import { assertStatus } from './harness.mjs';

async function createAndPayBooking(ctx, client, scheduledStart, label) {
  const created = await client.call('POST', '/api/v1/bookings', {
    body: { serviceId: ctx.ids.serviceId, scheduledStart },
    headers: { 'Idempotency-Key': `e2e-${label}-booking-${ctx.runId}` },
    expected: 201,
  });
  const bookingId = created.data.booking.id;
  await ctx.api('provider').call('PATCH', `/api/v1/bookings/${bookingId}/accept`, {
    expected: 200,
  });
  const intent = await client.call('POST', '/api/v1/payments/intent', {
    body: { bookingId, paymentMethod: 'orange_money' },
    headers: { 'Idempotency-Key': `e2e-${label}-pay-${ctx.runId}` },
    expected: 201,
  });
  const reference = intent.data.checkoutUrl.split('/').pop();
  await ctx.createClient('anon').call('POST', `/api/v1/payments/mock/${reference}/pay`, {
    expected: 200,
  });
  const detail = await client.call('GET', `/api/v1/bookings/${bookingId}`, { expected: 200 });
  assert.equal(detail.data.booking.status, 'confirmed');
  assert.equal(detail.data.booking.payment.status, 'succeeded');
  return { bookingId, paymentId: intent.data.paymentId };
}

export function financialSteps() {
  return [
    {
      name: 'refund: paid booking cancellation, pending manual refund, admin confirm, ledger balance',
      async fn(ctx) {
        const c2 = ctx.api('customer2');
        const p = ctx.api('provider');
        const a = ctx.api('admin');

        const { bookingId, paymentId } = await createAndPayBooking(
          ctx,
          c2,
          ctx.state.schedule.refund,
          'refund',
        );

        await a.call('PUT', '/api/v1/admin/config/payment_provider', {
          body: { value: 'paydunya' },
          expected: 204,
        });

        const cancelled = await c2.call('PATCH', `/api/v1/bookings/${bookingId}/cancel`, {
          body: { reason: 'Empêchement de dernière minute' },
          expected: 200,
        });
        assert.equal(cancelled.data.booking.status, 'cancelled');

        const pendingRefunds = await a.call(
          'GET',
          '/api/v1/admin/financial/refunds?status=pending',
          { expected: 200 },
        );
        const refund = pendingRefunds.data.refunds.find((r) => {
          const payment = Array.isArray(r.payment) ? r.payment[0] : r.payment;
          return payment?.id === paymentId;
        });
        assert.ok(refund, 'pending refund should exist');
        assert.equal(refund.amount_xof, 15000);
        assert.equal(refund.reason, 'customer_request');
        ctx.ids.refundId = refund.id;

        await a.call('POST', `/api/v1/admin/financial/refunds/${refund.id}/confirm`, {
          body: { providerReference: `e2e-manual-refund-${ctx.runId}` },
          expected: 204,
        });

        const detail = await c2.call('GET', `/api/v1/bookings/${bookingId}`, { expected: 200 });
        assert.equal(detail.data.booking.status, 'refunded');
        assert.equal(detail.data.booking.payment.status, 'refunded');
        assert.equal(detail.data.booking.payment.refundedAmountXof, 15000);

        const succeededRefunds = await a.call(
          'GET',
          '/api/v1/admin/financial/refunds?status=succeeded',
          { expected: 200 },
        );
        assert.ok(succeededRefunds.data.refunds.some((r) => r.id === refund.id));

        const ledger = await ctx.localRest(
          `financial_ledger?payment_id=eq.${paymentId}&order=created_at.asc`,
        );
        assert.equal(ledger.length, 6);
        assert.equal(ledger.reduce((sum, e) => sum + e.amount_xof, 0), 0);
        const types = ledger.map((e) => e.entry_type);
        assert.ok(types.includes('refund_issued'));
        assert.ok(types.includes('commission_reversal'));
        assert.ok(types.includes('provider_receivable_reversal'));

        const wrongReason = await c2.request('POST', '/api/v1/refunds', {
          body: { paymentId, reason: 'provider_cancelled' },
        });
        assertStatus(wrongReason, 403, 'customer cannot use provider refund reason');

        await a.call('PUT', '/api/v1/admin/config/payment_provider', {
          body: { value: 'mock' },
          expected: 204,
        });
      },
    },
    {
      name: 'dispute: duplicate rejection, admin review and partial refund resolution',
      async fn(ctx) {
        const c2 = ctx.api('customer2');
        const p = ctx.api('provider');
        const a = ctx.api('admin');

        const { bookingId, paymentId } = await createAndPayBooking(
          ctx,
          c2,
          ctx.state.schedule.dispute,
          'dispute',
        );

        const opened = await c2.call('POST', `/api/v1/bookings/${bookingId}/dispute`, {
          body: {
            reason: 'Prestation incomplète',
            description: 'Les vitres n’ont pas été nettoyées.',
          },
          expected: 201,
        });
        const disputeId = opened.data.disputeId;
        ctx.ids.disputeId = disputeId;

        const duplicate = await c2.request('POST', `/api/v1/bookings/${bookingId}/dispute`, {
          body: { reason: 'Deuxième litige simultané' },
        });
        assertStatus(duplicate, 409, 'duplicate active dispute');

        const disputedBooking = await c2.call('GET', `/api/v1/bookings/${bookingId}`, {
          expected: 200,
        });
        assert.equal(disputedBooking.data.booking.status, 'disputed');

        const startDisputed = await p.request('PATCH', `/api/v1/bookings/${bookingId}/start`);
        assertStatus(startDisputed, 409, 'cannot start disputed booking');

        await a.call('PATCH', `/api/v1/admin/disputes/${disputeId}/status`, {
          body: { status: 'under_review' },
          expected: 204,
        });

        const underReview = await a.call('GET', '/api/v1/admin/disputes?status=under_review', {
          expected: 200,
        });
        assert.ok(underReview.data.disputes.some((d) => d.id === disputeId));

        await a.call('POST', `/api/v1/admin/disputes/${disputeId}/resolve`, {
          body: {
            resolution: 'Remboursement partiel accordé au client',
            resolutionType: 'partial_refund',
            refundAmountXof: 5000,
            finalBookingStatus: 'cancelled',
          },
          expected: 204,
        });

        const detail = await c2.call('GET', `/api/v1/bookings/${bookingId}`, { expected: 200 });
        assert.equal(detail.data.booking.status, 'cancelled');
        assert.equal(detail.data.booking.payment.status, 'partially_refunded');
        assert.equal(detail.data.booking.payment.refundedAmountXof, 5000);

        const ledger = await ctx.localRest(
          `financial_ledger?payment_id=eq.${paymentId}&order=created_at.asc`,
        );
        assert.equal(ledger.length, 6);
        assert.equal(ledger.reduce((sum, e) => sum + e.amount_xof, 0), 0);

        const resolved = await a.call('GET', '/api/v1/admin/disputes?status=resolved', {
          expected: 200,
        });
        const resolvedDispute = resolved.data.disputes.find((d) => d.id === disputeId);
        assert.ok(resolvedDispute);
        assert.equal(resolvedDispute.resolutionType, 'partial_refund');
        assert.equal(resolvedDispute.refundAmountXof, 5000);

        const resolveAgain = await a.request(
          'POST',
          `/api/v1/admin/disputes/${disputeId}/resolve`,
          { body: { resolution: 'Déjà résolu', resolutionType: 'no_refund' } },
        );
        assertStatus(resolveAgain, 409, 'resolve dispute twice');

        const earnings = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(earnings.data.balance.total_earnings_xof, 28800);
        assert.equal(earnings.data.balance.available_xof, 28800);
        assert.equal(earnings.data.totals.grossXof, 52000);
        assert.equal(earnings.data.totals.commissionXof, 5200);
        assert.equal(earnings.data.totals.netXof, 46800);
        assert.equal(earnings.data.totals.refundedXof, 20000);
        assert.equal(earnings.data.paymentCount, 3);
      },
    },
    {
      name: 'payouts: minimum/insufficient balance, concurrent idempotency, fail/confirm, atomic over-allocation guard',
      async fn(ctx) {
        const p = ctx.api('provider');
        const a = ctx.api('admin');

        const belowMin = await p.request('POST', '/api/v1/payouts', {
          body: { amountXof: 1000 },
          headers: { 'Idempotency-Key': `e2e-payout-min-${ctx.runId}` },
        });
        assertStatus(belowMin, 400, 'payout below minimum');

        const insufficient = await p.request('POST', '/api/v1/payouts', {
          body: { amountXof: 100000 },
          headers: { 'Idempotency-Key': `e2e-payout-insufficient-${ctx.runId}` },
        });
        assertStatus(insufficient, 409, 'payout exceeding balance');

        const sameKey = `e2e-payout-idem-${ctx.runId}`;
        const idemResponses = await Promise.all(
          Array.from({ length: 3 }, () =>
            p.request('POST', '/api/v1/payouts', {
              body: { amountXof: 5000 },
              headers: { 'Idempotency-Key': sameKey },
            }),
          ),
        );
        for (const res of idemResponses) assertStatus(res, 201, 'concurrent idempotent payout');
        const payoutIds = new Set(idemResponses.map((r) => r.body.data.payoutId));
        assert.equal(payoutIds.size, 1);
        assert.equal(idemResponses[0].body.data.status, 'pending');
        assert.equal(idemResponses[0].body.data.manualProcessingRequired, true);
        const payoutA = [...payoutIds][0];

        const afterReserve = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(afterReserve.data.balance.pending_payout_xof, 5000);
        assert.equal(afterReserve.data.balance.available_xof, 23800);

        await a.call('POST', `/api/v1/admin/financial/payouts/${payoutA}/fail`, {
          body: { reason: 'Coordonnées mobile money incorrectes' },
          expected: 204,
        });
        const afterFail = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(afterFail.data.balance.pending_payout_xof, 0);
        assert.equal(afterFail.data.balance.available_xof, 28800);

        const payoutBRes = await p.call('POST', '/api/v1/payouts', {
          body: { amountXof: 5000 },
          headers: { 'Idempotency-Key': `e2e-payout-b-${ctx.runId}` },
          expected: 201,
        });
        const payoutB = payoutBRes.data.payoutId;
        await a.call('POST', `/api/v1/admin/financial/payouts/${payoutB}/confirm`, {
          body: { providerReference: `e2e-manual-payout-${ctx.runId}` },
          expected: 204,
        });
        const afterB = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(afterB.data.balance.paid_out_xof, 5000);
        assert.equal(afterB.data.balance.pending_payout_xof, 0);
        assert.equal(afterB.data.balance.available_xof, 23800);

        const confirmAgain = await a.request(
          'POST',
          `/api/v1/admin/financial/payouts/${payoutB}/confirm`,
          { body: {} },
        );
        assertStatus(confirmAgain, 409, 'confirm already settled payout');

        const providerPayouts = await p.call('GET', '/api/v1/payouts', { expected: 200 });
        assert.ok(providerPayouts.data.some((po) => po.id === payoutB && po.status === 'paid'));

        const adminFailed = await a.call('GET', '/api/v1/admin/financial/payouts?status=failed', {
          expected: 200,
        });
        assert.ok(adminFailed.data.some((po) => po.id === payoutA && po.status === 'failed'));

        // 23800 available: exactly three 6000-XOF payouts can fit; two must fail.
        const concurrent = await Promise.all(
          Array.from({ length: 5 }, (_, index) =>
            p.request('POST', '/api/v1/payouts', {
              body: { amountXof: 6000 },
              headers: { 'Idempotency-Key': `e2e-payout-concurrent-${ctx.runId}-${index}` },
            }),
          ),
        );
        const successes = concurrent.filter((r) => r.status === 201);
        const conflicts = concurrent.filter((r) => r.status === 409);
        assert.equal(successes.length, 3, 'exactly three concurrent payouts should fit');
        assert.equal(conflicts.length, 2, 'over-allocation attempts must be rejected');
        const concurrentIds = successes.map((r) => r.body.data.payoutId);
        assert.equal(new Set(concurrentIds).size, 3);

        const afterConcurrent = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(afterConcurrent.data.balance.pending_payout_xof, 18000);
        assert.equal(afterConcurrent.data.balance.available_xof, 5800);

        await a.call('POST', `/api/v1/admin/financial/payouts/${concurrentIds[0]}/confirm`, {
          body: { providerReference: `e2e-concurrent-settled-${ctx.runId}` },
          expected: 204,
        });
        await a.call('POST', `/api/v1/admin/financial/payouts/${concurrentIds[1]}/fail`, {
          body: { reason: 'Échec simulé de virement' },
          expected: 204,
        });
        await a.call('POST', `/api/v1/admin/financial/payouts/${concurrentIds[2]}/fail`, {
          body: { reason: 'Compte fermé' },
          expected: 204,
        });

        const finalEarnings = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(finalEarnings.data.balance.total_earnings_xof, 28800);
        assert.equal(finalEarnings.data.balance.paid_out_xof, 11000);
        assert.equal(finalEarnings.data.balance.pending_payout_xof, 0);
        assert.equal(finalEarnings.data.balance.available_xof, 17800);

        const settledLedger = await ctx.localRest(
          `financial_ledger?provider_id=eq.${ctx.ids.providerId}&entry_type=eq.payout_settled&order=created_at.asc`,
        );
        assert.equal(settledLedger.length, 2);
        assert.equal(
          settledLedger.reduce((sum, e) => sum + e.amount_xof, 0),
          -11000,
        );
      },
    },
    {
      name: 'admin reporting, audit trail, suspension/reactivation',
      async fn(ctx) {
        const a = ctx.api('admin');
        const c2 = ctx.api('customer2');

        const overview = await a.call('GET', '/api/v1/admin/overview', { expected: 200 });
        assert.equal(overview.data.users.providers, 1);
        assert.equal(overview.data.users.verifiedProviders, 1);
        assert.equal(overview.data.users.pendingVerifications, 0);
        assert.equal(overview.data.catalog.services, 2);
        assert.ok(overview.data.bookings.total >= 3);
        assert.equal(overview.data.bookings.completed, 1);
        assert.equal(overview.data.disputes.open, 0);
        assert.equal(overview.data.financial.transactionVolumeXof, 52000);
        assert.equal(overview.data.financial.commissionRevenueXof, 5200);
        assert.equal(overview.data.financial.providerProceedsXof, 46800);
        assert.equal(overview.data.financial.pendingPayoutsCount, 0);
        assert.equal(overview.data.financial.pendingPayoutsXof, 0);

        const analytics = await a.call('GET', '/api/v1/admin/analytics?days=30', {
          expected: 200,
        });
        assert.equal(analytics.data.days, 30);
        assert.equal(analytics.data.series.length, 30);
        const volume = analytics.data.series.reduce((sum, d) => sum + d.volume, 0);
        const commission = analytics.data.series.reduce((sum, d) => sum + d.commission, 0);
        assert.equal(volume, 52000);
        assert.equal(commission, 5200);
        const categoryStat = analytics.data.popularCategories.find(
          (c) => c.name === `Jardinage E2E ${ctx.runId}`,
        );
        assert.ok(categoryStat);
        assert.equal(categoryStat.count, 2);

        const report = await a.call(
          'GET',
          '/api/v1/admin/financial/report?from=2000-01-01&to=2999-01-01',
          { expected: 200 },
        );
        assert.equal(report.data.transactionCount, 3);
        assert.equal(report.data.grossVolumeXof, 52000);
        assert.equal(report.data.commissionRevenueXof, 5200);
        assert.equal(report.data.providerProceedsXof, 46800);
        assert.equal(report.data.refundedXof, 20000);
        assert.equal(report.data.pendingPayoutsXof, 0);
        assert.equal(report.data.paidOutXof, 11000);

        const transactions = await a.call(
          'GET',
          '/api/v1/admin/financial/transactions?limit=100',
          { expected: 200 },
        );
        assert.ok(transactions.data.length >= 3);

        const adminBookings = await a.call('GET', '/api/v1/admin/bookings?limit=100', {
          expected: 200,
        });
        assert.ok(adminBookings.data.some((b) => b.id === ctx.ids.mainBookingId));

        const users = await a.call('GET', '/api/v1/admin/users?query=e2e.&limit=100', {
          expected: 200,
        });
        assert.ok(users.data.some((u) => u.email === ctx.emails.customer2));
        const userDetail = await a.call('GET', `/api/v1/admin/users/${ctx.ids.customer2UserId}`, {
          expected: 200,
        });
        assert.equal(userDetail.data.user.id, ctx.ids.customer2UserId);

        for (const action of [
          'category.create',
          'provider.verification_approve',
          'service.approved',
          'config.global_commission_bps',
          'refund.confirm_executed',
          'dispute.resolve',
          'payout.confirm_settled',
          'payout.mark_failed',
          'review_report.actioned',
        ]) {
          const logs = await a.call(
            'GET',
            `/api/v1/admin/audit-logs?action=${encodeURIComponent(action)}&limit=100`,
            { expected: 200 },
          );
          assert.ok(logs.data.length > 0, `expected audit logs for ${action}`);
          assert.equal(logs.data[0].action, action);
        }

        await a.call('POST', `/api/v1/admin/users/${ctx.ids.customer2UserId}/suspend`, {
          body: { reason: 'Vérification de compte' },
          expected: 204,
        });

        const suspendedMe = await c2.request('GET', '/api/v1/users/me');
        assertStatus(suspendedMe, 403, 'suspended user existing token');

        const suspendedLogin = await ctx.createClient('customer2-login').request(
          'POST',
          '/api/v1/auth/login',
          { body: { email: ctx.emails.customer2, password: ctx.password } },
        );
        assertStatus(suspendedLogin, 401, 'suspended user login');

        await a.call('POST', `/api/v1/admin/users/${ctx.ids.customer2UserId}/reactivate`, {
          expected: 204,
        });

        const restoredMe = await c2.call('GET', '/api/v1/users/me', { expected: 200 });
        assert.equal(restoredMe.data.user.email, ctx.emails.customer2);

        const relogin = await ctx.createClient('customer2-relogin').call(
          'POST',
          '/api/v1/auth/login',
          { body: { email: ctx.emails.customer2, password: ctx.password }, expected: 200 },
        );
        assert.ok(relogin.data.session.accessToken);

        for (const action of ['user.suspend', 'user.reactivate']) {
          const logs = await a.call(
            'GET',
            `/api/v1/admin/audit-logs?action=${encodeURIComponent(action)}&limit=10`,
            { expected: 200 },
          );
          assert.ok(logs.data.length > 0, `expected audit logs for ${action}`);
        }
      },
    },
  ];
}
