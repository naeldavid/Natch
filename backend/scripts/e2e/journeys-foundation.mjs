import assert from 'node:assert/strict';
import { assertStatus } from './harness.mjs';

export function foundationSteps() {
  return [
    {
      name: 'auth: login, me, refresh, profile, address, public config',
      async fn(ctx) {
        const { admin, provider, customer, customer2 } = {
          admin: await ctx.login('admin'),
          provider: await ctx.login('provider'),
          customer: await ctx.login('customer'),
          customer2: await ctx.login('customer2'),
        };
        assert.equal(admin.user.role, 'admin');
        assert.equal(customer.user.role, 'customer');
        assert.equal(provider.user.role, 'customer');
        assert.equal(provider.user.isProvider, false);
        assert.equal(customer2.user.role, 'customer');

        const c = ctx.api('customer');
        const me = await c.call('GET', '/api/v1/auth/me', { expected: 200 });
        assert.equal(me.data.user.email, ctx.emails.customer);
        assert.equal(me.data.user.id, ctx.ids.customerUserId);

        const badLogin = await c.request('POST', '/api/v1/auth/login', {
          body: { email: ctx.emails.customer, password: 'WrongPassword123!' },
        });
        assertStatus(badLogin, 401, 'login wrong password');

        const refreshed = await c.call('POST', '/api/v1/auth/refresh', {
          body: { refreshToken: ctx.ids.customerSession.refreshToken },
          expected: 200,
        });
        assert.ok(refreshed.data.session.accessToken);
        c.token = refreshed.data.session.accessToken;
        ctx.ids.customerSession = refreshed.data.session;

        const badRefresh = await c.request('POST', '/api/v1/auth/refresh', {
          body: { refreshToken: 'invalid-refresh-token' },
        });
        assertStatus(badRefresh, 401, 'refresh invalid token');

        const invalidMe = await c.request('GET', '/api/v1/auth/me', {
          token: 'not-a-valid-jwt',
        });
        assertStatus(invalidMe, 401, 'me invalid token');

        const profile = await c.call('GET', '/api/v1/users/me', { expected: 200 });
        assert.equal(profile.data.user.email, ctx.emails.customer);

        const updated = await c.call('PATCH', '/api/v1/users/me', {
          body: {
            firstName: 'Awa E2E',
            lastName: 'Diop',
            phone: '+221771234567',
            notificationPreferences: { email: true },
          },
          expected: 200,
        });
        assert.equal(updated.data.user.firstName, 'Awa E2E');
        assert.equal(updated.data.user.phone, '+221771234567');

        const address = await c.call('POST', '/api/v1/users/me/addresses', {
          body: {
            label: 'Maison',
            recipientName: 'Awa Diop',
            phone: '+221771234567',
            addressLine1: '12 rue de la Corniche',
            city: 'Dakar',
            isDefault: true,
          },
          expected: 201,
        });
        const addressId = address.data.address.id;
        assert.ok(addressId);
        ctx.state.addressId = addressId;

        const addresses = await c.call('GET', '/api/v1/users/me/addresses', { expected: 200 });
        assert.ok(addresses.data.addresses.some((a) => a.id === addressId));

        const favorites = await c.call('GET', '/api/v1/users/me/favorites', { expected: 200 });
        assert.ok(Array.isArray(favorites.data.favorites));

        const platform = await ctx.createClient('anon').call('GET', '/api/v1/platform/config', {
          expected: 200,
        });
        assert.equal(platform.data.config.payments_enabled, false);
        assert.equal(platform.data.config.payment_provider, 'paydunya');
        assert.equal(platform.data.config.platform_currency, 'XOF');

        // Compute a future booking date (> 24h cancellation window, < 90 days).
        const now = new Date();
        const base = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 10, 0, 0, 0),
        );
        const dateStr = base.toISOString().slice(0, 10);
        const jsDay = base.getUTCDay(); // 0 = Sunday
        const dayOfWeek = (jsDay + 6) % 7; // 0 = Monday, matching DB convention
        ctx.state.schedule = {
          date: dateStr,
          dayOfWeek,
          main: `${dateStr}T10:00:00+00:00`,
          dispute: `${dateStr}T12:00:00+00:00`,
          refund: `${dateStr}T14:00:00+00:00`,
        };
      },
    },
    {
      name: 'provider onboarding: verification, payment account pending, weekly availability',
      async fn(ctx) {
        const p = ctx.api('provider');
        const before = await p.request('GET', '/api/v1/providers/me');
        assertStatus(before, 404, 'provider profile before creation');

        const created = await p.call('POST', '/api/v1/providers', {
          body: {
            businessName: 'Chez Fatou Ménage',
            description: 'Prestations de ménage professionnelles à Dakar.',
            phone: '+221771112233',
            city: 'Dakar',
            address: 'Sacré-Cœur 3',
            yearsExperience: 6,
            coverageAreas: ['Dakar', 'Rufisque'],
          },
          expected: 201,
        });
        const profile = created.data.profile;
        assert.ok(profile.id);
        assert.equal(profile.verification_status, 'unverified');
        ctx.ids.providerId = profile.id;

        const patched = await p.call('PATCH', '/api/v1/providers/me', {
          body: {
            description: 'Ménage, repassage et entretien à domicile.',
            slotDurationMinutes: 60,
            maxConcurrentBookings: 1,
            isAvailable: true,
          },
          expected: 200,
        });
        assert.equal(patched.data.profile.slot_duration_minutes, 60);

        const earlyAccount = await p.request('POST', '/api/v1/providers/me/payment-account', {
          body: { payoutMethod: 'orange_money', payoutDestination: '+221771112233' },
        });
        assertStatus(earlyAccount, 409, 'payment account before verification');

        const submitNoDoc = await p.request('POST', '/api/v1/providers/me/verification/submit');
        assertStatus(submitNoDoc, 400, 'submit verification without document');

        const doc = await p.call('POST', '/api/v1/providers/me/verification/documents', {
          body: {
            documentType: 'national_id',
            filePath: `e2e/${ctx.runId}/cni.png`,
            fileName: 'cni.png',
            mimeType: 'image/png',
            fileSizeBytes: 24576,
          },
          expected: 201,
        });
        const document = doc.data.document;
        assert.equal(document.file_path, `e2e/${ctx.runId}/cni.png`);
        assert.equal(document.file_name, 'cni.png');
        ctx.ids.documentId = document.id;

        const submitted = await p.call('POST', '/api/v1/providers/me/verification/submit', {
          expected: 200,
        });
        assert.equal(submitted.data.profile.verification_status, 'pending_verification');

        const a = ctx.api('admin');
        const detail = await a.call('GET', `/api/v1/admin/providers/${profile.id}/verification`, {
          expected: 200,
        });
        assert.equal(detail.data.documents.length, 1);
        assert.equal(detail.data.documents[0].file_path, `e2e/${ctx.runId}/cni.png`);

        await a.call(
          'POST',
          `/api/v1/admin/providers/${profile.id}/verification/documents/${document.id}`,
          { body: { decision: 'approved', note: 'Document lisible' }, expected: 204 },
        );

        await a.call('POST', `/api/v1/admin/providers/${profile.id}/verification`, {
          body: { decision: 'approve', reason: 'Dossier complet' },
          expected: 204,
        });

        const verified = await p.call('GET', '/api/v1/providers/me', { expected: 200 });
        assert.equal(verified.data.profile.verification_status, 'verified');

        const history = await p.call('GET', '/api/v1/providers/me/verification/history', {
          expected: 200,
        });
        assert.ok(history.data.history.length >= 1);

        const account = await p.call('POST', '/api/v1/providers/me/payment-account', {
          body: { payoutMethod: 'orange_money', payoutDestination: '+221771112233' },
          expected: 201,
        });
        assert.equal(account.data.account.account_status, 'pending');
        assert.equal(account.data.account.payout_method, 'orange_money');
        assert.ok(account.data.account.payout_destination_masked.includes('*'));
        ctx.ids.paymentAccountId = account.data.account.id;

        const accountRead = await p.call('GET', '/api/v1/providers/me/payment-account', {
          expected: 200,
        });
        assert.equal(accountRead.data.account.account_status, 'pending');

        const earlyPayout = await p.request('POST', '/api/v1/payouts', {
          body: { amountXof: 5000 },
          headers: { 'Idempotency-Key': `e2e-early-payout-${ctx.runId}` },
        });
        assertStatus(earlyPayout, 409, 'payout before account ready');

        const availability = await p.call('POST', '/api/v1/providers/me/availability/weekly', {
          body: { dayOfWeek: ctx.state.schedule.dayOfWeek, startTime: '09:00', endTime: '17:00' },
          expected: 201,
        });
        assert.equal(availability.data.slot.day_of_week, ctx.state.schedule.dayOfWeek);
        ctx.ids.availabilityId = availability.data.slot.id;

        const weekly = await p.call('GET', '/api/v1/providers/me/availability/weekly', {
          expected: 200,
        });
        assert.ok(weekly.data.slots.some((s) => s.id === ctx.ids.availabilityId));

        const dashboard = await p.call('GET', '/api/v1/providers/me/dashboard', { expected: 200 });
        assert.ok(dashboard.data);
      },
    },
    {
      name: 'admin setup: commission, config allowlist, category',
      async fn(ctx) {
        const a = ctx.api('admin');
        const overview = await a.call('GET', '/api/v1/admin/overview', { expected: 200 });
        assert.ok(overview.data.users);
        assert.ok(overview.data.financial);

        const commission = await a.call('PUT', '/api/v1/admin/config/commission', {
          body: { commissionBps: 1000 },
          expected: 200,
        });
        assert.equal(commission.data.previousBps, null);
        assert.equal(commission.data.newBps, 1000);

        const duplicateCommission = await a.request('PUT', '/api/v1/admin/config/commission', {
          body: { commissionBps: 1000 },
        });
        assertStatus(duplicateCommission, 409, 'duplicate commission');

        const forbiddenKey = await a.request('PUT', '/api/v1/admin/config/global_commission_bps', {
          body: { value: 1200 },
        });
        assertStatus(forbiddenKey, 400, 'global_commission_bps via generic config');

        await a.call('PUT', '/api/v1/admin/config/payment_provider', {
          body: { value: 'mock' },
          expected: 204,
        });

        const categoriesBefore = await ctx
          .createClient('anon')
          .call('GET', '/api/v1/services/categories', { expected: 200 });
        assert.ok(categoriesBefore.data.categories.length >= 9);

        const category = await a.call('POST', '/api/v1/admin/categories', {
          body: {
            nameFr: `Jardinage E2E ${ctx.runId}`,
            slug: `e2e-${ctx.runId}`,
            descriptionFr: 'Catégorie créée pour le test de bout en bout.',
            icon: 'leaf',
          },
          expected: 201,
        });
        assert.ok(category.data.category.id);
        ctx.ids.categoryId = category.data.category.id;

        const categories = await ctx
          .createClient('anon')
          .call('GET', '/api/v1/services/categories', { expected: 200 });
        assert.ok(categories.data.categories.some((c) => c.id === ctx.ids.categoryId));

        const adminConfig = await a.call('GET', '/api/v1/admin/config', { expected: 200 });
        assert.ok(Array.isArray(adminConfig.data.config));
      },
    },
    {
      name: 'services: creation, draft privacy, moderation, public catalog',
      async fn(ctx) {
        const p = ctx.api('provider');
        const svc = await p.call('POST', '/api/v1/services', {
          body: {
            categoryId: ctx.ids.categoryId,
            titleFr: 'Ménage complet E2E',
            descriptionFr: 'Prestation de ménage complète à domicile avec produits inclus.',
            pricingModel: 'fixed',
            basePriceXof: 15000,
            estimatedDurationMinutes: 60,
            packages: [
              { nameFr: 'Pack vitres', descriptionFr: 'Nettoyage des vitres', priceXof: 5000, durationMinutes: 30 },
            ],
            addOns: [{ nameFr: 'Produit écologique', descriptionFr: 'Produits sans solvant', priceXof: 2000 }],
            locations: [
              { locationType: 'customer_visits', city: 'Dakar', isPrimary: true, travelFeeXof: 0 },
            ],
          },
          expected: 201,
        });
        const service = svc.data.service;
        ctx.ids.serviceId = service.id;
        ctx.ids.packageId = service.packages[0].id;
        ctx.ids.addOnId = service.addOns[0].id;
        assert.equal(service.moderationStatus, 'draft');
        assert.equal(service.basePriceXof, 15000);
        assert.equal(service.packages.length, 1);
        assert.equal(service.addOns.length, 1);

        const anon = ctx.createClient('anon');
        const owner = await p.call('GET', `/api/v1/services/${service.id}`, { expected: 200 });
        assert.equal(owner.data.service.moderationStatus, 'draft');

        const anonDraft = await anon.request('GET', `/api/v1/services/${service.id}`);
        assertStatus(anonDraft, 404, 'anonymous draft access');

        const invalidTokenDraft = await anon.request('GET', `/api/v1/services/${service.id}`, {
          token: 'broken.token.value',
        });
        assertStatus(invalidTokenDraft, 404, 'invalid token draft access');

        const otherCustomerDraft = await ctx.api('customer').request('GET', `/api/v1/services/${service.id}`);
        assertStatus(otherCustomerDraft, 404, 'non-owner draft access');

        const draftSearch = await anon.call('GET', '/api/v1/services?query=Ménage', { expected: 200 });
        assert.ok(!draftSearch.data.some((s) => s.id === service.id));

        const updated = await p.call('PATCH', `/api/v1/services/${service.id}`, {
          body: { descriptionFr: 'Prestation de ménage complète à domicile, produits inclus et assurance.' },
          expected: 200,
        });
        assert.ok(updated.data.service.descriptionFr.includes('assurance'));

        await p.call('POST', `/api/v1/services/${service.id}/submit-review`, { expected: 204 });

        const admin = ctx.api('admin');
        const moderationQueue = await admin.call('GET', '/api/v1/admin/services?status=pending_review', {
          expected: 200,
        });
        assert.ok(moderationQueue.data.some((s) => s.id === service.id));

        await admin.call('POST', `/api/v1/admin/services/${service.id}/moderate`, {
          body: { decision: 'approved', note: 'Conforme' },
          expected: 204,
        });

        const publicDetail = await anon.call('GET', `/api/v1/services/${service.id}`, {
          expected: 200,
        });
        assert.equal(publicDetail.data.service.moderationStatus, 'approved');
        assert.equal(publicDetail.data.service.provider.businessName, 'Chez Fatou Ménage');

        const providerPublic = await anon.call(
          'GET',
          `/api/v1/providers/${ctx.ids.providerId}/public`,
          { expected: 200 },
        );
        assert.equal(providerPublic.data.provider.verificationStatus, 'verified');
        assert.ok(providerPublic.data.provider.approvedServicesCount >= 1);

        const availability = await anon.call(
          'GET',
          `/api/v1/services/${service.id}/availability?from=${ctx.state.schedule.date}&to=${ctx.state.schedule.date}`,
          { expected: 200 },
        );
        const expectedStart = Date.parse(ctx.state.schedule.main);
        assert.ok(
          availability.data.slots.some((s) => Date.parse(s.slot_start) === expectedStart),
          'expected 10:00 slot to be offered',
        );

        const search = await anon.call(
          'GET',
          `/api/v1/services?categoryId=${ctx.ids.categoryId}&limit=50`,
          { expected: 200 },
        );
        assert.ok(search.data.some((s) => s.id === service.id));
        assert.ok(search.meta.pagination);

        const featured = await anon.call('GET', '/api/v1/services/featured', { expected: 200 });
        assert.ok(Array.isArray(featured.data.services));
        const popular = await anon.call('GET', '/api/v1/services/popular', { expected: 200 });
        assert.ok(Array.isArray(popular.data.services));

        // Second approved service for cross-service option validation.
        const svc2 = await p.call('POST', '/api/v1/services', {
          body: {
            categoryId: ctx.ids.categoryId,
            titleFr: 'Jardinage E2E',
            descriptionFr: 'Entretien complet de jardin et taille des haies à domicile.',
            basePriceXof: 12000,
            estimatedDurationMinutes: 60,
          },
          expected: 201,
        });
        ctx.ids.service2Id = svc2.data.service.id;
        await p.call('POST', `/api/v1/services/${ctx.ids.service2Id}/submit-review`, { expected: 204 });
        await admin.call('POST', `/api/v1/admin/services/${ctx.ids.service2Id}/moderate`, {
          body: { decision: 'approved' },
          expected: 204,
        });

        const mine = await p.call('GET', '/api/v1/services/mine', { expected: 200 });
        assert.ok(mine.data.services.some((s) => s.id === service.id));
        assert.ok(mine.data.services.some((s) => s.id === ctx.ids.service2Id));
      },
    },
  ];
}
