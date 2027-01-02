import dotenv from 'dotenv';
import { z } from 'zod';

// Tests inject a hermetic environment (vitest.setup.ts). Do not read a
// developer's local .env file into the test process.
if (!process.env.VITEST && process.env.NODE_ENV !== 'test') {
  dotenv.config();
}

/**
 * Environment configuration.
 *
 * Design rules:
 *  - Only Supabase connectivity is strictly required to boot in development
 *    and test. Production additionally requires a shared Redis-compatible
 *    rate-limit store (`REDIS_URL`) so counters cannot silently degrade to
 *    per-process memory.
 *  - Business parameters (commission rate, payout limits, …) live in the
 *    `platform_config` database table, NOT in the environment. The global
 *    commission rate is intentionally unset until an administrator configures
 *    it; the backend refuses to process payments while it is unset.
 *  - Payment provider credentials are optional at boot: without them the
 *    corresponding adapter reports itself as "not configured" and payment
 *    creation is refused (except by the explicit mock adapter in non-production
 *    environments).
 *  - Secrets are never logged. Integration settings only enable optional
 *    features; missing integrations degrade explicitly and honestly.
 */

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_URL: z.string().url().optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),

  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  // Comma-separated list of emails that are granted the admin role on login
  // (bootstrap mechanism for the first administrators).
  ADMIN_EMAILS: z.string().optional(),

  // CORS: comma-separated origins. Defaults differ per environment.
  CORS_ORIGINS: z.string().optional(),

  // Shared rate limiting (Redis-compatible). Required in production.
  REDIS_URL: z
    .string()
    .url()
    .refine((value) => /^rediss?:\/\//i.test(value), {
      message: 'REDIS_URL must use redis:// or rediss://',
    })
    .optional(),
  RATE_LIMIT_KEY_PREFIX: z.string().regex(/^[a-z0-9:_-]{1,50}$/i).default('natch:rl'),
  // Behavior when the shared rate-limit store is unreachable:
  //   closed = deny requests with 503 (fail closed, default)
  //   open   = allow the request and log an alert (fail open)
  RATE_LIMIT_OUTAGE_MODE: z.enum(['closed', 'open']).default('closed'),

  // Observability and alerting
  SENTRY_DSN: z.string().url().optional(),
  SENTRY_ENVIRONMENT: z.string().min(1).max(64).optional(),
  SENTRY_RELEASE: z.string().min(1).max(128).optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0),
  ALERT_WEBHOOK_URL: z.string().url().optional(),
  ALERT_WEBHOOK_SECRET: z.string().min(1).optional(),
  METRICS_TOKEN: z.string().min(16).optional(),
  HEALTH_CHECK_TIMEOUT_MS: z.coerce.number().int().min(500).max(30_000).default(3_000),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(30_000),
  SHUTDOWN_GRACE_MS: z.coerce.number().int().min(1_000).max(60_000).default(10_000),

  // Optional integrations (features degrade gracefully when unset)
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),

  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_BUNDLE_ID: z.string().optional(),
  APNS_AUTH_KEY_PATH: z.string().optional(),
  APNS_AUTH_KEY_P8: z.string().optional(),
  APNS_USE_SANDBOX: z.string().optional(),
  APNS_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(5_000),

  // Payment provider (PayDunya). All four keys must be present together for
  // the adapter to activate.
  PAYMENT_DEFAULT_PROVIDER: z.string().default('paydunya'),
  PAYDUNYA_MASTER_KEY: z.string().optional(),
  PAYDUNYA_PRIVATE_KEY: z.string().optional(),
  PAYDUNYA_PUBLIC_KEY: z.string().optional(),
  PAYDUNYA_TOKEN: z.string().optional(),
  PAYDUNYA_SANDBOX: z.string().default('true'),
  PAYDUNYA_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(10_000),

  // Storage buckets
  STORAGE_BUCKET_PROVIDER_AVATARS: z.string().default('provider-avatars'),
  STORAGE_BUCKET_SERVICE_IMAGES: z.string().default('service-images'),
  STORAGE_BUCKET_VERIFICATION_DOCS: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, 'Bucket name must be lowercase letters/digits/hyphens')
    .default('verification-documents'),
  STORAGE_BUCKET_CHAT_ATTACHMENTS: z.string().default('chat-attachments'),
  VERIFICATION_DOCUMENT_MAX_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(25 * 1024 * 1024)
    .default(10 * 1024 * 1024),
  VERIFICATION_DOCUMENT_URL_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(30)
    .max(900)
    .default(300),
  // `supabase` uses the private Supabase Storage bucket provisioned by
  // migration 0014. `local` is for local development/E2E only and is refused
  // when NODE_ENV=production.
  STORAGE_DRIVER: z.enum(['supabase', 'local']).default('supabase'),
  STORAGE_LOCAL_DIR: z.string().min(1).optional(),
  VERIFICATION_DOCUMENT_SIGNING_SECRET: z.string().min(32).optional(),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
    .join('\n');

  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const env = parsed.data;

