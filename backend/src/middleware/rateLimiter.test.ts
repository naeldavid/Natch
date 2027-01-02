import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MemoryRateLimitStore,
  RedisRateLimitStore,
  authLimiter,
  createRateLimiter,
  getRateLimitStoreHealth,
  mutationLimiter,
  setRateLimitStoreForTests,
  type RateLimitStore,
  type RateLimitStoreResult,
  type RedisLikeClient,
} from './rateLimiter.js';
import { errorHandler } from './errorHandler.js';

function testApp(limiter: express.RequestHandler) {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());
  app.get('/resource', limiter, (_req, res) => {
    res.json({ data: { ok: true } });
  });
  app.post('/resource', limiter, (_req, res) => {
    res.json({ data: { ok: true } });
  });
  app.use(errorHandler);
  return app;
}

class FailingStore implements RateLimitStore {
  readonly kind = 'redis' as const;
  calls: string[] = [];
  pingResult = false;

  async increment(): Promise<RateLimitStoreResult> {
    throw new Error('store down');
  }

  async ping(): Promise<boolean> {
    return this.pingResult;
  }

  async close(): Promise<void> {
    // no-op
  }
}

class RecordingStore implements RateLimitStore {
  readonly kind = 'redis' as const;
  calls: Array<{ key: string; windowMs: number }> = [];
  counts = new Map<string, number>();

  async increment(key: string, windowMs: number): Promise<RateLimitStoreResult> {
    this.calls.push({ key, windowMs });
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return { count, resetAt: Date.now() + windowMs };
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    // no-op
  }
}

afterEach(() => {
  setRateLimitStoreForTests(null);
  vi.useRealTimers();
});

describe('MemoryRateLimitStore', () => {
  it('increments within a window and resets after expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const store = new MemoryRateLimitStore();

    const first = await store.increment('key', 1000);
    const second = await store.increment('key', 1000);
    expect(first.count).toBe(1);
    expect(second.count).toBe(2);
    expect(second.resetAt).toBe(first.resetAt);

    vi.advanceTimersByTime(1001);
    const third = await store.increment('key', 1000);
    expect(third.count).toBe(1);
    expect(third.resetAt).toBeGreaterThan(second.resetAt);
  });

  it('reports healthy and clears entries on close', async () => {
    const store = new MemoryRateLimitStore();
    expect(await store.ping()).toBe(true);
    await store.increment('key', 1000);
    await store.close();
    const after = await store.increment('key', 1000);
    expect(after.count).toBe(1);
  });
});

describe('RedisRateLimitStore', () => {
  function fakeRedis(overrides: Partial<RedisLikeClient> = {}) {
    const client = {
      isOpen: false,
      isReady: false,
      connect: vi.fn(async function (this: RedisLikeClient) {
        this.isOpen = true;
        this.isReady = true;
      }),
      eval: vi.fn(async () => [1, 5000]),
      ping: vi.fn(async () => 'PONG'),
      close: vi.fn(async () => {}),
      on: vi.fn(),
      ...overrides,
    };
    return client as unknown as RedisLikeClient & {
      connect: ReturnType<typeof vi.fn>;
      eval: ReturnType<typeof vi.fn>;
      ping: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    };
  }

  it('connects lazily and returns the atomic count/reset', async () => {
    const client = fakeRedis({
      eval: vi.fn(async () => [3, 4500]),
    });
    const store = new RedisRateLimitStore(client);

    const result = await store.increment('natch:rl:test:ip:1', 60_000);
    expect(client.connect).toHaveBeenCalledTimes(1);
    expect(client.eval).toHaveBeenCalledWith(expect.stringContaining('INCR'), {
      keys: ['natch:rl:test:ip:1'],
      arguments: ['60000'],
    });
    expect(result.count).toBe(3);
    expect(result.resetAt).toBeGreaterThan(Date.now());
  });

  it('reuses an already-ready connection', async () => {
    const client = fakeRedis({ isOpen: true, isReady: true });
    const store = new RedisRateLimitStore(client);
    await store.increment('k', 1000);
    expect(client.connect).not.toHaveBeenCalled();
  });

  it('fails when the client is open but reconnecting/not ready', async () => {
    const client = fakeRedis({ isOpen: true, isReady: false });
    const store = new RedisRateLimitStore(client);
    await expect(store.increment('k', 1000)).rejects.toThrow(/reconnecting|not ready/i);
  });

  it('rejects when connect does not reach ready state', async () => {
    const client = fakeRedis({
      connect: vi.fn(async function (this: RedisLikeClient) {
        this.isOpen = true;
        this.isReady = false;
      }),
    });
    const store = new RedisRateLimitStore(client);
    await expect(store.increment('k', 1000)).rejects.toThrow(/not ready/i);
  });

  it('times out stalled commands instead of hanging requests', async () => {
    const client = fakeRedis({
      isOpen: true,
      isReady: true,
      eval: vi.fn(() => new Promise(() => {})),
    });
    const store = new RedisRateLimitStore(client, 20);
    await expect(store.increment('k', 1000)).rejects.toThrow(/timed out/i);
  });

  it('rejects malformed script replies', async () => {
    const client = fakeRedis({ isOpen: true, isReady: true, eval: vi.fn(async () => ['x']) });
    const store = new RedisRateLimitStore(client);
    await expect(store.increment('k', 1000)).rejects.toThrow(/invalid/i);
  });

  it('pings and closes open clients', async () => {
    const client = fakeRedis({ isOpen: true, isReady: true });
    const store = new RedisRateLimitStore(client);
    expect(await store.ping()).toBe(true);
    await store.close();
    expect(client.close).toHaveBeenCalledTimes(1);
  });
});

