import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '../config/index.js';
import { createLogger } from '../shared/logger.js';
import { runWithRequestContext } from '../shared/requestContext.js';
import { sanitizeSentryEvent, initErrorReporting, captureException } from '../shared/errorReporting.js';
import {
  configureAlertingForTests,
  resetAlertingForTests,
  sendAlert,
} from '../shared/alerting.js';
import { errorHandler } from './errorHandler.js';
import {
  createRequestTimeoutMiddleware,
  isMetricsRequestAuthorized,
  requestContextMiddleware,
} from './observability.js';
import { checkReadiness } from '../modules/health/service.js';
import healthRoutes from '../modules/health/routes.js';

afterEach(() => {
  resetAlertingForTests();
  vi.useRealTimers();
});

describe('request context, access logs and metrics', () => {
  it('generates a correlation ID, echoes it, and accepts safe caller IDs', async () => {
    const app = express();
    app.use(requestContextMiddleware);
    app.get('/corr', (req, res) => {
      res.json({ requestId: req.headers['x-request-id'] });
    });

    const generated = await request(app).get('/corr');
    expect(generated.status).toBe(200);
    expect(generated.headers['x-request-id']).toBeTruthy();
    expect(generated.body.requestId).toBe(generated.headers['x-request-id']);

    const provided = await request(app)
      .get('/corr')
      .set('X-Request-ID', 'client-request-12345');
    expect(provided.headers['x-request-id']).toBe('client-request-12345');
  });

  it('rejects unsafe request IDs and replaces them', async () => {
    const app = express();
    app.use(requestContextMiddleware);
    app.get('/corr', (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/corr').set('X-Request-ID', 'bad id with spaces');
    expect(res.headers['x-request-id']).not.toBe('bad id with spaces');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns the standard 504 envelope when a handler exceeds the deadline', async () => {
    const app = express();
    app.use(requestContextMiddleware);
    app.use(createRequestTimeoutMiddleware(20));
    app.get('/slow', (_req, res) => {
      setTimeout(() => {
        if (!res.headersSent) res.json({ ok: true });
      }, 100);
    });
    app.use(errorHandler);

    const res = await request(app).get('/slow');
    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe('REQUEST_TIMEOUT');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('does not log secrets or PII and injects request context', () => {
    const lines: string[] = [];
    const log = createLogger({
      level: 'info',
      destination: {
        write(line: string) {
          lines.push(line);
        },
      },
    });

    runWithRequestContext({ requestId: 'req-12345678', userId: 'user-1' }, () => {
      log.info(
        {
          password: 'super-secret-password',
          email: 'private@example.com',
          token: 'bearer-secret-token',
          documentContent: 'base64-document',
          req: { headers: { authorization: 'Bearer secret', cookie: 'session=abc' } },
          nested: { phone: '+221771234567', ok: true },
        },
        'test event',
      );
    });

    const combined = lines.join('\n');
    expect(combined).toContain('req-12345678');
    expect(combined).toContain('user-1');
    expect(combined).toContain('[REDACTED]');
    expect(combined).not.toContain('super-secret-password');
    expect(combined).not.toContain('private@example.com');
    expect(combined).not.toContain('bearer-secret-token');
    expect(combined).not.toContain('base64-document');
    expect(combined).not.toContain('session=abc');
    expect(combined).not.toContain('+221771234567');
  });
});

describe('error handler', () => {
  it('returns a generic 500 without leaking internal error details', async () => {
    const app = express();
    app.use(requestContextMiddleware);
    app.get('/boom', () => {
      throw new Error('database password leaked in internal message');
    });
    app.use(errorHandler);

    const res = await request(app).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('maps body-parser payload-too-large errors to 413', async () => {
    const app = express();
    app.use(requestContextMiddleware);
    app.use(express.json({ limit: '10b' }));
    app.post('/json', (_req, res) => res.json({ ok: true }));
    app.use(errorHandler);

    const res = await request(app).post('/json').send({ value: 'much longer than ten bytes' });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('metrics authorization', () => {
  it('allows unauthenticated metrics in non-production when no token is set', () => {
    const avg = config.observability as { metricsToken?: string };
    const prevToken = avg.metricsToken;
    avg.metricsToken = undefined;
    try {
      expect(isMetricsRequestAuthorized({ headers: {} } as never)).toBe(true);
    } finally {
      avg.metricsToken = prevToken;
    }
  });

  it('requires the configured bearer token and fails closed in production when unset', async () => {
    const avg = config.observability as { metricsToken?: string };
    const prevToken = avg.metricsToken;
    avg.metricsToken = 'metrics-token-0123456789';
    try {
      expect(isMetricsRequestAuthorized({ headers: {} } as never)).toBe(false);
      expect(
        isMetricsRequestAuthorized({
          headers: { authorization: 'Bearer wrong-token' },
        } as never),
      ).toBe(false);
      expect(
        isMetricsRequestAuthorized({
          headers: { authorization: 'Bearer metrics-token-0123456789' },
        } as never),
      ).toBe(true);

      const app = express();
      app.use(healthRoutes);
      const unauthorized = await request(app).get('/metrics');
      expect(unauthorized.status).toBe(401);
      const authorized = await request(app)
        .get('/metrics')
        .set('Authorization', 'Bearer metrics-token-0123456789');
      expect(authorized.status).toBe(200);
      expect(authorized.text).toContain('natch_http_requests_total');
    } finally {
      avg.metricsToken = prevToken;
    }

    const prodConfig = config as unknown as { isProduction: boolean };
    const prevProd = prodConfig.isProduction;
    prodConfig.isProduction = true;
    avg.metricsToken = undefined;
    try {
      const res = await request(express().use(healthRoutes)).get('/metrics');
      expect(res.status).toBe(404);
    } finally {
      prodConfig.isProduction = prevProd;
      avg.metricsToken = prevToken;
    }
  });
});

describe('readiness checks', () => {
  const up = async () => undefined;

  it('is ready when all dependencies are healthy or disabled in non-production', async () => {
    const report = await checkReadiness({
      checkDatabase: up,
      checkAuth: up,
      checkRateLimit: async () => ({ driver: 'memory', status: 'disabled' }),
    });
    expect(report.ready).toBe(true);
    expect(report.checks.database.status).toBe('up');
    expect(report.checks.auth.status).toBe('up');
    expect(report.checks.rateLimit.status).toBe('disabled');
  });

  it('reports not ready when database, auth, or rate-limit checks fail', async () => {
    const dbDown = await checkReadiness({
      checkDatabase: async () => {
        throw new Error('connection details should not leak');
      },
      checkAuth: up,
      checkRateLimit: async () => ({ driver: 'redis', status: 'up' }),
    });
    expect(dbDown.ready).toBe(false);
    expect(dbDown.checks.database.status).toBe('down');
    expect(JSON.stringify(dbDown)).not.toContain('connection details');

    const authDown = await checkReadiness({
      checkDatabase: up,
      checkAuth: async () => {
        throw new Error('down');
      },
      checkRateLimit: async () => ({ driver: 'redis', status: 'up' }),
    });
    expect(authDown.ready).toBe(false);

    const redisDown = await checkReadiness({
      checkDatabase: up,
      checkAuth: up,
      checkRateLimit: async () => ({ driver: 'redis', status: 'down' }),
    });
    expect(redisDown.ready).toBe(false);
  });

  it('treats slow checks as down at the configured deadline', async () => {
    const server = config.server as { healthCheckTimeoutMs: number };
    const previous = server.healthCheckTimeoutMs;
    server.healthCheckTimeoutMs = 20;
    try {
      const report = await checkReadiness({
        checkDatabase: () => new Promise(() => undefined),
        checkAuth: up,
        checkRateLimit: async () => ({ driver: 'redis', status: 'up' }),
      });
      expect(report.ready).toBe(false);
      expect(report.checks.database.status).toBe('down');
    } finally {
      server.healthCheckTimeoutMs = previous;
    }
  });

  it('/health is always 200 and /ready returns 503 when not ready', async () => {
    const app = express();
    app.use(healthRoutes);
    // In the test environment Supabase/Redis are unreachable, so readiness
    // must fail closed without leaking diagnostics.
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const ready = await request(app).get('/ready');
    expect(ready.status).toBe(503);
    expect(ready.body.ready).toBe(false);
    expect(JSON.stringify(ready.body)).not.toMatch(/password|secret|stack|ECONNREFUSED/i);
  });
});

describe('error reporting scrubbing', () => {
  it('removes request bodies, credentials, cookies and PII from Sentry events', () => {
    const event = sanitizeSentryEvent({
      request: {
        data: { password: 'x' },
        cookies: 'session=abc',
        query_string: 'token=abc',
        headers: {
          authorization: 'Bearer abc',
          cookie: 'session=abc',
          'user-agent': 'vitest',
        },
      },
      user: { id: 'user-123', email: 'user@example.com', ip_address: '1.2.3.4' },
      extra: {
        email: 'user@example.com',
        nested: { token: 'abc', safe: 'value' },
        fileContent: 'bytes',
      },
      contexts: {
        trace: { trace_id: 'abc', phone: '+221771234567' },
      },
      breadcrumbs: [
        { message: 'request', data: { authorization: 'Bearer abc', route: '/x' } },
      ],
    } as never);

    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain('Bearer abc');
    expect(serialized).not.toContain('session=abc');
    expect(serialized).not.toContain('user@example.com');
    expect(serialized).not.toContain('1.2.3.4');
    expect(serialized).not.toContain('+221771234567');
    expect(serialized).not.toContain('bytes');
    expect(serialized).toContain('user-123');
    expect(serialized).toContain('trace_id');
    expect(serialized).toContain('/x');
  });

  it('is a safe no-op when Sentry is not configured', () => {
    expect(initErrorReporting()).toBe(false);
    expect(() => captureException(new Error('silent'))).not.toThrow();
  });
});

describe('alert webhook', () => {
  it('delivers a structured alert, uses the secret header, and throttles duplicates', async () => {
    const webhook = config.observability.alertWebhook as {
      url?: string;
      secret?: string;
    };
    const prevUrl = webhook.url;
    const prevSecret = webhook.secret;
    webhook.url = 'https://alerts.example.test/hook';
    webhook.secret = 'alert-webhook-secret';

    const calls: Array<{ url: string; init: RequestInit }> = [];
    configureAlertingForTests({
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        return new Response('ok', { status: 200 });
      }) as typeof fetch,
    });

    try {
      const alert = {
        key: 'unit-alert',
        severity: 'critical' as const,
        title: 'Unit alert',
        message: 'Something happened',
        context: { route: '/x', count: 2 },
      };
      expect(await sendAlert(alert)).toBe(true);
      expect(await sendAlert(alert)).toBe(false);
      expect(await sendAlert(alert, { force: true })).toBe(true);
      expect(calls).toHaveLength(2);
      expect(calls[0]!.url).toBe('https://alerts.example.test/hook');
      expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(
        'Bearer alert-webhook-secret',
      );
      const payload = JSON.parse(String(calls[0]!.init.body));
      expect(payload.text).toContain('CRITICAL');
      expect(payload.context).toEqual({ route: '/x', count: 2 });

      configureAlertingForTests({
        fetchImpl: (async () => new Response('no', { status: 500 })) as typeof fetch,
      });
      expect(await sendAlert({ ...alert, key: 'failing' })).toBe(false);
    } finally {
      webhook.url = prevUrl;
      webhook.secret = prevSecret;
      resetAlertingForTests();
    }
  });

  it('returns false and does not throw when unconfigured', async () => {
    const webhook = config.observability.alertWebhook as { url?: string };
    const prevUrl = webhook.url;
    webhook.url = undefined;
    try {
      expect(
        await sendAlert({ key: 'none', severity: 'info', title: 'x', message: 'y' }),
      ).toBe(false);
    } finally {
      webhook.url = prevUrl;
    }
  });
});
