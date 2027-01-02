// Seed script safety tests
// Run with: node --test backend/scripts/seed-test-users.test.mjs

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { validateSeedEnvironment, validateSeedTarget, protectExistingUser } from './seed-test-users.mjs';
import {
  buildSeedEnvironment,
  planMigrations,
  validateLauncherEnvironment,
} from './dev-local.mjs';

// Mock Supabase client for testing
class MockSupabase {
  constructor() {
    this.authUsers = new Map();
    this.publicUsers = new Map();
  }

  from(table) {
    return {
      select: (cols) => ({
        eq: (col, val) => ({
          maybeSingle: async () => {
            if (table === 'users' && this.publicUsers.has(val)) {
              return { data: this.publicUsers.get(val), error: null };
            }
            return { data: null, error: null };
          },
          single: async () => {
            if (table === 'users' && this.publicUsers.has(val)) {
              return { data: this.publicUsers.get(val), error: null };
            }
            return { data: null, error: { message: 'Not found' } };
          }
        })
      }),
      upsert: () => ({ error: null }),
      insert: () => ({ select: () => ({ single: async () => ({ data: { id: 'new-id' }, error: null }) }) }),
      update: (data) => ({ eq: () => ({ error: null }) })
    };
  }

  get auth() {
    return {
      admin: {
        listUsers: async ({ page, perPage }) => {
          return {
            data: {
              users: Array.from(this.authUsers.values()).slice((page-1)*perPage, page*perPage)
            },
            error: null
          };
        },
        updateUserById: async (id, updates) => {
          const user = this.authUsers.get(id);
          if (user) {
            Object.assign(user, updates);
            return { data: { user }, error: null };
          }
          return { data: { user: null }, error: { message: 'Not found' } };
        },
        createUser: async (userData) => {
          const id = 'new-user-' + Date.now();
          const user = { id, ...userData };
          this.authUsers.set(id, user);
          return { data: { user }, error: null };
        }
      }
    };
  }
}

