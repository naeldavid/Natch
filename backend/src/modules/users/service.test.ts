import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Mock Supabase client
const mockSupabase = {
  from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: null, error: null })),
      })),
    })),
    insert: vi.fn(() => ({
      select: vi.fn(() => ({
        single: vi.fn(() => Promise.resolve({ data: { id: 'address_123' }, error: null })),
      })),
    })),
    update: vi.fn(() => ({
      eq: vi.fn(() => Promise.resolve({ error: null })),
    })),
    delete: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
    })),
  })),
  auth: {
    admin: {
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabase),
  createSupabaseClient: vi.fn(() => mockSupabase),
}));

describe('Users Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getProfile', () => {
    it('should return user profile with nested data', async () => {
      // Override mock to return user data
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: { id: 'user_123', email: 'test@example.com', role: 'customer' }, error: null })),
          })),
        })),
      } as any);

      const { getProfile } = await import('./service.js');
      const result = await getProfile('user_123', 'token');

      expect(result.id).toBe('user_123');
      expect(result.email).toBe('test@example.com');
    });

    it('should throw NotFoundError when user does not exist', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST116' } })),
          })),
        })),
      } as any);

      const { getProfile } = await import('./service.js');
      await expect(getProfile('nonexistent', 'token')).rejects.toThrow('User');
    });
  });

  describe('updateProfile', () => {
    it('should update user profile fields', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: { id: 'profile_123' }, error: null })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve({ data: { id: 'profile_123', first_name: 'John' }, error: null })),
            })),
          })),
        })),
      } as any);

      const { updateProfile } = await import('./service.js');
      const result = await updateProfile('user_123', 'token', { firstName: 'John' });

      expect(result.first_name).toBe('John');
    });

    it('should throw ValidationError when no fields to update', async () => {
      const { updateProfile } = await import('./service.js');
      await expect(updateProfile('user_123', 'token', {})).rejects.toThrow(
        'No fields to update'
      );
    });
  });

  describe('deleteAccount', () => {
    it('should soft delete user account', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ error: null })),
        })),
      } as any);

      const { deleteAccount } = await import('./service.js');
      await expect(deleteAccount('user_123', 'token')).resolves.toBeUndefined();
    });
  });

  describe('getAddresses', () => {
    it('should return list of addresses', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              order: vi.fn(() => Promise.resolve({ data: [{ id: 'addr_1' }], error: null })),
            })),
          })),
        })),
      } as any);

      const { getAddresses } = await import('./service.js');
      const result = await getAddresses('user_123', 'token');

      expect(result).toHaveLength(1);
    });
  });

  describe('createAddress', () => {
    it('should create a new address', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        update: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ error: null })),
        })),
        insert: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: { id: 'addr_123' }, error: null })),
          })),
        })),
      } as any);

      const { createAddress } = await import('./service.js');
      const result = await createAddress('user_123', 'token', {
        addressLine1: '123 Rue de Paris',
        city: 'Dakar',
        country: 'SN',
      });

      expect(result.id).toBe('addr_123');
    });
  });

  describe('updateAddress', () => {
    it('should update existing address', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve({ data: { id: 'addr_123' }, error: null })),
            })),
          })),
        })),
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve({ data: { id: 'addr_123' }, error: null })),
            })),
          })),
        })),
      } as any);

      const { updateAddress } = await import('./service.js');
      const result = await updateAddress('user_123', 'addr_123', 'token', {
        city: 'Thies',
      });

      expect(result.id).toBe('addr_123');
    });

    it('should throw NotFoundError for non-existent address', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve({ data: null, error: null })),
            })),
          })),
        })),
      } as any);

      const { updateAddress } = await import('./service.js');
      await expect(updateAddress('user_123', 'nonexistent', 'token', { city: 'Thies' })).rejects.toThrow(
        'Address'
      );
    });
  });

  describe('deleteAddress', () => {
    it('should delete address', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        delete: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => Promise.resolve({ error: null })),
          })),
        })),
      } as any);

      const { deleteAddress } = await import('./service.js');
      await expect(deleteAddress('user_123', 'addr_123', 'token')).resolves.toBeUndefined();
    });
  });
});
