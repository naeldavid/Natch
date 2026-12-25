import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Mock Supabase admin client
let mockUserRole = 'customer';

const mockSupabaseAdmin = {
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: null, error: null })),
      })),
    })),
    insert: vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: { id: 'user_123', email: 'test@example.com', role: mockUserRole, email_verified: false }, error: null })),
      })),
    })),
    update: vi.fn(() => ({
      eq: vi.fn(() => Promise.resolve({ error: null })),
    })),
  })),
  auth: {
    admin: {
      createUser: vi.fn(async () => ({
        data: { user: { id: 'user_123', email: 'test@example.com' } },
        error: null,
      })),
      deleteUser: vi.fn(async () => ({ error: null })),
      generateLink: vi.fn(async () => ({ data: {}, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    signInWithPassword: vi.fn(async () => ({
      data: {
        session: {
          access_token: 'access_token_123',
          refresh_token: 'refresh_token_123',
          expires_in: 3600,
        },
        user: { id: 'user_123', email: 'test@example.com' },
      },
      error: null,
    })),
    signInWithIdToken: vi.fn(async () => ({
      data: {
        session: {
          access_token: 'access_token_123',
          refresh_token: 'refresh_token_123',
          expires_in: 3600,
        },
        user: { id: 'user_123', email: 'test@example.com', user_metadata: {} },
      },
      error: null,
    })),
    refreshSession: vi.fn(async () => ({
      data: {
        session: {
          access_token: 'access_token_123',
          expires_in: 3600,
        },
      },
      error: null,
    })),
    verifyOtp: vi.fn(async () => ({ error: null })),
    getUser: vi.fn(async () => ({
      data: { user: { id: 'user_123', email: 'test@example.com' } },
      error: null,
    })),
    updateUser: vi.fn(async () => ({ error: null })),
  },
};

// Mock Supabase client
const mockSupabaseClient = {
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: { id: 'user_123', email: 'test@example.com', role: 'customer', email_verified: true } })),
      })),
    })),
    update: vi.fn(() => ({
      eq: vi.fn(() => Promise.resolve({ error: null })),
    })),
  })),
  auth: {
    getUser: vi.fn(async () => ({
      data: { user: { id: 'user_123', email: 'test@example.com' } },
      error: null,
    })),
  },
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabaseAdmin),
  createSupabaseClient: vi.fn(() => mockSupabaseClient),
}));

// Mock bcrypt
vi.mock('bcryptjs', () => ({
  default: { hash: vi.fn(async () => '$2a$12$hashedpassword') },
  hash: vi.fn(async () => '$2a$12$hashedpassword'),
}));

describe('Auth Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUserRole = 'customer';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('register', () => {
    it('should register a new customer user successfully', async () => {
      const { register } = await import('./service.js');
      const result = await register({
        email: 'new@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'customer',
      });

      expect(result.user.id).toBe('user_123');
      expect(result.user.email).toBe('test@example.com');
      expect(result.user.role).toBe('customer');
      expect(result.session.accessToken).toBe('access_token_123');
    });

    it('should register a new provider user successfully', async () => {
      mockUserRole = 'provider';
      const { register } = await import('./service.js');
      const result = await register({
        email: 'provider@example.com',
        password: 'password123',
        firstName: 'Jane',
        lastName: 'Provider',
        role: 'provider',
      });

      expect(result.user.role).toBe('provider');
    });

    it('should throw ConflictError for existing email', async () => {
      // Override mock to return existing user
      vi.mocked(mockSupabaseAdmin.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: { id: 'existing' }, error: null })),
          })),
        })),
      } as any);

      const { register } = await import('./service.js');
      await expect(register({
        email: 'existing@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'customer',
      })).rejects.toThrow('already exists');
    });
  });

  describe('login', () => {
    it('should login successfully with valid credentials', async () => {
      // Mock user profile lookup
      vi.mocked(mockSupabaseAdmin.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: { id: 'user_123', email: 'test@example.com', role: 'customer', email_verified: true },
              error: null,
            })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ error: null })),
        })),
      } as any);

      const { login } = await import('./service.js');
      const result = await login('test@example.com', 'password123');

      expect(result.user.id).toBe('user_123');
      expect(result.session.accessToken).toBe('access_token_123');
    });

    it('should throw AuthenticationError for invalid credentials', async () => {
      vi.mocked(mockSupabaseAdmin.auth.signInWithPassword).mockResolvedValueOnce({
        data: { session: null, user: null },
        error: new Error('Invalid login credentials'),
      } as any);

      const { login } = await import('./service.js');
      await expect(login('test@example.com', 'wrongpassword')).rejects.toThrow(
        'Invalid email or password'
      );
    });
  });

  describe('signInWithApple', () => {
    it('should sign in with Apple successfully', async () => {
      const { signInWithApple } = await import('./service.js');
      const result = await signInWithApple('apple_identity_token_123');

      expect(result.user.id).toBe('user_123');
      expect(result.session.accessToken).toBe('access_token_123');
    });

    it('should throw AuthenticationError for invalid Apple token', async () => {
      vi.mocked(mockSupabaseAdmin.auth.signInWithIdToken).mockResolvedValueOnce({
        data: { session: null, user: null },
        error: new Error('Invalid identity token'),
      } as any);

      const { signInWithApple } = await import('./service.js');
      await expect(signInWithApple('invalid_token')).rejects.toThrow('Apple sign in failed');
    });
  });

  describe('requestPasswordReset', () => {
    it('should handle password reset request without revealing email existence', async () => {
      const { requestPasswordReset } = await import('./service.js');
      await expect(requestPasswordReset('test@example.com')).resolves.toBeUndefined();
    });
  });

  describe('confirmPasswordReset', () => {
    it('should confirm password reset with valid token', async () => {
      const { confirmPasswordReset } = await import('./service.js');
      await expect(confirmPasswordReset('valid_token', 'newpassword123')).resolves.toBeUndefined();
    });
  });

  describe('verifyEmail', () => {
    it('should verify email with valid token', async () => {
      const { verifyEmail } = await import('./service.js');
      await expect(verifyEmail('valid_token')).resolves.toBeUndefined();
    });
  });

  describe('verifyPhone', () => {
    it('should verify phone with valid code', async () => {
      const { verifyPhone } = await import('./service.js');
      await expect(verifyPhone('+221771234567', '123456')).resolves.toBeUndefined();
    });
  });

  describe('getCurrentUser', () => {
    it('should get current user profile', async () => {
      const { getCurrentUser } = await import('./service.js');
      const result = await getCurrentUser('access_token_123');

      expect(result.id).toBe('user_123');
      expect(result.email).toBe('test@example.com');
    });
  });
});
