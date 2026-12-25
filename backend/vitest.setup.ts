import { beforeAll, afterAll, beforeEach, afterEach } from 'vitest';

// Set required environment variables before any module imports config
process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.API_URL = 'http://localhost:3000';
process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = 'test_anon_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test_service_role_key';
process.env.SUPABASE_JWT_SECRET = 'test_jwt_secret';
process.env.JWT_SECRET = 'test_jwt_secret';
process.env.ENCRYPTION_KEY = 'test_encryption_key_32bytes';
process.env.EMAIL_API_KEY = 'test_email_key';
process.env.EMAIL_FROM = 'test@example.com';
process.env.EMAIL_REPLY_TO = 'test@example.com';
process.env.APNS_KEY_ID = 'test_key_id';
process.env.APNS_TEAM_ID = 'test_team_id';
process.env.APNS_BUNDLE_ID = 'com.test.app';
process.env.APNS_AUTH_KEY_PATH = '/tmp/test_key.p8';
process.env.GLOBAL_COMMISSION_RATE = '10';
process.env.MIN_PAYOUT_AMOUNT_XOF = '1000';
process.env.MAX_BOOKING_ADVANCE_DAYS = '30';
process.env.CANCELLATION_WINDOW_HOURS = '24';
process.env.PAYDUNYA_MASTER_KEY = 'test_master_key';
process.env.PAYDUNYA_PRIVATE_KEY = 'test_private_key';
process.env.PAYDUNYA_PUBLIC_KEY = 'test_public_key';
process.env.PAYDUNYA_TOKEN = 'test_token';
process.env.PAYDUNYA_SANDBOX = 'true';
