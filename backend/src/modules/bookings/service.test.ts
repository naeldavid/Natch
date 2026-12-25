import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Test-controlled mock variables
let mockServiceResult: { data: any; error: any } | null = null;
let mockServiceActive: boolean | null = null;

// Mock Supabase client with table-aware mocking
const mockSupabase = {
  from: vi.fn((tableName: string) => {
    const base = {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST116' } })),
          in: vi.fn(() => ({
            lte: vi.fn(() => ({
              gte: vi.fn(() => Promise.resolve({ data: [], error: null })),
            })),
          })),
        })),
        order: vi.fn(() => ({
          order: vi.fn(() => Promise.resolve({ data: [], error: null })),
        })),
      })),
      insert: vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: null })),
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
    };

    // Table-specific overrides
    if (tableName === 'bookings') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: null, error: { code: 'PGRST116' } })),
          in: vi.fn(() => ({
            lte: vi.fn(() => ({
              gte: vi.fn(() => Promise.resolve({ data: [], error: null })),
            })),
          })),
        })),
        in: vi.fn(() => ({
          lte: vi.fn(() => ({
            gte: vi.fn(() => Promise.resolve({ data: [], error: null })),
          })),
        })),
      }));
      base.insert = vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({
            data: { id: 'booking_123', booking_number: 'BK-001' },
            error: null,
          })),
        })),
      }));
    }

    if (tableName === 'services') {
      const isActive = mockServiceActive ?? true;
      const result = mockServiceResult ?? {
        data: {
          id: 'service_123',
          provider_id: 'provider_123',
          title_fr: 'Test Service',
          is_active: isActive,
          base_price_xof: 50000,
          estimated_duration_minutes: 60,
          provider: {
            id: 'provider_123',
            business_name: 'Test Business',
            verification_status: 'verified',
            is_available: true,
          },
          options: [],
          locations: [],
        },
        error: null,
      };
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve(result)),
        })),
      }));
    }

    if (tableName === 'provider_availability') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              lte: vi.fn(() => ({
                gte: vi.fn(() => Promise.resolve({ data: [{ id: 'avail_1' }], error: null })),
              })),
            })),
          })),
        })),
      }));
    }

    if (tableName === 'provider_unavailable_dates') {
      base.select = vi.fn(() => ({
        eq: vi.fn(() => ({
          lte: vi.fn(() => ({
            gte: vi.fn(() => Promise.resolve({ data: [], error: null })),
          })),
        })),
      }));
    }

    if (tableName === 'booking_addresses') {
      base.insert = vi.fn(() => ({
        select: vi.fn(() => ({
          single: vi.fn(() => Promise.resolve({ data: { id: 'addr_123' }, error: null })),
        })),
      }));
    }

    return base;
  }),
  auth: {
    getUser: vi.fn(async () => ({
      data: { user: { id: 'user_123', email: 'test@example.com' } },
      error: null,
    })),
  },
};

vi.mock('../../shared/supabase.js', () => ({
  getSupabaseAdmin: vi.fn(() => mockSupabase),
  createSupabaseClient: vi.fn(() => mockSupabase),
}));

describe('Bookings Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockServiceResult = null;
    mockServiceActive = null;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createBooking', () => {
    it('should create a booking successfully with idempotency', async () => {
      const { createBooking } = await import('./service.js');
      const result = await createBooking('customer_123', 'token', {
        serviceId: 'service_123',
        scheduledStartAt: '2026-12-25T10:00:00Z',
        selectedOptions: [],
        idempotencyKey: 'idem_key_123',
      });

      expect(result.booking.id).toBe('booking_123');
    });

    it('should throw ConflictError for duplicate idempotency key', async () => {
      // Override bookings table to return existing booking for idempotency check
      vi.mocked(mockSupabase.from).mockImplementationOnce((tableName: string) => {
        if (tableName === 'bookings') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({
                  data: { id: 'existing_booking' },
                  error: null,
                })),
              })),
            })),
          } as any;
        }
        return mockSupabase.from(tableName);
      });

      const { createBooking } = await import('./service.js');
      await expect(createBooking('customer_123', 'token', {
        serviceId: 'service_123',
        scheduledStartAt: '2026-12-25T10:00:00Z',
        selectedOptions: [],
        idempotencyKey: 'duplicate_key',
      })).rejects.toThrow('already exists');
    });

    it('should throw NotFoundError when service does not exist', async () => {
      mockServiceResult = { data: null, error: null };

      const { createBooking } = await import('./service.js');
      await expect(createBooking('customer_123', 'token', {
        serviceId: 'nonexistent_service',
        scheduledStartAt: '2026-12-25T10:00:00Z',
        selectedOptions: [],
        idempotencyKey: 'idem_key_456',
      })).rejects.toThrow('Service');
    });

    it('should throw ValidationError when service is not active', async () => {
      mockServiceActive = false;

      const { createBooking } = await import('./service.js');
      await expect(createBooking('customer_123', 'token', {
        serviceId: 'service_123',
        scheduledStartAt: '2026-12-25T10:00:00Z',
        selectedOptions: [],
        idempotencyKey: 'idem_key_789',
      })).rejects.toThrow('not available');
    });
  });

  describe('idempotency', () => {
    it('should prevent duplicate bookings with same idempotency key', async () => {
      vi.mocked(mockSupabase.from).mockImplementationOnce((tableName: string) => {
        if (tableName === 'bookings') {
          return {
            select: vi.fn(() => ({
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve({
                  data: { id: 'existing_booking' },
                  error: null,
                })),
              })),
            })),
          } as any;
        }
        return mockSupabase.from(tableName);
      });

      const { createBooking } = await import('./service.js');
      await expect(createBooking('customer_123', 'token', {
        serviceId: 'service_123',
        scheduledStartAt: '2026-12-25T10:00:00Z',
        selectedOptions: [],
        idempotencyKey: 'idem_duplicate',
      })).rejects.toThrow('already exists');
    });
  });
});
