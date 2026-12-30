
// Seed script safety tests
// Run with: node --test backend/scripts/seed-test-users.test.mjs

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { validateSeedEnvironment, protectExistingUser } from './seed-test-users.mjs';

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

  it('should reject execution for non-local Supabase URLs', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://production-project.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    
    await assert.rejects(
      validateSeedEnvironment(),
      /does not appear to be a local\/development instance/
    );
  });

  it('should allow local Supabase URLs', async () => {
    process.env.ALLOW_SEED = 'true';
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
    })
  it('should allow *.dev.supabase.co URLs', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-project.dev.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    
    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should allow *.local.supabase.co URLs', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-project.local.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    
    await assert.doesNotReject(validateSeedEnvironment());
  });

  it('should block *.supabase.co without dev/local prefix', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://my-project.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    
    await assert.rejects(
      validateSeedEnvironment(),
      /does not appear to be a local\/development instance/
    );
  });

  it('should block staging.supabase.co', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://staging.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    
    await assert.rejects(
      validateSeedEnvironment(),
      /does not appear to be a local\/development instance/
    );
  });

  it('should block production.supabase.co', async () => {
    process.env.ALLOW_SEED = 'true';
    process.env.NODE_ENV = 'development';
    process.env.SUPABASE_URL = 'https://production.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
    process.env.TEST_USER_PASSWORD = 'test-password';
    
    await assert.rejects(
      validateSeedEnvironment(),
      /does not appear to be a local\/development instance/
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

  it('should reject NODE_ENV=prod', async () => {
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

;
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
});
