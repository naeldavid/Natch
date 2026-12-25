import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Helper to create a chainable mock object
function createChainableMock(finalResult: any) {
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(finalResult)),
    order: vi.fn(() => chain),
    range: vi.fn(() => Promise.resolve({
      data: Array.isArray(finalResult.data) ? finalResult.data : [finalResult.data],
      error: null,
      count: 1,
    })),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    or: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    neq: vi.fn(() => chain),
    then: vi.fn((resolve) => resolve(finalResult)),
  };
  return chain;
}

// Test-controlled mock variables
let mockProviderResult: { data: any; error: any } | null = null;
let mockBookingResult: { data: any; error: any } | null = null;
let mockUserResult: { data: any; error: any } | null = null;

// Mock Supabase client
const mockSupabase = {
  from: vi.fn((tableName: string) => {
    const base = {
      select: vi.fn(() => createChainableMock({ data: null, error: null })),
      insert: vi.fn(() => createChainableMock({ data: null, error: null })),
      update: vi.fn(() => createChainableMock({ error: null })),
      delete: vi.fn(() => createChainableMock({ error: null })),
    };

    if (tableName === 'users') {
      const result = mockUserResult ?? {
        data: {
          id: 'user_123',
          email: 'provider@example.com',
          role: 'provider',
          created_at: new Date().toISOString(),
        },
        error: null,
      };
      base.select = vi.fn(() => createChainableMock(result));
    }

    if (tableName === 'provider_profiles') {
      const result = mockProviderResult ?? {
        data: {
          id: 'provider_123',
          user_id: 'user_123',
          business_name: 'Test Business',
          verification_status: 'unverified',
          is_available: true,
          average_rating: 0,
          total_reviews: 0,
          total_completed_bookings: 0,
        },
        error: null,
      };
      base.select = vi.fn(() => createChainableMock(result));
      base.update = vi.fn(() => createChainableMock({ error: null }));
    }

    if (tableName === 'bookings') {
      const result = mockBookingResult ?? {
        data: {
          id: 'booking_123',
          booking_number: 'BK-001',
          customer_id: 'customer_123',
          provider_id: 'provider_123',
          service_id: 'service_123',
          status: 'completed',
          total_amount_xof: 50000,
          commission_amount_xof: 5000,
          platform_amount_xof: 5000,
          provider_amount_xof: 45000,
          scheduled_start_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        },
        error: null,
      };
      base.select = vi.fn(() => createChainableMock(result));
    }

    if (tableName === 'payments') {
      base.select = vi.fn(() => createChainableMock({ data: [], error: null }));
    }

    return base;
  }),
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabase),
  createSupabaseClient: vi.fn(() => mockSupabase),
}));

describe('Admin Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockProviderResult = null;
    mockBookingResult = null;
    mockUserResult = null;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getProviders', () => {
    it('should return paginated providers', async () => {
      const { getProviders } = await import('./service.js');
      const result = await getProviders('token', {
        page: 1,
        limit: 20,
        verificationStatus: undefined,
      });

      expect(result.providers).toBeDefined();
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });

    it('should filter providers by verification status', async () => {
      const { getProviders } = await import('./service.js');
      const result = await getProviders('token', {
        page: 1,
        limit: 20,
        verificationStatus: 'verified',
      });

      expect(result.providers).toBeDefined();
    });
  });

  describe('updateProviderVerification', () => {
    it('should verify a provider', async () => {
      const { updateProviderVerification } = await import('./service.js');
      await expect(updateProviderVerification('user_123', 'token', {
        verificationStatus: 'verified',
      })).resolves.toBeUndefined();
    });

    it('should suspend a provider with reason', async () => {
      const { updateProviderVerification } = await import('./service.js');
      await expect(updateProviderVerification('user_123', 'token', {
        verificationStatus: 'suspended',
        rejectionReason: 'Fraudulent activity',
      })).resolves.toBeUndefined();
    });

    it('should throw NotFoundError when provider does not exist', async () => {
      mockProviderResult = { data: null, error: null };

      const { updateProviderVerification } = await import('./service.js');
      await expect(updateProviderVerification('nonexistent', 'token', {
        verificationStatus: 'verified',
      })).rejects.toThrow('Provider profile');
    });
  });

  describe('getBookingsOverview', () => {
    it('should return paginated bookings', async () => {
      const { getBookingsOverview } = await import('./service.js');
      const result = await getBookingsOverview('token', {
        page: 1,
        limit: 20,
      });

      expect(result.bookings).toBeDefined();
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });

    it('should filter bookings by status', async () => {
      const { getBookingsOverview } = await import('./service.js');
      const result = await getBookingsOverview('token', {
        page: 1,
        limit: 20,
        status: 'completed',
      });

      expect(result.bookings).toBeDefined();
    });
  });

  describe('getFinancialReport', () => {
    it('should return financial report for a period', async () => {
      const { getFinancialReport } = await import('./service.js');
      const result = await getFinancialReport(
        'token',
        '2026-01-01T00:00:00Z',
        '2026-12-31T23:59:59Z'
      );

      expect(result.totalRevenueXof).toBeDefined();
      expect(result.totalCommissionXof).toBeDefined();
      expect(result.totalPayoutsXof).toBeDefined();
      expect(result.bookingCount).toBeDefined();
    });
  });

  describe('updatePlatformConfig', () => {
    it('should update platform configuration', async () => {
      const { updatePlatformConfig } = await import('./service.js');
      await expect(updatePlatformConfig('token', {
        globalCommissionRate: 15,
        minPayoutAmountXof: 2000,
      })).resolves.toBeUndefined();
    });

    it('should throw ValidationError for invalid commission rate', async () => {
      const { updatePlatformConfig } = await import('./service.js');
      await expect(updatePlatformConfig('token', {
        globalCommissionRate: 150,
      })).rejects.toThrow('between 0 and 100');
    });
  });

  describe('suspendAccount', () => {
    it('should suspend a user account', async () => {
      const { suspendAccount } = await import('./service.js');
      await expect(suspendAccount('user_123', 'token', 'Terms violation')).resolves.toBeUndefined();
    });

    it('should throw NotFoundError when user does not exist', async () => {
      mockUserResult = { data: null, error: null };

      const { suspendAccount } = await import('./service.js');
      await expect(suspendAccount('nonexistent', 'token', 'Reason')).rejects.toThrow(
        'User'
      );
    });
  });

  describe('reactivateAccount', () => {
    it('should reactivate a user account', async () => {
      const { reactivateAccount } = await import('./service.js');
      await expect(reactivateAccount('user_123', 'token')).resolves.toBeUndefined();
    });
  });
});
