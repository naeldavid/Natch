import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

/**
 * Environment configuration.
 *
 * Design rules:
 *  - Only Supabase connectivity is strictly required to boot.
 *  - Business parameters (commission rate, payout limits, …) live in the
 *    `platform_config` database table, NOT in the environment. The global
 *    commission rate is intentionally unset until an administrator configures
 *    it; the backend refuses to process payments while it is unset.
 *  - Payment provider credentials are optional at boot: without them the
 *    corresponding adapter reports itself as "not configured" and payment
 *    creation is refused (except by the explicit mock adapter in non-production
 *    environments).
 */

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_URL: z.string().url().optional(),

  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  // Comma-separated list of emails that are granted the admin role on login
  // (bootstrap mechanism for the first administrators).
  ADMIN_EMAILS: z.string().optional(),

  // CORS: comma-separated origins. Defaults differ per environment.
  CORS_ORIGINS: z.string().optional(),

  // Optional integrations (features degrade gracefully when unset)
  EMAIL_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),

  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_BUNDLE_ID: z.string().optional(),
  APNS_AUTH_KEY_PATH: z.string().optional(),
  APNS_USE_SANDBOX: z.string().optional(),

  // Payment provider (PayDunya). All four keys must be present together for
  // the adapter to activate.
  PAYMENT_DEFAULT_PROVIDER: z.string().default('paydunya'),
  PAYDUNYA_MASTER_KEY: z.string().optional(),
  PAYDUNYA_PRIVATE_KEY: z.string().optional(),
  PAYDUNYA_PUBLIC_KEY: z.string().optional(),
  PAYDUNYA_TOKEN: z.string().optional(),
  PAYDUNYA_SANDBOX: z.string().default('true'),

  // Storage buckets
  STORAGE_BUCKET_PROVIDER_AVATARS: z.string().default('provider-avatars'),
  STORAGE_BUCKET_SERVICE_IMAGES: z.string().default('service-images'),
  STORAGE_BUCKET_VERIFICATION_DOCS: z.string().default('verification-documents'),
  STORAGE_BUCKET_CHAT_ATTACHMENTS: z.string().default('chat-attachments'),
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
    useSandbox: env.APNS_USE_SANDBOX !== 'false',
    get configured(): boolean {
      return Boolean(this.keyId && this.teamId && this.authKeyPath);
    },
  },

  storage: {
    providerAvatars: env.STORAGE_BUCKET_PROVIDER_AVATARS,
    serviceImages: env.STORAGE_BUCKET_SERVICE_IMAGES,
    verificationDocs: env.STORAGE_BUCKET_VERIFICATION_DOCS,
    chatAttachments: env.STORAGE_BUCKET_CHAT_ATTACHMENTS,
  },

  payment: {
    defaultProvider: env.PAYMENT_DEFAULT_PROVIDER,
    paydunya: {
      masterKey: env.PAYDUNYA_MASTER_KEY,
      privateKey: env.PAYDUNYA_PRIVATE_KEY,
      publicKey: env.PAYDUNYA_PUBLIC_KEY,
      token: env.PAYDUNYA_TOKEN,
      sandbox: env.PAYDUNYA_SANDBOX === 'true',
      get configured(): boolean {
        return Boolean(
          this.masterKey && this.privateKey && this.publicKey && this.token,
        );
      },
    },
  },
} as const;

export type Config = typeof config;