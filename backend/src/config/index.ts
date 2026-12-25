import dotenv from 'dotenv';
dotenv.config();

interface Config {
  nodeEnv: string;
  port: number;
  apiUrl: string;
  
  supabase: {
    url: string;
    anonKey: string;
    serviceRoleKey: string;
    jwtSecret: string;
  };
  
  security: {
    jwtSecret: string;
    encryptionKey: string;
  };
  
  email: {
    apiKey: string;
    from: string;
    replyTo: string;
  };
  
  apns: {
    keyId: string;
    teamId: string;
    bundleId: string;
    authKeyPath: string;
  };
  
  storage: {
    providerAvatars: string;
    serviceImages: string;
    verificationDocs: string;
    chatAttachments: string;
  };
  
  platform: {
    name: string;
    country: string;
    currency: string;
    timezone: string;
    globalCommissionRate: number;
    minPayoutAmountXof: number;
    maxBookingAdvanceDays: number;
    cancellationWindowHours: number;
    supportPhone: string;
    address: string;
    logoUrl: string;
  };
  
  payment: {
    defaultProvider: string;
    paydunya: {
      masterKey: string;
      privateKey: string;
      publicKey: string;
      token: string;
      sandbox: boolean;
    };
  };
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string, defaultValue: string): string {
  return process.env[name] ?? defaultValue;
}

function requiredNumber(name: string): number {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  const parsed = Number(value);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid number for environment variable: ${name}`);
  }
  return parsed;
}

export const config: Config = {
  nodeEnv: optional('NODE_ENV', 'development'),
  port: requiredNumber('PORT'),
  apiUrl: required('API_URL'),
  
  supabase: {
    url: required('SUPABASE_URL'),
    anonKey: required('SUPABASE_ANON_KEY'),
    serviceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
    jwtSecret: required('SUPABASE_JWT_SECRET'),
  },
  
  security: {
    jwtSecret: required('JWT_SECRET'),
    encryptionKey: required('ENCRYPTION_KEY'),
  },
  
  email: {
    apiKey: required('EMAIL_API_KEY'),
    from: required('EMAIL_FROM'),
    replyTo: required('EMAIL_REPLY_TO'),
  },
  
  apns: {
    keyId: required('APNS_KEY_ID'),
    teamId: required('APNS_TEAM_ID'),
    bundleId: required('APNS_BUNDLE_ID'),
    authKeyPath: required('APNS_AUTH_KEY_PATH'),
  },
  
  storage: {
    providerAvatars: optional('STORAGE_BUCKET_PROVIDER_AVATARS', 'provider-avatars'),
    serviceImages: optional('STORAGE_BUCKET_SERVICE_IMAGES', 'service-images'),
    verificationDocs: optional('STORAGE_BUCKET_VERIFICATION_DOCS', 'verification-documents'),
    chatAttachments: optional('STORAGE_BUCKET_CHAT_ATTACHMENTS', 'chat-attachments'),
  },
  
  platform: {
    name: optional('PLATFORM_NAME', 'Natch'),
    country: optional('PLATFORM_COUNTRY', 'SN'),
    currency: optional('PLATFORM_CURRENCY', 'XOF'),
    timezone: optional('PLATFORM_TIMEZONE', 'Africa/Dakar'),
    globalCommissionRate: requiredNumber('GLOBAL_COMMISSION_RATE'),
    minPayoutAmountXof: requiredNumber('MIN_PAYOUT_AMOUNT_XOF'),
    maxBookingAdvanceDays: requiredNumber('MAX_BOOKING_ADVANCE_DAYS'),
    cancellationWindowHours: requiredNumber('CANCELLATION_WINDOW_HOURS'),
    supportPhone: optional('PLATFORM_SUPPORT_PHONE', '+221338000000'),
    address: optional('PLATFORM_ADDRESS', 'Dakar, Senegal'),
    logoUrl: optional('PLATFORM_LOGO_URL', ''),
  },
  
  payment: {
    defaultProvider: optional('PAYMENT_DEFAULT_PROVIDER', 'paydunya'),
    paydunya: {
      masterKey: required('PAYDUNYA_MASTER_KEY'),
      privateKey: required('PAYDUNYA_PRIVATE_KEY'),
      publicKey: required('PAYDUNYA_PUBLIC_KEY'),
      token: required('PAYDUNYA_TOKEN'),
      sandbox: optional('PAYDUNYA_SANDBOX', 'true') === 'true',
    },
  },
};

export const isDevelopment = config.nodeEnv === 'development';
export const isProduction = config.nodeEnv === 'production';
export const isTest = config.nodeEnv === 'test';

// Re-export for convenience
export type { Config };