function parseList(value: string | undefined): string[] | undefined {
  if (!value) return undefined;
  return value
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export const config = {
  nodeEnv: env.NODE_ENV,
  isDevelopment: env.NODE_ENV === 'development',
  isTest: env.NODE_ENV === 'test',
  isProduction: env.NODE_ENV === 'production',

  port: env.PORT,
  apiUrl: env.API_URL ?? `http://localhost:${env.PORT}`,
  trustProxyHops: env.TRUST_PROXY_HOPS,

  supabase: {
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
  },

  adminEmails: parseList(env.ADMIN_EMAILS) ?? [],

  corsOrigins:
    parseList(env.CORS_ORIGINS) ??
    (env.NODE_ENV === 'production'
      ? ['https://natch.sn', 'https://admin.natch.sn', 'https://app.natch.sn']
      : [
          'http://localhost:3000',
          'http://localhost:4173',
          'http://localhost:5173',
          'http://localhost:8081',
          'http://localhost:19006',
        ]),

  rateLimit: {
    redisUrl: env.REDIS_URL,
    keyPrefix: env.RATE_LIMIT_KEY_PREFIX,
    outageMode: env.RATE_LIMIT_OUTAGE_MODE,
    get usesRedis(): boolean {
      return Boolean(this.redisUrl);
    },
  },

  observability: {
    sentry: {
      dsn: env.SENTRY_DSN,
      environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV,
      release: env.SENTRY_RELEASE,
      tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
      get configured(): boolean {
        return Boolean(this.dsn);
      },
    },
    alertWebhook: {
      url: env.ALERT_WEBHOOK_URL,
      secret: env.ALERT_WEBHOOK_SECRET,
      get configured(): boolean {
        return Boolean(this.url);
      },
    },
    metricsToken: env.METRICS_TOKEN,
  },

  server: {
    healthCheckTimeoutMs: env.HEALTH_CHECK_TIMEOUT_MS,
    requestTimeoutMs: env.REQUEST_TIMEOUT_MS,
    shutdownGraceMs: env.SHUTDOWN_GRACE_MS,
  },

  email: {
    apiKey: env.EMAIL_API_KEY,
    from: env.EMAIL_FROM ?? 'noreply@natch.sn',
    replyTo: env.EMAIL_REPLY_TO ?? 'support@natch.sn',
    get configured(): boolean {
      return Boolean(this.apiKey);
    },
  },

  apns: {
    keyId: env.APNS_KEY_ID,
    teamId: env.APNS_TEAM_ID,
    bundleId: env.APNS_BUNDLE_ID ?? 'sn.natch.app',
    authKeyPath: env.APNS_AUTH_KEY_PATH,
    authKeyP8: env.APNS_AUTH_KEY_P8,
    useSandbox: env.APNS_USE_SANDBOX !== 'false',
    requestTimeoutMs: env.APNS_REQUEST_TIMEOUT_MS,
    get configured(): boolean {
      return Boolean(
        this.keyId &&
          this.teamId &&
          (this.authKeyPath || this.authKeyP8) &&
          this.bundleId,
      );
    },
  },

  storage: {
    providerAvatars: env.STORAGE_BUCKET_PROVIDER_AVATARS,
    serviceImages: env.STORAGE_BUCKET_SERVICE_IMAGES,
    verificationDocs: env.STORAGE_BUCKET_VERIFICATION_DOCS,
    chatAttachments: env.STORAGE_BUCKET_CHAT_ATTACHMENTS,
    verificationDocMaxBytes: env.VERIFICATION_DOCUMENT_MAX_BYTES,
    verificationDocUrlTtlSeconds: env.VERIFICATION_DOCUMENT_URL_TTL_SECONDS,
    driver: env.STORAGE_DRIVER,
    localDir: env.STORAGE_LOCAL_DIR,
    verificationSigningSecret: env.VERIFICATION_DOCUMENT_SIGNING_SECRET,
  },

  payment: {
    defaultProvider: env.PAYMENT_DEFAULT_PROVIDER,
    paydunya: {
      masterKey: env.PAYDUNYA_MASTER_KEY,
      privateKey: env.PAYDUNYA_PRIVATE_KEY,
      publicKey: env.PAYDUNYA_PUBLIC_KEY,
      token: env.PAYDUNYA_TOKEN,
      sandbox: env.PAYDUNYA_SANDBOX === 'true',
      requestTimeoutMs: env.PAYDUNYA_REQUEST_TIMEOUT_MS,
      get configured(): boolean {
        return Boolean(
          this.masterKey && this.privateKey && this.publicKey && this.token,
        );
      },
    },
  },
} as const;

export type Config = typeof config;
