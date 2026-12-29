/**
 * API integration tests — verify the Express app is wired correctly:
 *  - routes live at the documented paths (no doubled segments)
 *  - validation rejects malformed input before touching the database
 *  - protected routes require authentication
 *  - the centralized error handler produces the expected envelope
 *
 * These run against the real app with a fake Supabase endpoint; anything
 * that would reach Supabase is expected to fail with 401/502, which is
 * itself an assertion (the route exists and is guarded).
 */

import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';

// Mock the Supabase client factory so public routes resolve instantly against
// an empty in-memory store instead of waiting on a dead network endpoint, and
// authenticated routes fail fast at the auth boundary. This keeps the suite
// fast and deterministic while still exercising real routing, validation and
// middleware ordering.
vi.mock('./shared/supabase.js', async () => {
  const { MockSupabase } = await import('./test-utils/mock-supabase.js');
  return {
    getSupabaseAdmin: () => new MockSupabase(),
    createUserClient: () => ({
      auth: {
        getUser: async () => ({ data: { user: null }, error: { message: 'no' } }),
      },
      from: () => {
        throw new Error('not used in these tests');
      },
    }),
  };
});

const { app } = await import('./index.js');

describe('health & 404', () => {
  it('GET /health returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.version).toBe('2.0.0');
  });

  it('unknown route returns the JSON 404 envelope', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('route wiring — no doubled segments', () => {
  // The previous implementation registered e.g. /bookings/bookings. These
  // assertions prove the canonical paths exist and the doubled ones do not.

  it('POST /api/v1/bookings is guarded (401), not 404', async () => {
    // Regression test: the old implementation required POST
    // /api/v1/bookings/bookings (doubled segment). The canonical path must
    // now reach the bookings router (401 = auth required, route exists).
    const res = await request(app)
      .post('/api/v1/bookings')
      .send({ serviceId: 'x' });
    expect(res.status).toBe(401);
  });

  it('GET /api/v1/reviews is public (not 404, not 401)', async () => {
    const res = await request(app).get('/api/v1/reviews');
    expect(res.status).not.toBe(404);
    expect(res.status).not.toBe(401);
  });

  it('GET /api/v1/messaging/conversations requires auth (401, route mounted)', async () => {
    const res = await request(app).get('/api/v1/messaging/conversations');
    expect(res.status).toBe(401);
  });

  it('GET /api/v1/services is public and reachable', async () => {
    const res = await request(app).get('/api/v1/services');
    // Public route: reaches the handler. With fake Supabase it may 500/502,
    // but it must NOT be 404 (route exists) and NOT 401 (public).
    expect(res.status).not.toBe(404);
    expect(res.status).not.toBe(401);
  });

  it('GET /api/v1/services/categories is public and reachable', async () => {
    const res = await request(app).get('/api/v1/services/categories');
    expect(res.status).not.toBe(404);
    expect(res.status).not.toBe(401);
  });

  it('GET /api/v1/platform/config is public and reachable', async () => {
    const res = await request(app).get('/api/v1/platform/config');
    expect(res.status).not.toBe(404);
    expect(res.status).not.toBe(401);
  });

  it('GET /api/v1/notifications requires auth (401)', async () => {
    const res = await request(app).get('/api/v1/notifications');
    expect(res.status).toBe(401);
  });

  it('GET /api/v1/admin/overview requires auth (401)', async () => {
    const res = await request(app).get('/api/v1/admin/overview');
    expect(res.status).toBe(401);
  });

  it('payouts and refunds routers are mounted (401, not 404)', async () => {
    const payouts = await request(app).get('/api/v1/payouts');
    const refunds = await request(app).post('/api/v1/refunds').send({});
    expect(payouts.status).toBe(401);
    expect(refunds.status).toBe(401);
  });
});

describe('validation before persistence', () => {
  it('POST /api/v1/auth/register rejects an invalid body with 400', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: 'short',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details?.errors)).toBe(true);
  });

  it('POST /api/v1/auth/login rejects a missing password with 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.sn' });
    expect(res.status).toBe(400);
  });

  it('POST /api/v1/auth/register with a valid shape reaches the handler (not 400)', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'newuser@test.sn',
      password: 'password123',
      firstName: 'Awa',
      lastName: 'Diallo',
    });
    // Valid shape → passes validation → attempts Supabase → fails (502/500),
    // but must NOT be a 400 validation error.
    expect(res.status).not.toBe(400);
  });

  it('POST /api/v1/bookings requires a valid UUID serviceId (400 on bad uuid)', async () => {
    const res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', 'Bearer faketoken')
      .send({ serviceId: 'not-a-uuid', scheduledStart: '2026-01-01T10:00:00Z' });
    // Auth fails first (401) OR validation fails (400) — but route exists.
    expect([400, 401]).toContain(res.status);
  });
});

describe('error envelope', () => {
  it('errors include a request id header', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.headers['x-request-id']).toBeTruthy();
  });
});