describe('Seed script safety guards', () => {
  let originalEnv;
  let mockSupabase;

  before(() => {
    originalEnv = { ...process.env };
    mockSupabase = new MockSupabase();
  });

  after(() => {
    process.env = originalEnv;
  });

  it('should reject execution when ALLOW_SEED is not set', async () => {
    delete process.env.ALLOW_SEED;
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /ALLOW_SEED environment variable not set/
    );
  });

  it('should reject execution when NODE_ENV=production', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'production';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /NODE_ENV is set to production/
    );
  });

  it('should reject execution when NODE_ENV=prod', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'prod';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /NODE_ENV is set to production/
    );
  });

  it('should accept localhost', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://localhost:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should accept 127.0.0.1', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should accept [::1]', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://[::1]:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should reject notlocalhost', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://notlocalhost:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject attacker127.0.0.1 (invalid hostname)', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://attacker127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /Invalid SUPABASE_URL/
    );
  });

  it('should reject my-supabase-dev.attacker.com', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-supabase-dev.attacker.com';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject dev-supabase.example.com', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://dev-supabase.example.com';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject arbitrary *.dev.supabase.co by default', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-project.dev.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject production Supabase URLs', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://production-project.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject staging.supabase.co', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://staging.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject production.supabase.co', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://production.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should allow remote dev host when explicitly allowed', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-remote-dev.example.com';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    process.env.SEED_REMOTE_DEV = 'true';
    process.env.SEED_REMOTE_HOSTS = 'my-remote-dev.example.com';

    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should reject remote dev host when not in allowlist', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-remote-dev.example.com';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    process.env.SEED_REMOTE_DEV = 'true';
    process.env.SEED_REMOTE_HOSTS = 'other-host.example.com';

    await assert.rejects(
      validateSeedEnvironment(),
      /is not a trusted destination/
    );
  });

  it('should reject URLs with embedded credentials', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://user:pass@127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /must not contain embedded credentials/
    );
  });

  it('should reject invalid URL schemes', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'ftp://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /must use http or https/
    );
  });

  it('should reject invalid URLs', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'not-a-url';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /Invalid SUPABASE_URL/
    );
  });

  it('should require explicit ALLOW_SEED=1 or true', async () => {
    delete process.env.ALLOW_SEED;
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.rejects(
      validateSeedEnvironment(),
      /ALLOW_SEED environment variable not set/
    );
  });

  it('should accept ALLOW_SEED=1', async () => {
    process.env.ALLOW_SEED = '1';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';

    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should protect existing admin users from downgrade', async () => {
    const userId = 'admin-user-1';
    mockSupabase.authUsers.set(userId, {
      id: userId,
      email: 'admin@test.com',
      app_metadata: { role: 'admin' },
      user_metadata: {},
      email_confirmed_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    });
    mockSupabase.publicUsers.set(userId, {
      id: userId,
      role: 'admin',
      suspended_at: null,
      suspended_reason: null,
      is_active: true
    });

    await assert.rejects(
      protectExistingUser(mockSupabase, 'admin@test.com', 'customer'),
      /Refusing to downgrade admin user/
    );
  });

  it('should refuse to reactivate suspended users', async () => {
    const userId = 'suspended-user-1';
    mockSupabase.authUsers.set(userId, {
      id: userId,
      email: 'suspended@test.com',
      app_metadata: { role: 'customer' },
      user_metadata: {},
      email_confirmed_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    });
    mockSupabase.publicUsers.set(userId, {
      id: userId,
      role: 'customer',
      suspended_at: new Date().toISOString(),
      suspended_reason: 'test',
      is_active: false
    });

    await assert.rejects(
      protectExistingUser(mockSupabase, 'suspended@test.com', 'customer'),
      /is suspended/
    );
  });

  it('should allow new users', async () => {
    const result = await protectExistingUser(mockSupabase, 'new@test.com', 'customer');
    assert.equal(result, true);
  });

  it('should protect existing non-admin users (return false)', async () => {
    const userId = 'existing-user-1';
    mockSupabase.authUsers.set(userId, {
      id: userId,
      email: 'existing@test.com',
      app_metadata: { role: 'customer' },
      user_metadata: {},
      email_confirmed_at: new Date().toISOString(),
      created_at: new Date().toISOString()
    });
    mockSupabase.publicUsers.set(userId, {
      id: userId,
      role: 'customer',
      suspended_at: null,
      suspended_reason: null,
      is_active: true
    });

    const result = await protectExistingUser(mockSupabase, 'existing@test.com', 'customer');
    assert.equal(result, false);
  });

  // ---------------------------------------------------------------------------
  // dev-local.mjs seed integration tests
  // ---------------------------------------------------------------------------
  describe('dev-local seed integration', () => {
    it('should accept local gateway URL (http://127.0.0.1:54321) with ALLOW_SEED', async () => {
      process.env.ALLOW_SEED = 'true';
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
      process.env.TEST_USER_PASSWORD = 'test-password';

      await assert.doesNotReject(validateSeedEnvironment());
    });

    it('should accept local gateway URL (http://localhost:54321) with ALLOW_SEED', async () => {
      process.env.ALLOW_SEED = 'true';
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'http://localhost:54321';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
      process.env.TEST_USER_PASSWORD = 'test-password';

      await assert.doesNotReject(validateSeedEnvironment());
    });

    it('should accept local gateway URL (http://[::1]:54321) with ALLOW_SEED', async () => {
      process.env.ALLOW_SEED = 'true';
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'http://[::1]:54321';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
      process.env.TEST_USER_PASSWORD = 'test-password';

      await assert.doesNotReject(validateSeedEnvironment());
    });

    it('should reject seed without ALLOW_SEED even for local gateway', async () => {
      delete process.env.ALLOW_SEED;
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
      process.env.TEST_USER_PASSWORD = 'test-password';

      await assert.rejects(
        validateSeedEnvironment(),
        /ALLOW_SEED environment variable not set/
      );
    });

    it('should reject seed without TEST_USER_PASSWORD', async () => {
      process.env.ALLOW_SEED = 'true';
      process.env.NODE_ENV = 'development';
      process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
      delete process.env.TEST_USER_PASSWORD;

      await assert.rejects(
        validateSeedEnvironment(),
        /TEST_USER_PASSWORD environment variable is required/
      );
    });
  });
});


describe('Seed target URL port validation', () => {
  const base = {
    allowSeed: true,
    nodeEnv: 'development',
    remoteDev: false,
    remoteHosts: '',
    serviceKey: 'test-key',
    testPassword: 'test-password',
  };

  it('rejects port 0', () => {
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'http://127.0.0.1:0' }),
      /must not use port 0/,
    );
  });

  it('rejects zero-padded port 000', () => {
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'http://127.0.0.1:000' }),
      /must not use port 0/,
    );
  });

  it('rejects explicit ambiguous HTTP default port 80', () => {
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'http://127.0.0.1:80' }),
      /ambiguous default port/,
    );
  });

  it('rejects explicit ambiguous HTTPS default port 443', () => {
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'https://localhost:443' }),
      /ambiguous default port/,
    );
  });

  it('rejects zero-padded default port', () => {
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'https://localhost:0443' }),
      /ambiguous default port/,
    );
  });

  it('rejects out-of-range and non-numeric ports', () => {
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'http://127.0.0.1:65536' }),
      /Invalid SUPABASE_URL/,
    );
    assert.throws(
      () => validateSeedTarget({ ...base, url: 'http://127.0.0.1:abc' }),
      /Invalid SUPABASE_URL/,
    );
  });

  it('accepts a non-default explicit port', () => {
    const result = validateSeedTarget({ ...base, url: 'http://127.0.0.1:54321' });
    assert.equal(result.hostname, '127.0.0.1');
    assert.equal(result.isLocal, true);
  });
});