describe('rate limiter middleware', () => {
  it('emits standard rate limit headers and rejects with 429 + Retry-After', async () => {
    const store = new MemoryRateLimitStore();
    const limiter = createRateLimiter(60_000, 2, 'unit', { store });
    const app = testApp(limiter);

    const first = await request(app).get('/resource');
    expect(first.status).toBe(200);
    expect(first.headers['x-ratelimit-limit']).toBe('2');
    expect(first.headers['x-ratelimit-remaining']).toBe('1');
    expect(first.headers['x-ratelimit-reset']).toBeTruthy();
    expect(first.headers['ratelimit-limit']).toBe('2');

    await request(app).get('/resource');
    const third = await request(app).get('/resource');
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
    expect(Number(third.headers['retry-after'])).toBeGreaterThanOrEqual(1);
    expect(third.headers['x-ratelimit-remaining']).toBe('0');
  });

  it('scopes auth-style limiters by IP and hashed account without storing raw emails', async () => {
    const store = new RecordingStore();
    const limiter = createRateLimiter(60_000, 100, 'auth-unit', {
      store,
      keyScope: 'ip-and-account',
    });
    const app = testApp(limiter);

    const res = await request(app)
      .post('/resource')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ email: 'User@Example.com' });
    expect(res.status).toBe(200);
    expect(store.calls.length).toBeGreaterThanOrEqual(2);
    const keys = store.calls.map((c) => c.key);
    expect(keys.some((k) => k.includes(':ip:203.0.113.10'))).toBe(true);
    expect(keys.some((k) => k.includes(':account:'))).toBe(true);
    expect(keys.join(',')).not.toContain('User@Example.com');
    expect(keys.join(',')).not.toContain('user@example.com');
  });

  it('shares the account bucket across different IPs (credential stuffing protection)', async () => {
    const store = new MemoryRateLimitStore();
    const limiter = createRateLimiter(60_000, 1, 'auth-shared', {
      store,
      keyScope: 'ip-and-account',
      failClosed: true,
    });
    const app = testApp(limiter);

    const first = await request(app)
      .post('/resource')
      .set('X-Forwarded-For', '198.51.100.1')
      .send({ email: 'victim@example.com' });
    expect(first.status).toBe(200);

    const second = await request(app)
      .post('/resource')
      .set('X-Forwarded-For', '198.51.100.2')
      .send({ email: 'victim@example.com' });
    expect(second.status).toBe(429);
  });

  it('fails closed with 503 when the store is unavailable', async () => {
    const limiter = createRateLimiter(60_000, 100, 'closed-unit', {
      store: new FailingStore(),
      failClosed: true,
    });
    const app = testApp(limiter);

    const res = await request(app).get('/resource');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('RATE_LIMIT_UNAVAILABLE');
    expect(JSON.stringify(res.body)).not.toContain('store down');
  });

  it('supports explicit fail-open mode with a degraded header', async () => {
    const limiter = createRateLimiter(60_000, 100, 'open-unit', {
      store: new FailingStore(),
      failClosed: false,
    });
    const app = testApp(limiter);

    const res = await request(app).get('/resource');
    expect(res.status).toBe(200);
    expect(res.headers['x-ratelimit-status']).toBe('degraded');
  });

  it('auth and mutation limiters always fail closed when the shared store fails', async () => {
    setRateLimitStoreForTests(new FailingStore());
    const app = express();
    app.get('/auth', authLimiter, (_req, res) => res.json({ ok: true }));
    app.post('/mutation', mutationLimiter, (_req, res) => res.json({ ok: true }));
    app.use(errorHandler);

    const auth = await request(app).get('/auth');
    const mutation = await request(app).post('/mutation');
    expect(auth.status).toBe(503);
    expect(auth.body.error.code).toBe('RATE_LIMIT_UNAVAILABLE');
    expect(mutation.status).toBe(503);
    expect(mutation.body.error.code).toBe('RATE_LIMIT_UNAVAILABLE');
  });
});

describe('getRateLimitStoreHealth', () => {
  it('reports memory disabled, redis up/down', async () => {
    expect(await getRateLimitStoreHealth(new MemoryRateLimitStore())).toMatchObject({
      driver: 'memory',
      status: 'disabled',
    });

    const healthy = new FailingStore();
    healthy.pingResult = true;
    expect(await getRateLimitStoreHealth(healthy)).toMatchObject({
      driver: 'redis',
      status: 'up',
    });

    const down = new FailingStore();
    down.ping = async () => {
      throw new Error('down');
    };
    expect(await getRateLimitStoreHealth(down)).toMatchObject({
      driver: 'redis',
      status: 'down',
    });
  });
});
