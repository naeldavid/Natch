import { config } from '../../config/index.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import {
  getRateLimitStoreHealth,
  type RateLimitStoreHealth,
} from '../../middleware/rateLimiter.js';
import { dependencyHealth } from '../../shared/metrics.js';

export type DependencyStatus = 'up' | 'down' | 'disabled';

export interface DependencyCheck {
  status: DependencyStatus;
  latencyMs: number | null;
}

export interface ReadinessReport {
  ready: boolean;
  timestamp: string;
  version: string;
  checks: {
    database: DependencyCheck;
    auth: DependencyCheck;
    rateLimit: DependencyCheck;
  };
}

export interface ReadinessDependencies {
  checkDatabase?: () => Promise<void>;
  checkAuth?: () => Promise<void>;
  checkRateLimit?: () => Promise<RateLimitStoreHealth>;
}

async function defaultCheckDatabase(): Promise<void> {
  const { error } = await getSupabaseAdmin()
    .from('platform_config')
    .select('config_key')
    .limit(1);
  if (error) throw new Error('Database check failed');
}

async function defaultCheckAuth(): Promise<void> {
  const response = await fetch(
    `${config.supabase.url.replace(/\/+$/, '')}/auth/v1/health`,
    {
      headers: {
        apikey: config.supabase.anonKey,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(config.server.healthCheckTimeoutMs),
    },
  );
  if (!response.ok) throw new Error('Auth health check failed');
}

function withDeadline<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Health check timed out')), timeoutMs);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function runCheck(
  check: () => Promise<void>,
  timeoutMs: number,
): Promise<DependencyCheck> {
  const started = Date.now();
  try {
    await withDeadline(check(), timeoutMs);
    return { status: 'up', latencyMs: Date.now() - started };
  } catch {
    return { status: 'down', latencyMs: Date.now() - started };
  }
}

export async function checkReadiness(
  deps: ReadinessDependencies = {},
): Promise<ReadinessReport> {
  const timeoutMs = config.server.healthCheckTimeoutMs;
  const checkDatabase = deps.checkDatabase ?? defaultCheckDatabase;
  const checkAuth = deps.checkAuth ?? defaultCheckAuth;
  const checkRateLimit = deps.checkRateLimit ?? (() => getRateLimitStoreHealth());

  const started = Date.now();
  const [database, auth, rateLimitRaw] = await Promise.all([
    runCheck(checkDatabase, timeoutMs),
    runCheck(checkAuth, timeoutMs),
    (async (): Promise<DependencyCheck> => {
      try {
        const result = await withDeadline(checkRateLimit(), timeoutMs);
        if (result.status === 'disabled') {
          return { status: 'disabled', latencyMs: null };
        }
        return {
          status: result.status,
          latencyMs: result.latencyMs ?? Date.now() - started,
        };
      } catch {
        return { status: 'down', latencyMs: Date.now() - started };
      }
    })(),
  ]);

  const rateLimit: DependencyCheck = {
    status: rateLimitRaw.status,
    latencyMs: rateLimitRaw.latencyMs,
  };

  // In production REDIS_URL is required by config validation; a disabled
  // shared limiter in a production-like report is treated as not ready.
  const rateLimitReady =
    rateLimit.status === 'up' ||
    (rateLimit.status === 'disabled' && !config.isProduction && !config.rateLimit.usesRedis);

  const ready =
    database.status === 'up' && auth.status === 'up' && rateLimitReady;

  dependencyHealth.set({ component: 'database' }, database.status === 'up' ? 1 : 0);
  dependencyHealth.set({ component: 'auth' }, auth.status === 'up' ? 1 : 0);
  dependencyHealth.set(
    { component: 'rate_limit_store' },
    rateLimit.status === 'up' ? 1 : rateLimit.status === 'disabled' ? -1 : 0,
  );

  return {
    ready,
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    checks: { database, auth, rateLimit },
  };
}