describe('dev-local launcher validation', () => {
  const validEnv = {
    NODE_ENV: 'development',
    SUPABASE_REMOTE_URL: 'https://example.supabase.co',
    SUPABASE_JWT_SECRET: 'jwt-secret',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    TEST_USER_PASSWORD: 'test-password',
  };

  it('accepts a complete non-production environment', () => {
    assert.doesNotThrow(() => validateLauncherEnvironment(validEnv));
  });

  it('rejects NODE_ENV=production and prod', () => {
    assert.throws(
      () => validateLauncherEnvironment({ ...validEnv, NODE_ENV: 'production' }),
      /refuses to run with NODE_ENV=production/,
    );
    assert.throws(
      () => validateLauncherEnvironment({ ...validEnv, NODE_ENV: 'prod' }),
      /refuses to run with NODE_ENV=production/,
    );
  });

  it('requires remote URL, JWT secret, service key and test password', () => {
    assert.throws(
      () => validateLauncherEnvironment({ ...validEnv, SUPABASE_REMOTE_URL: '' }),
      /SUPABASE_REMOTE_URL is missing/,
    );
    assert.throws(
      () => validateLauncherEnvironment({ ...validEnv, SUPABASE_JWT_SECRET: '' }),
      /SUPABASE_JWT_SECRET is missing/,
    );
    assert.throws(
      () => validateLauncherEnvironment({ ...validEnv, TEST_USER_PASSWORD: '' }),
      /TEST_USER_PASSWORD must be set/,
    );
    assert.throws(
      () => validateLauncherEnvironment({ ...validEnv, SUPABASE_SERVICE_ROLE_KEY: '' }),
      /SUPABASE_SERVICE_ROLE_KEY is required/,
    );
  });

  it('buildSeedEnvironment forces the exact local loopback target and explicit opt-in', () => {
    const env = buildSeedEnvironment(
      {
        ...validEnv,
        SUPABASE_URL: 'https://example.supabase.co',
        ALLOW_SEED: 'false',
      },
      'test-password',
    );
    assert.equal(env.SUPABASE_URL, 'http://127.0.0.1:54321');
    assert.equal(env.ALLOW_SEED, 'true');
    assert.equal(env.TEST_USER_PASSWORD, 'test-password');
  });

  it('buildSeedEnvironment rejects production and missing secrets', () => {
    assert.throws(
      () => buildSeedEnvironment({ ...validEnv, NODE_ENV: 'production' }, 'test-password'),
      /NODE_ENV is set to production/,
    );
    assert.throws(
      () => buildSeedEnvironment(validEnv, ''),
      /TEST_USER_PASSWORD environment variable is required/,
    );
  });
});

describe('dev-local migration planning', () => {
  const files = [
    '0001_a.sql',
    '0002_b.sql',
    '0003_c.sql',
    '0004_d.sql',
  ];

  it('plans all migrations on a fresh database', () => {
    assert.deepEqual(planMigrations(files, [], {}), {
      baseline: [],
      pending: files,
    });
  });

  it('plans no migrations when all are already recorded', () => {
    assert.deepEqual(planMigrations(files, files, {}), {
      baseline: [],
      pending: [],
    });
  });

  it('plans only unrecorded migrations for incremental upgrades', () => {
    assert.deepEqual(planMigrations(files, files.slice(0, 2), {}), {
      baseline: [],
      pending: files.slice(2),
    });
  });

  it('baselines a contiguous legacy schema and applies the rest', () => {
    assert.deepEqual(
      planMigrations(files, [], {
        '0001_a.sql': true,
        '0002_b.sql': true,
        '0003_c.sql': false,
        '0004_d.sql': false,
      }),
      { baseline: files.slice(0, 2), pending: files.slice(2) },
    );
  });

  it('rejects non-contiguous legacy state instead of guessing', () => {
    assert.throws(
      () =>
        planMigrations(files, [], {
          '0001_a.sql': true,
          '0002_b.sql': false,
          '0003_c.sql': true,
          '0004_d.sql': false,
        }),
      /Inconsistent legacy migration state/,
    );
    assert.throws(
      () =>
        planMigrations(files, [], {
          '0001_a.sql': false,
          '0002_b.sql': true,
          '0003_c.sql': false,
          '0004_d.sql': false,
        }),
      /Inconsistent legacy migration state/,
    );
  });
});
