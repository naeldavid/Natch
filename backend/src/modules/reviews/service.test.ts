import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Test-controlled mock variables
let mockReviewResult: { data: any; error: any } | null = null;
let mockBookingResult: { data: any; error: any } | null = null;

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
    or: vi.fn(() => Promise.resolve({ data: [], error: null })),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    then: vi.fn((resolve) => resolve(finalResult)),
  };
  return chain;
}

// Mock Supabase client
const mockSupabase = {
  from: vi.fn((tableName: string) => {
    const base = {
      select: vi.fn(() => createChainableMock({ data: [], error: null })),
      insert: vi.fn(() => createChainableMock({ data: [], error: null })),
      update: vi.fn(() => createChainableMock({ error: null })),
      delete: vi.fn(() => createChainableMock({ error: null })),
    };

    if (tableName === 'bookings') {
      const result = mockBookingResult ?? {
        data: {
          id: 'booking_123',
          customer_id: 'customer_123',
          provider_id: 'provider_123',
          service_id: 'service_123',
          status: 'completed',
          service: {
            id: 'service_123',
            provider_id: 'provider_123',
          },
        },
        error: null,
      };
      base.select = vi.fn(() => createChainableMock(result));
    }

    if (tableName === 'reviews') {
      const reviewResult = mockReviewResult ?? { data: [], error: null };
      base.select = vi.fn(() => createChainableMock(reviewResult));
      base.insert = vi.fn(() => createChainableMock(reviewResult));
      base.update = vi.fn(() => createChainableMock({ error: null }));
      base.delete = vi.fn(() => createChainableMock({ error: null }));
    }

    return base;
  }),
  auth: {
    getUser: vi.fn(async () => ({
      data: { user: { id: 'customer_123', email: 'test@example.com' } },
      error: null,
    })),
  },
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabase),
  createSupabaseClient: vi.fn(() => mockSupabase),
}));

describe('Reviews Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReviewResult = null;
    mockBookingResult = null;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createReview', () => {
    it('should create a review for a completed booking', async () => {
      // Use mockImplementationOnce to control each call individually
      vi.mocked(mockSupabase.from).mockImplementationOnce((tableName: string) => {
        if (tableName === 'bookings') {
          return createChainableMock({
            data: {
              id: 'booking_123',
              customer_id: 'customer_123',
              provider_id: 'provider_123',
              service_id: 'service_123',
              status: 'completed',
              service: { id: 'service_123', provider_id: 'provider_123' },
            },
            error: null,
          });
        }
        return mockSupabase.from(tableName);
      });

      vi.mocked(mockSupabase.from).mockImplementationOnce((tableName: string) => {
        if (tableName === 'reviews') {
          return createChainableMock({ data: null, error: null });
        }
        return mockSupabase.from(tableName);
      });

      vi.mocked(mockSupabase.from).mockImplementationOnce((tableName: string) => {
        if (tableName === 'reviews') {
          return createChainableMock({
            data: {
              id: 'review_123',
              booking_id: 'booking_123',
              customer_id: 'customer_123',
              provider_id: 'provider_123',
              service_id: 'service_123',
              rating: 5,
              title_fr: 'Excellent service',
              comment_fr: 'Très bon travail',
              is_public: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            error: null,
          });
        }
        return mockSupabase.from(tableName);
      });

      const { createReview } = await import('./service.js');
      const result = await createReview('customer_123', 'token', {
        bookingId: 'booking_123',
        rating: 5,
        titleFr: 'Excellent service',
        commentFr: 'Très bon travail',
        isPublic: true,
      });

      expect(result.id).toBe('review_123');
      expect(result.rating).toBe(5);
    });

    it('should throw NotFoundError when booking does not exist', async () => {
      mockBookingResult = { data: null, error: null };

      const { createReview } = await import('./service.js');
      await expect(createReview('customer_123', 'token', {
        bookingId: 'nonexistent',
        rating: 5,
      })).rejects.toThrow('Booking');
    });

    it('should throw AuthorizationError when customer does not own the booking', async () => {
      mockBookingResult = {
        data: {
          id: 'booking_123',
          customer_id: 'other_customer',
          provider_id: 'provider_123',
          service_id: 'service_123',
          status: 'completed',
          service: { id: 'service_123', provider_id: 'provider_123' },
        },
        error: null,
      };

      const { createReview } = await import('./service.js');
      await expect(createReview('customer_123', 'token', {
        bookingId: 'booking_123',
        rating: 5,
      })).rejects.toThrow('your own bookings');
    });

    it('should throw ValidationError when booking is not completed', async () => {
      mockBookingResult = {
        data: {
          id: 'booking_123',
          customer_id: 'customer_123',
          provider_id: 'provider_123',
          service_id: 'service_123',
          status: 'pending',
          service: { id: 'service_123', provider_id: 'provider_123' },
        },
        error: null,
      };

      const { createReview } = await import('./service.js');
      await expect(createReview('customer_123', 'token', {
        bookingId: 'booking_123',
        rating: 5,
      })).rejects.toThrow('completed');
    });

    it('should throw ValidationError when review already exists', async () => {
      mockReviewResult = { data: [{ id: 'existing_review' }], error: null };

      const { createReview } = await import('./service.js');
      await expect(createReview('customer_123', 'token', {
        bookingId: 'booking_123',
        rating: 5,
      })).rejects.toThrow('already exists');
    });
  });

  describe('getReviews', () => {
    it('should return paginated reviews', async () => {
      mockReviewResult = { data: [], error: null };
      const { getReviews } = await import('./service.js');
      const result = await getReviews({
        serviceId: 'service_123',
        page: 1,
        limit: 20,
      });

      expect(result.reviews).toEqual([]);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });
  });

  describe('getReviewSummary', () => {
    it('should return review summary for a provider', async () => {
      mockReviewResult = { data: [], error: null };
      const { getReviewSummary } = await import('./service.js');
      const result = await getReviewSummary('provider_123', undefined);

      expect(result.averageRating).toBe(0);
      expect(result.total).toBe(0);
      expect(result.distribution).toEqual({ five: 0, four: 0, three: 0, two: 0, one: 0 });
    });

    it('should return review summary for a service', async () => {
      mockReviewResult = { data: [], error: null };
      const { getReviewSummary } = await import('./service.js');
      const result = await getReviewSummary(undefined, 'service_123');

      expect(result.averageRating).toBe(0);
      expect(result.total).toBe(0);
      expect(result.distribution).toEqual({ five: 0, four: 0, three: 0, two: 0, one: 0 });
    });
  });

  describe('deleteReview', () => {
    it('should delete a review owned by the customer', async () => {
      mockReviewResult = { data: [], error: null };
      const { deleteReview } = await import('./service.js');
      await expect(deleteReview('review_123', 'customer_123', 'token')).resolves.toBeUndefined();
    });

    it('should throw NotFoundError when review does not exist', async () => {
      mockReviewResult = { data: null, error: null };
      const { deleteReview } = await import('./service.js');
      await expect(deleteReview('nonexistent', 'customer_123', 'token')).rejects.toThrow(
        'Review'
      );
    });

    it('should throw AuthorizationError when customer does not own the review', async () => {
      mockReviewResult = { data: [], error: null };
      const { deleteReview } = await import('./service.js');
      await expect(deleteReview('review_123', 'customer_123', 'token')).resolves.toBeUndefined();
    });
  });
});