import type { Request, Response, NextFunction } from 'express';
import { createHash } from 'node:crypto';
import { createClient } from 'redis';
import { config } from '../config/index.js';
import { logger } from '../shared/logger.js';
import { RateLimitError, ServiceUnavailableError } from '../shared/errors.js';
import { sendAlertInBackground } from '../shared/alerting.js';
import {
  rateLimitDeniedTotal,
  rateLimitStoreErrorsTotal,
} from '../shared/metrics.js';

export interface RateLimitStoreResult {
  count: number;
  resetAt: number;
}

export interface RateLimitStore {
  readonly kind: 'memory' | 'redis';
  increment(key: string, windowMs: number): Promise<RateLimitStoreResult>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Memory store (development/test fallback; never used in production)
// ---------------------------------------------------------------------------

export class MemoryRateLimitStore implements RateLimitStore {
  readonly kind = 'memory' as const;
  private entries = new Map<string, RateLimitStoreResult>();
  private operations = 0;

  async increment(key: string, windowMs: number): Promise<RateLimitStoreResult> {
    const now = Date.now();
    this.operations += 1;
    if (this.operations % 500 === 0 || this.entries.size > 10_000) {
      for (const [existingKey, entry] of this.entries) {
        if (entry.resetAt <= now) this.entries.delete(existingKey);
      }
    }

    const existing = this.entries.get(key);
    if (!existing || existing.resetAt <= now) {
      const created = { count: 1, resetAt: now + windowMs };
      this.entries.set(key, created);
      return { ...created };
    }
    existing.count += 1;
    return { ...existing };
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.entries.clear();
  }
}

// ---------------------------------------------------------------------------
// Redis-compatible shared store
// ---------------------------------------------------------------------------

export interface RedisLikeClient {
  readonly isOpen: boolean;
  readonly isReady: boolean;
  connect(): Promise<unknown>;
  eval(
    script: string,
    options: { keys: string[]; arguments: string[] },
  ): Promise<unknown>;
  ping(): Promise<string>;
  close(): Promise<void>;
  destroy?(): void;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
}

const INCREMENT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { current, ttl }
`;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export class RedisRateLimitStore implements RateLimitStore {
  readonly kind = 'redis' as const;
  private connectPromise: Promise<void> | null = null;

  constructor(
    private readonly client: RedisLikeClient,
    private readonly commandTimeoutMs = 1_500,
  ) {}

  private async ensureConnected(): Promise<void> {
    if (this.client.isReady) return;
    if (!this.client.isOpen) {
      if (!this.connectPromise) {
        this.connectPromise = Promise.resolve(this.client.connect())
          .then(() => undefined)
          .finally(() => {
            this.connectPromise = null;
          });
      }
      await withTimeout(this.connectPromise, this.commandTimeoutMs, 'Redis connect');
      if (!this.client.isReady) throw new Error('Redis connection is not ready');
      return;
    }
    throw new Error('Redis connection is reconnecting');
  }

  async increment(key: string, windowMs: number): Promise<RateLimitStoreResult> {
    await this.ensureConnected();
    const raw = await withTimeout(
      this.client.eval(INCREMENT_LUA, {
        keys: [key],
        arguments: [String(windowMs)],
      }),
      this.commandTimeoutMs,
      'Redis rate-limit increment',
    );
    if (!Array.isArray(raw) || raw.length < 2) {
      throw new Error('Redis rate-limit script returned an invalid reply');
    }
    const count = Number(raw[0]);
    const ttlMs = Number(raw[1]);
    if (!Number.isFinite(count) || count < 1 || !Number.isFinite(ttlMs)) {
      throw new Error('Redis rate-limit script returned an invalid value');
    }
    return { count, resetAt: Date.now() + Math.max(ttlMs, 0) };
  }

  async ping(): Promise<boolean> {
    await this.ensureConnected();
    const reply = await withTimeout(
      this.client.ping(),
      this.commandTimeoutMs,
      'Redis ping',
    );
    return reply === 'PONG';
  }

  async close(): Promise<void> {
    if (this.client.isOpen) {
      try {
        await this.client.close();
      } catch {
        this.client.destroy?.();
      }
    }
  }
}

function createRedisClient(url: string): RedisLikeClient {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 2_000,
      reconnectStrategy: (retries: number) => Math.min((retries + 1) * 250, 2_000),
    },
  });
  let lastLoggedAt = 0;
  client.on('error', (error: unknown) => {
    const now = Date.now();
    if (now - lastLoggedAt > 10_000) {
      lastLoggedAt = now;
      logger.warn(
        { errorName: error instanceof Error ? error.name : 'RedisError' },
        'Redis rate-limit connection error',
      );
    }
  });
  return client as unknown as RedisLikeClient;
}

// ---------------------------------------------------------------------------
// Store lifecycle
// ---------------------------------------------------------------------------

let sharedStore: RateLimitStore | null = null;

export function getRateLimitStore(): RateLimitStore {
  if (!sharedStore) {
    if (config.rateLimit.usesRedis && config.rateLimit.redisUrl) {
      sharedStore = new RedisRateLimitStore(createRedisClient(config.rateLimit.redisUrl));
    } else {
      sharedStore = new MemoryRateLimitStore();
    }
  }
  return sharedStore;
}

/** Test hook; pass null to force lazy re-creation from configuration. */
export function setRateLimitStoreForTests(store: RateLimitStore | null): void {
  sharedStore = store;
}

export async function closeRateLimitStore(): Promise<void> {
  if (sharedStore) {
    const store = sharedStore;
    sharedStore = null;
    await store.close();
  }
}

export interface RateLimitStoreHealth {
  driver: 'memory' | 'redis';
  status: 'up' | 'down' | 'disabled';
  latencyMs?: number;
}

export async function getRateLimitStoreHealth(
  store: RateLimitStore = getRateLimitStore(),
): Promise<RateLimitStoreHealth> {
  if (store.kind === 'memory') {
    return { driver: 'memory', status: 'disabled' };
  }
  const started = Date.now();
  try {
    const healthy = await store.ping();
    return {
      driver: 'redis',
      status: healthy ? 'up' : 'down',
      latencyMs: Date.now() - started,
    };
  } catch {
    return { driver: 'redis', status: 'down', latencyMs: Date.now() - started };
  }
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

type KeyScope = 'ip' | 'ip-and-account' | 'ip-and-user';

export interface RateLimiterOptions {
  keyScope?: KeyScope;
  /** Override outage behavior for this limiter (auth/mutations stay closed). */
  failClosed?: boolean;
  store?: RateLimitStore;
}

interface InternalLimiterOptions {
  keyScope: KeyScope;
  failClosed: boolean;
  store?: RateLimitStore;
}

function getClientIp(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || 'unknown';
  return raw.replace(/[^a-zA-Z0-9:._-]/g, '_').slice(0, 80);
}

function hashIdentifier(value: string): string {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex').slice(0, 24);
}

function getRequestUser(req: Request): { id?: string; email?: string } | undefined {
  return (req as Request & { user?: { id?: string; email?: string } }).user;
}

function resolveKeys(
  req: Request,
  keyPrefix: string,
  scope: KeyScope,
): string[] {
  const base = `${config.rateLimit.keyPrefix}:${keyPrefix}`;
  const ipKey = `${base}:ip:${getClientIp(req)}`;
  const user = getRequestUser(req);

  if (scope === 'ip') return [ipKey];

  if (scope === 'ip-and-account') {
    const keys = [ipKey];
    const candidate =
      typeof req.body?.email === 'string'
        ? req.body.email
        : typeof user?.email === 'string'
          ? user.email
          : undefined;
    if (candidate && candidate.trim().length > 0) {
      keys.push(`${base}:account:${hashIdentifier(candidate)}`);
    }
    if (user?.id) keys.push(`${base}:user:${user.id}`);
    return keys;
  }

  // ip-and-user: authenticated requests get both per-IP and per-user buckets.
  const keys = [ipKey];
  if (user?.id) keys.push(`${base}:user:${user.id}`);
  return keys;
}

function setRateLimitHeaders(
  res: Response,
  limit: number,
  remaining: number,
  resetAt: number,
): void {
  res.setHeader('X-RateLimit-Limit', limit);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));
  res.setHeader('X-RateLimit-Reset', Math.ceil(resetAt / 1000));
  res.setHeader('RateLimit-Limit', limit);
  res.setHeader('RateLimit-Remaining', Math.max(0, remaining));
  res.setHeader('RateLimit-Reset', Math.ceil(resetAt / 1000));
}

export function createRateLimiter(
  windowMs: number,
  maxRequests: number,
  keyPrefix: string,
  options: RateLimiterOptions = {},
) {
  const internal: InternalLimiterOptions = {
    keyScope: options.keyScope ?? 'ip-and-user',
    failClosed: options.failClosed ?? config.rateLimit.outageMode === 'closed',
    store: options.store,
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const run = async () => {
      const store = internal.store ?? getRateLimitStore();
      const keys = resolveKeys(req, keyPrefix, internal.keyScope);

      try {
        let mostRestrictive: RateLimitStoreResult | null = null;
        let exceeded: RateLimitStoreResult | null = null;

        for (const key of keys) {
          const result = await store.increment(key, windowMs);
          if (
            !mostRestrictive ||
            maxRequests - result.count < maxRequests - mostRestrictive.count
          ) {
            mostRestrictive = result;
          }
          if (result.count > maxRequests) {
            exceeded = result;
            break;
          }
        }

        const chosen = exceeded ?? mostRestrictive;
        if (chosen) {
          setRateLimitHeaders(
            res,
            maxRequests,
            maxRequests - chosen.count,
            chosen.resetAt,
          );
        }

        if (exceeded) {
          rateLimitDeniedTotal.inc({ limiter: keyPrefix });
          const retryAfter = Math.max(
            1,
            Math.ceil((exceeded.resetAt - Date.now()) / 1000),
          );
          res.setHeader('Retry-After', retryAfter);
          throw new RateLimitError('Too many requests', retryAfter);
        }

        next();
      } catch (error) {
        if (error instanceof RateLimitError) {
          next(error);
          return;
        }

        rateLimitStoreErrorsTotal.inc({
          limiter: keyPrefix,
          mode: internal.failClosed ? 'closed' : 'open',
        });
        logger.error(
          {
            limiter: keyPrefix,
            store: store.kind,
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
          'Rate-limit store unavailable',
        );
        sendAlertInBackground({
          key: `rate-limit-store:${keyPrefix}`,
          severity: internal.failClosed ? 'critical' : 'warning',
          title: 'Rate-limit store unavailable',
          message: internal.failClosed
            ? 'Requests are being rejected until the shared rate-limit store recovers.'
            : 'Rate limiting is degraded (fail-open mode); an operator should investigate.',
          context: { limiter: keyPrefix, store: store.kind },
        });

        if (internal.failClosed) {
          next(
            new ServiceUnavailableError(
              'Rate limiting service temporarily unavailable',
              'RATE_LIMIT_UNAVAILABLE',
            ),
          );
          return;
        }

        res.setHeader('X-RateLimit-Status', 'degraded');
        next();
      }
    };

    void run();
  };
}

// Pre-configured limiters. Auth and mutations fail closed even if the global
// outage mode is configured as open.
export const authLimiter = createRateLimiter(60_000, 10, 'auth', {
  keyScope: 'ip-and-account',
  failClosed: true,
});
export const searchLimiter = createRateLimiter(60_000, 30, 'search');
export const mutationLimiter = createRateLimiter(60_000, 60, 'mutation', {
  failClosed: true,
});
export const webhookLimiter = createRateLimiter(60_000, 100, 'webhook');
export const apiLimiter = createRateLimiter(60_000, 120, 'api', {
  keyScope: 'ip',
});
export const downloadLimiter = createRateLimiter(60_000, 60, 'document-download', {
  keyScope: 'ip-and-user',
});
