import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { assertStatus } from './harness.mjs';

export function bookingSteps() {
  return [
    {
      name: 'booking: validation, idempotency, ownership, state machine, payment retry',
      async fn(ctx) {
        const c = ctx.api('customer');
        const c2 = ctx.api('customer2');
        const p = ctx.api('provider');
        const a = ctx.api('admin');
        const sched = ctx.state.schedule;

        const missingService = await c.request('POST', '/api/v1/bookings', {
          body: { serviceId: crypto.randomUUID(), scheduledStart: sched.main },
          headers: { 'Idempotency-Key': `e2e-missing-${ctx.runId}` },
        });
        assertStatus(missingService, 404, 'booking unknown service');

        const crossPackage = await c.request('POST', '/api/v1/bookings', {
          body: {
            serviceId: ctx.ids.service2Id,
            scheduledStart: sched.main,
            packageIds: [ctx.ids.packageId],
          },
          headers: { 'Idempotency-Key': `e2e-cross-pkg-${ctx.runId}` },
        });
        assertStatus(crossPackage, 400, 'cross-service package');

        const crossAddOn = await c.request('POST', '/api/v1/bookings', {
          body: {
            serviceId: ctx.ids.service2Id,
            scheduledStart: sched.main,
            addOnIds: [ctx.ids.addOnId],
          },
          headers: { 'Idempotency-Key': `e2e-cross-addon-${ctx.runId}` },
        });
        assertStatus(crossAddOn, 400, 'cross-service add-on');

        const bookingBody = {
          serviceId: ctx.ids.serviceId,
          scheduledStart: sched.main,
          packageIds: [ctx.ids.packageId],
          addOnIds: [ctx.ids.addOnId],
          address: {
            addressLine1: '12 rue de la Corniche',
            city: 'Dakar',
            recipientName: 'Awa Diop',
            phone: '+221771234567',
          },
          customerNotes: 'Merci de prévoir les vitres.',
        };
        const created = await c.call('POST', '/api/v1/bookings', {
          body: bookingBody,
          headers: { 'Idempotency-Key': `e2e-booking-main-${ctx.runId}` },
          expected: 201,
        });
        const booking = created.data.booking;
        ctx.ids.mainBookingId = booking.id;
        assert.equal(booking.status, 'pending');
        assert.equal(booking.pricing.basePriceXof, 15000);
        assert.equal(booking.pricing.packagesPriceXof, 5000);
        assert.equal(booking.pricing.addOnsPriceXof, 2000);
        assert.equal(booking.pricing.travelFeeXof, 0);
        assert.equal(booking.pricing.totalAmountXof, 22000);
        assert.equal(booking.selectedOptions.length, 2);

        const replay = await c.call('POST', '/api/v1/bookings', {
          body: bookingBody,
          headers: { 'Idempotency-Key': `e2e-booking-main-${ctx.runId}` },
          expected: 201,
        });
        assert.equal(replay.data.booking.id, booking.id);

        const stolenKey = await c2.request('POST', '/api/v1/bookings', {
          body: { ...bookingBody, scheduledStart: sched.dispute },
          headers: { 'Idempotency-Key': `e2e-booking-main-${ctx.runId}` },
        });
        assertStatus(stolenKey, 409, 'idempotency key reused by another customer');

        const outsiderDetail = await c2.request('GET', `/api/v1/bookings/${booking.id}`);
        assertStatus(outsiderDetail, 403, 'booking detail outsider');

        const customerAccept = await c.request('PATCH', `/api/v1/bookings/${booking.id}/accept`);
        assertStatus(customerAccept, 403, 'customer cannot accept booking');

        const startTooEarly = await p.request('PATCH', `/api/v1/bookings/${booking.id}/start`);
        assertStatus(startTooEarly, 409, 'start pending booking');

        const completeTooEarly = await p.request('PATCH', `/api/v1/bookings/${booking.id}/complete`);
        assertStatus(completeTooEarly, 409, 'complete pending booking');

        const paymentWhileDisabled = await c.request('POST', '/api/v1/payments/intent', {
          body: { bookingId: booking.id },
          headers: { 'Idempotency-Key': `e2e-pay-disabled-${ctx.runId}` },
        });
        assertStatus(paymentWhileDisabled, 503, 'payment while feature disabled');

        await a.call('PUT', '/api/v1/admin/config/payments_enabled', {
          body: { value: true },
          expected: 204,
        });

        const publicConfig = await ctx.createClient('anon').call('GET', '/api/v1/platform/config', {
          expected: 200,
        });
        assert.equal(publicConfig.data.config.payments_enabled, true);

        const paymentBeforeAccept = await c.request('POST', '/api/v1/payments/intent', {
          body: { bookingId: booking.id },
          headers: { 'Idempotency-Key': `e2e-pay-too-early-${ctx.runId}` },
        });
        assertStatus(paymentBeforeAccept, 409, 'payment before acceptance');

        const accepted = await p.call('PATCH', `/api/v1/bookings/${booking.id}/accept`, {
          expected: 200,
        });
        assert.equal(accepted.data.booking.status, 'accepted');
        const acceptAgain = await p.request('PATCH', `/api/v1/bookings/${booking.id}/accept`);
        assertStatus(acceptAgain, 409, 'double accept');

        const customerList = await c.call('GET', '/api/v1/bookings?role=customer&status=active', {
          expected: 200,
        });
        assert.ok(customerList.data.some((b) => b.id === booking.id));
        assert.ok(customerList.meta.pagination);

        const providerList = await p.call('GET', '/api/v1/bookings?role=provider', {
          expected: 200,
        });
        assert.ok(providerList.data.some((b) => b.id === booking.id));

        const pendingAccountPayment = await c.request('POST', '/api/v1/payments/intent', {
          body: { bookingId: booking.id },
          headers: { 'Idempotency-Key': `e2e-pay-pending-account-${ctx.runId}` },
        });
        assertStatus(pendingAccountPayment, 409, 'payment while provider account pending');

        // Direct DB activation after asserting the blocked states.
        const activated = await ctx.localRest(
          `provider_payment_accounts?provider_id=eq.${ctx.ids.providerId}`,
          {
            method: 'PATCH',
            body: { account_status: 'ready', payment_provider: 'mock', external_account_id: null },
          },
        );
        assert.equal(activated[0].account_status, 'ready');
        assert.equal(activated[0].payment_provider, 'mock');

        const intent1 = await c.call('POST', '/api/v1/payments/intent', {
          body: { bookingId: booking.id, paymentMethod: 'orange_money' },
          headers: { 'Idempotency-Key': `e2e-pay1-${ctx.runId}` },
          expected: 201,
        });
        assert.equal(intent1.data.status, 'pending');
        assert.equal(intent1.data.amountXof, 22000);
        assert.equal(intent1.data.provider, 'mock');
        assert.match(intent1.data.checkoutUrl, /\/api\/v1\/payments\/mock\/checkout\/mock_/);
        const paymentId1 = intent1.data.paymentId;
        const ref1 = intent1.data.checkoutUrl.split('/').pop();
        ctx.ids.failedPaymentId = paymentId1;

        const intentReplay = await c.call('POST', '/api/v1/payments/intent', {
          body: { bookingId: booking.id, paymentMethod: 'orange_money' },
          headers: { 'Idempotency-Key': `e2e-pay1-${ctx.runId}` },
          expected: 201,
        });
        assert.equal(intentReplay.data.paymentId, paymentId1);

        const checkout = await fetch(intent1.data.checkoutUrl, {
          headers: { 'User-Agent': 'natch-e2e-checkout' },
        });
        assert.equal(checkout.status, 200);
        const checkoutHtml = await checkout.text();
        assert.ok(checkoutHtml.includes('Paiement simulé'));
        assert.ok(checkoutHtml.includes('Simulation'));

        const anon = ctx.createClient('anon');
        const simulatedFail = await anon.call(
          'POST',
          `/api/v1/payments/mock/${ref1}/fail`,
          { expected: 200 },
        );
        assert.ok(simulatedFail.message);

        const failedDetail = await c.call('GET', `/api/v1/payments/${paymentId1}`, {
          expected: 200,
        });
        assert.equal(failedDetail.data.payment.status, 'failed');
        assert.equal(failedDetail.data.payment.failureReason, 'failed');

        const afterFailure = await c.call('GET', `/api/v1/bookings/${booking.id}`, {
          expected: 200,
        });
        assert.equal(afterFailure.data.booking.status, 'accepted');

        const intent2 = await c.call('POST', '/api/v1/payments/intent', {
          body: { bookingId: booking.id, paymentMethod: 'wave' },
          headers: { 'Idempotency-Key': `e2e-pay2-${ctx.runId}` },
          expected: 201,
        });
        assert.notEqual(intent2.data.paymentId, paymentId1);
        const paymentId2 = intent2.data.paymentId;
        const ref2 = intent2.data.checkoutUrl.split('/').pop();
        ctx.ids.mainPaymentId = paymentId2;

        const simulatedPay = await anon.call(
          'POST',
          `/api/v1/payments/mock/${ref2}/pay`,
          { expected: 200 },
        );
        assert.ok(simulatedPay.message);

        const paidDetail = await c.call('GET', `/api/v1/payments/${paymentId2}`, {
          expected: 200,
        });
        assert.equal(paidDetail.data.payment.status, 'succeeded');
        assert.equal(paidDetail.data.payment.amountXof, 22000);
        assert.equal(paidDetail.data.payment.commissionAmountXof, 2200);
        assert.equal(paidDetail.data.payment.providerAmountXof, 19800);
        assert.ok(paidDetail.data.payment.paidAt);

        const confirmedBooking = await c.call('GET', `/api/v1/bookings/${booking.id}`, {
          expected: 200,
        });
        assert.equal(confirmedBooking.data.booking.status, 'confirmed');
        assert.equal(confirmedBooking.data.booking.payment.id, paymentId2);
        assert.equal(confirmedBooking.data.booking.payment.status, 'succeeded');

        const duplicatePay = await anon.request('POST', `/api/v1/payments/mock/${ref2}/pay`);
        assertStatus(duplicatePay, 409, 'duplicate simulated payment');

        const sync = await c.call('POST', `/api/v1/payments/${paymentId2}/sync`, {
          expected: 200,
        });
        assert.equal(sync.data.status, 'succeeded');
        assert.equal(sync.data.applied, false);

        const outsiderPayment = await c2.request('GET', `/api/v1/payments/${paymentId2}`);
        assertStatus(outsiderPayment, 403, 'payment detail outsider');

        const ledger = await ctx.localRest(
          `financial_ledger?payment_id=eq.${paymentId2}&order=created_at.asc`,
        );
        assert.equal(ledger.length, 3);
        const ledgerSum = ledger.reduce((sum, entry) => sum + entry.amount_xof, 0);
        assert.equal(ledgerSum, 0);
        assert.deepEqual(
          ledger.map((e) => e.entry_type).sort(),
          ['commission_allocated', 'payment_captured', 'provider_payable'],
        );

        const earnings = await p.call('GET', '/api/v1/payouts/earnings', { expected: 200 });
        assert.equal(earnings.data.balance.total_earnings_xof, 19800);
        assert.equal(earnings.data.balance.available_xof, 19800);
        assert.equal(earnings.data.totals.netXof, 19800);

        const started = await p.call('PATCH', `/api/v1/bookings/${booking.id}/start`, {
          expected: 200,
        });
        assert.equal(started.data.booking.status, 'in_progress');
        const completed = await p.call('PATCH', `/api/v1/bookings/${booking.id}/complete`, {
          expected: 200,
        });
        assert.equal(completed.data.booking.status, 'completed');
        const completeAgain = await p.request('PATCH', `/api/v1/bookings/${booking.id}/complete`);
        assertStatus(completeAgain, 409, 'double complete');
      },
    },
    {
      name: 'reviews: create, respond, aggregate, report and admin hide',
      async fn(ctx) {
        const c = ctx.api('customer');
        const c2 = ctx.api('customer2');
        const p = ctx.api('provider');
        const a = ctx.api('admin');
        const anon = ctx.createClient('anon');

        const created = await c.call('POST', '/api/v1/reviews', {
          body: {
            bookingId: ctx.ids.mainBookingId,
            rating: 5,
            titleFr: 'Excellent service',
            commentFr: 'Travail soigné et ponctuel, je recommande vivement.',
          },
          expected: 201,
        });
        const reviewId = created.data.review.id;
        ctx.ids.reviewId = reviewId;
        assert.equal(created.data.review.rating, 5);

        const duplicate = await c.request('POST', '/api/v1/reviews', {
          body: { bookingId: ctx.ids.mainBookingId, rating: 4 },
        });
        assertStatus(duplicate, 409, 'duplicate review');

        const outsiderReview = await c2.request('POST', '/api/v1/reviews', {
          body: { bookingId: ctx.ids.mainBookingId, rating: 1 },
        });
        assertStatus(outsiderReview, 403, 'review by non-customer');

        const response = await p.call('PATCH', `/api/v1/reviews/${reviewId}/respond`, {
          body: { response: 'Merci beaucoup pour votre confiance !' },
          expected: 204,
        });
        assert.equal(response, null);

        const publicList = await anon.call(
          'GET',
          `/api/v1/reviews?providerId=${ctx.ids.providerId}`,
          { expected: 200 },
        );
        const publicReview = publicList.data.find((r) => r.id === reviewId);
        assert.ok(publicReview);
        assert.equal(publicReview.rating, 5);
        assert.equal(publicReview.providerResponse, 'Merci beaucoup pour votre confiance !');
        assert.equal(publicReview.service.id, ctx.ids.serviceId);

        const providerPublic = await anon.call(
          'GET',
          `/api/v1/providers/${ctx.ids.providerId}/public`,
          { expected: 200 },
        );
        assert.equal(providerPublic.data.provider.averageRating, 5);
        assert.equal(providerPublic.data.provider.totalReviews, 1);

        const report = await c2.call('POST', `/api/v1/reviews/${reviewId}/report`, {
          body: { reason: 'spam', details: 'Contenu promotionnel suspect' },
          expected: 201,
        });
        assert.equal(report.data.ok, true);

        const duplicateReport = await c2.request('POST', `/api/v1/reviews/${reviewId}/report`, {
          body: { reason: 'spam' },
        });
        assertStatus(duplicateReport, 409, 'duplicate review report');

        const reports = await a.call('GET', '/api/v1/admin/review-reports', { expected: 200 });
        const pendingReport = reports.data.reports.find(
          (r) => r.review?.id === reviewId || r.review_id === reviewId,
        );
        assert.ok(pendingReport, 'pending review report should be listed');
        ctx.ids.reviewReportId = pendingReport.id;

        await a.call('POST', `/api/v1/admin/review-reports/${pendingReport.id}/resolve`, {
          body: { action: 'actioned', hideReview: true },
          expected: 204,
        });

        const afterHide = await anon.call(
          'GET',
          `/api/v1/reviews?providerId=${ctx.ids.providerId}`,
          { expected: 200 },
        );
        assert.ok(!afterHide.data.some((r) => r.id === reviewId));

        const providerAfterHide = await anon.call(
          'GET',
          `/api/v1/providers/${ctx.ids.providerId}/public`,
          { expected: 200 },
        );
        assert.equal(providerAfterHide.data.provider.totalReviews, 0);
        assert.equal(providerAfterHide.data.provider.averageRating, 0);

        const resolveAgain = await a.request(
          'POST',
          `/api/v1/admin/review-reports/${pendingReport.id}/resolve`,
          { body: { action: 'dismissed' } },
        );
        assertStatus(resolveAgain, 409, 'resolve review report twice');
      },
    },
    {
      name: 'messaging and notifications: participant isolation, read state, push token',
      async fn(ctx) {
        const c = ctx.api('customer');
        const c2 = ctx.api('customer2');
        const p = ctx.api('provider');

        const started = await c.call('POST', '/api/v1/messaging/conversations', {
          body: { otherUserId: ctx.ids.providerUserId, bookingId: ctx.ids.mainBookingId },
          expected: 201,
        });
        const conversationId = started.data.conversation.id;
        ctx.ids.conversationId = conversationId;

        const again = await c.call('POST', '/api/v1/messaging/conversations', {
          body: { otherUserId: ctx.ids.providerUserId, bookingId: ctx.ids.mainBookingId },
          expected: 200,
        });
        assert.equal(again.data.conversation.id, conversationId);

        const providerConversations = await p.call('GET', '/api/v1/messaging/conversations', {
          expected: 200,
        });
        assert.ok(providerConversations.data.conversations.some((x) => x.id === conversationId));

        const participant = await c.call(
          'GET',
          `/api/v1/messaging/conversations/${conversationId}/participant`,
          { expected: 200 },
        );
        assert.ok(participant.data.participant);

        const sent = await c.call(
          'POST',
          `/api/v1/messaging/conversations/${conversationId}/messages`,
          { body: { content: 'Bonjour, la prestation était parfaite. Merci !', messageType: 'text' }, expected: 201 },
        );
        const messageId = sent.data.message.id;
        assert.ok(messageId);

        const providerMessages = await p.call(
          'GET',
          `/api/v1/messaging/conversations/${conversationId}/messages`,
          { expected: 200 },
        );
        assert.ok(providerMessages.data.some((m) => m.id === messageId));

        const reply = await p.call(
          'POST',
          `/api/v1/messaging/conversations/${conversationId}/messages`,
          { body: { content: 'Merci à vous pour votre confiance !', messageType: 'text' }, expected: 201 },
        );
        assert.ok(reply.data.message.id);

        await c.call('POST', `/api/v1/messaging/conversations/${conversationId}/read`, {
          expected: 204,
        });

        const outsider = await c2.request(
          'GET',
          `/api/v1/messaging/conversations/${conversationId}/messages`,
        );
        assertStatus(outsider, [403, 404], 'messaging outsider');

        const providerNotifications = await p.call('GET', '/api/v1/notifications', {
          expected: 200,
        });
        assert.ok(providerNotifications.data.length > 0);
        assert.ok(providerNotifications.meta.pagination);
        const unread = await p.call('GET', '/api/v1/notifications/unread-count', {
          expected: 200,
        });
        assert.ok(unread.data.count > 0);
        const firstUnread = providerNotifications.data.find((n) => !n.read_at) ?? providerNotifications.data[0];
        assert.ok(firstUnread?.id);
        await p.call('POST', `/api/v1/notifications/${firstUnread.id}/read`, { expected: 204 });
        const readAll = await p.call('POST', '/api/v1/notifications/read-all', { expected: 200 });
        assert.ok(readAll.data.updated >= 1);
        const unreadAfter = await p.call('GET', '/api/v1/notifications/unread-count', {
          expected: 200,
        });
        assert.equal(unreadAfter.data.count, 0);

        const unreadOnly = await p.call('GET', '/api/v1/notifications?unread=true', {
          expected: 200,
        });
        assert.equal(unreadOnly.data.length, 0);

        await p.call('POST', '/api/v1/notifications/push-token', {
          body: { token: `e2e-apns-token-${ctx.runId}`, platform: 'ios' },
          expected: 204,
        });

        const customerNotifications = await c.call('GET', '/api/v1/notifications', {
          expected: 200,
        });
        assert.ok(customerNotifications.data.length > 0);
      },
    },
  ];
}
