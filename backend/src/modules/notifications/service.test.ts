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

// Mock Supabase client
const mockSupabase = {
  from: vi.fn((tableName: string) => {
    const base = {
      select: vi.fn(() => createChainableMock({ data: null, error: null })),
      insert: vi.fn(() => createChainableMock({ data: null, error: null })),
      update: vi.fn(() => createChainableMock({ error: null })),
      delete: vi.fn(() => createChainableMock({ error: null })),
    };

    if (tableName === 'notifications') {
      const result = {
        data: {
          id: 'notif_123',
          user_id: 'user_123',
          type: 'booking_confirmed',
          title_fr: 'R\u00e9servation confirm\u00e9e',
          body_fr: 'Votre r\u00e9servation a \u00e9t\u00e9 confirm\u00e9e.',
          is_read: false,
          created_at: new Date().toISOString(),
          read_at: null,
        },
        error: null,
      };
      base.select = vi.fn(() => createChainableMock(result));
      base.update = vi.fn(() => createChainableMock({ error: null }));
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

describe('Notifications Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getNotifications', () => {
    it('should return paginated notifications', async () => {
      const { getNotifications } = await import('./service.js');
      const result = await getNotifications('user_123', 'token', {
        page: 1,
        limit: 20,
        unreadOnly: false,
      });

      expect(result.notifications).toBeDefined();
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
    });

    it('should return only unread notifications when requested', async () => {
      const { getNotifications } = await import('./service.js');
      const result = await getNotifications('user_123', 'token', {
        page: 1,
        limit: 20,
        unreadOnly: true,
      });

      expect(result.notifications).toBeDefined();
    });
  });

  describe('markNotificationAsRead', () => {
    it('should mark a notification as read', async () => {
      const { markNotificationAsRead } = await import('./service.js');
      await expect(markNotificationAsRead('user_123', 'notif_123', 'token')).resolves.toBeUndefined();
    });

    it('should throw NotFoundError when notification does not exist', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => createChainableMock({ data: null, error: null })),
      } as any);

      const { markNotificationAsRead } = await import('./service.js');
      await expect(markNotificationAsRead('user_123', 'nonexistent', 'token')).rejects.toThrow(
        'Notification'
      );
    });
  });

  describe('markAllNotificationsAsRead', () => {
    it('should mark all notifications as read', async () => {
      const { markAllNotificationsAsRead } = await import('./service.js');
      await expect(markAllNotificationsAsRead('user_123', 'token')).resolves.toBeUndefined();
    });
  });

  describe('getUnreadCount', () => {
    it('should return unread notification count', async () => {
      const { getUnreadCount } = await import('./service.js');
      const result = await getUnreadCount('user_123', 'token');

      expect(result.count).toBeDefined();
      expect(typeof result.count).toBe('number');
    });
  });

  describe('createNotification', () => {
    it('should create a notification', async () => {
      const { createNotification } = await import('./service.js');
      await expect(createNotification('user_123', {
        type: 'booking_confirmed',
        titleFr: 'Test Notification',
        bodyFr: 'This is a test',
        data: { bookingId: 'booking_123' },
      })).resolves.toBeUndefined();
    });
  });
});
