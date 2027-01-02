// Set required environment variables before any module imports config.
// The new configuration only requires Supabase connectivity; everything else
// is optional and degrades gracefully.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.API_URL = 'http://localhost:3000';
process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = 'test_anon_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test_service_role_key';
// Keep test output clean
process.env.LOG_LEVEL = 'silent';

// Hermetic integration settings for provider document uploads. The local
// storage driver is development/test-only; production refuses it.
const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'natch-vitest-storage-'));
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = storageDir;
process.env.VERIFICATION_DOCUMENT_MAX_BYTES = '2048';
process.on('exit', () => {
  try {
    fs.rmSync(storageDir, { recursive: true, force: true });
  } catch {
    // best effort
  }
});
