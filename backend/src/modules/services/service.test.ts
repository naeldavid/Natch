import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Test-controlled mock variables
let mockCategoryResult: { data: any; error: any } | null = null;
let mockProviderResult: { data: any; error: any } | null = null;

// Mock Supabase client with table-aware mocking
const mockSupabase = {
  from: vi.fn((tableName: string) => {
    const base = {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: null })),
        })),
      })),
      insert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: { id: 'service_123' }, error: null })),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
      delete: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ error: null })),
      })),
    };

    if (tableName === 'provider_profiles') {
      const result = mockProviderResult ?? {
        data: { id: 'provider_123', verification_status: 'verified' },
        error: null,
      };
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve(result)),
        })),
      }));
    }

    if (tableName === 'categories') {
      const result = mockCategoryResult ?? {
        data: { id: 'cat_123' },
        error: null,
      };
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve(result)),
          })),
        })),
      }));
    }

    if (tableName === 'services') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({
            data: {
              id: 'service_123',
              provider_id: 'provider_123',
              category_id: 'cat_123',
              title_fr: 'Test Service',
              description_fr: 'Un service de test',
              pricing_model: 'fixed',
              base_price_xof: 50000,
              is_active: true,
              provider: {
                id: 'provider_123',
                business_name: 'Test Business',
                verification_status: 'verified',
                average_rating: 0,
                total_reviews: 0,
                total_completed_bookings: 0,
              },
              category: { id: 'cat_123', name_fr: 'Test Category', slug: 'test-category' },
              images: [],
              options: [],
              locations: [],
              availability: { weeklySchedule: [], unavailableDates: [] },
              reviewsSummary: { averageRating: 0, total: 0, distribution: { five: 0, four: 0, three: 0, two: 0, one: 0 } },
            },
            error: null,
          })),
        })),
      }));
    }

    if (tableName === 'service_reviews') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      }));
    }

    if (tableName === 'reviews') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      }));
    }

    return base;
  }),
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabase),
  createSupabaseClient: vi.fn(() => mockSupabase),
}));

describe('Services Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCategoryResult = null;
    mockProviderResult = null;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createService', () => {
    it('should create a service for a verified provider', async () => {
      const { createService } = await import('./service.js');
      const result = await createService('provider_123', 'token', {
        categoryId: 'cat_123',
        titleFr: 'Test Service',
        descriptionFr: 'Un service de test',
        pricingModel: 'fixed',
        basePriceXof: 50000,
      });

      expect(result.id).toBe('service_123');
      expect(result.titleFr).toBe('Test Service');
    });

    it('should throw NotFoundError when provider profile does not exist', async () => {
      mockProviderResult = { data: null, error: null };

      const { createService } = await import('./service.js');
      await expect(createService('nonexistent', 'token', {
        categoryId: 'cat_123',
        titleFr: 'Test',
        descriptionFr: 'Desc',
        pricingModel: 'fixed',
        basePriceXof: 10000,
      })).rejects.toThrow('Provider profile');
    });

    it('should throw AuthorizationError when provider is not verified', async () => {
      mockProviderResult = {
        data: { id: 'provider_123', verification_status: 'unverified' },
        error: null,
      };

      const { createService } = await import('./service.js');
      await expect(createService('provider_123', 'token', {
        categoryId: 'cat_123',
        titleFr: 'Test',
        descriptionFr: 'Desc',
        pricingModel: 'fixed',
        basePriceXof: 10000,
      })).rejects.toThrow('verified');
    });

    it('should throw ValidationError for invalid category', async () => {
      mockCategoryResult = { data: null, error: null };

      const { createService } = await import('./service.js');
      await expect(createService('provider_123', 'token', {
        categoryId: 'invalid_cat',
        titleFr: 'Test',
        descriptionFr: 'Desc',
        pricingModel: 'fixed',
        basePriceXof: 10000,
      })).rejects.toThrow('Invalid or inactive category');
    });
  });
});
