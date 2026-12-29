// Set required environment variables before any module imports config.
// The new configuration only requires Supabase connectivity; everything else
// is optional and degrades gracefully.
process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.API_URL = 'http://localhost:3000';
process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = 'test_anon_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test_service_role_key';
// Keep test output clean
process.env.LOG_LEVEL = 'silent';