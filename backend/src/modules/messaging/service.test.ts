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

    if (tableName === 'conversations') {
      const result = {
        data: {
          id: 'conv_123',
          participant1_id: 'customer_123',
          participant2_id: 'provider_123',
          customer_id: 'customer_123',
          provider_id: 'provider_123',
          updated_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        },
        error: null,
      };
      base.select = vi.fn(() => createChainableMock(result));
    }

    if (tableName === 'messages') {
      const result = {
        data: {
          id: 'msg_123',
          conversation_id: 'conv_123',
          sender_id: 'customer_123',
          content: 'Hello, how can I help?',
          message_type: 'text',
          attachment_url: null,
          is_read: false,
          created_at: new Date().toISOString(),
        },
        error: null,
      };
      base.insert = vi.fn(() => createChainableMock(result));
      base.select = vi.fn(() => createChainableMock(result));
      base.update = vi.fn(() => createChainableMock({ error: null }));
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

describe('Messaging Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('sendMessage', () => {
    it('should send a message in a conversation', async () => {
      const { sendMessage } = await import('./service.js');
      const result = await sendMessage('customer_123', 'token', {
        conversationId: 'conv_123',
        content: 'Hello, how can I help?',
        messageType: 'text',
      });

      expect(result.id).toBe('msg_123');
      expect(result.content).toBe('Hello, how can I help?');
    });

    it('should throw NotFoundError when conversation does not exist', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: null })),
          })),
        })),
      } as any);

      const { sendMessage } = await import('./service.js');
      await expect(sendMessage('customer_123', 'token', {
        conversationId: 'nonexistent',
        content: 'Hello',
      })).rejects.toThrow('Conversation');
    });

    it('should throw AuthorizationError when user is not a participant', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: {
                id: 'conv_123',
                participant1_id: 'other_customer',
                participant2_id: 'provider_123',
              },
              error: null,
            })),
          })),
        })),
      } as any);

      const { sendMessage } = await import('./service.js');
      await expect(sendMessage('customer_123', 'token', {
        conversationId: 'conv_123',
        content: 'Hello',
      })).rejects.toThrow('participant');
    });
  });

  describe('getMessages', () => {
    it('should return paginated messages', async () => {
      const { getMessages } = await import('./service.js');
      const result = await getMessages('customer_123', 'token', {
        conversationId: 'conv_123',
        page: 1,
        limit: 50,
      });

      expect(result.messages).toBeDefined();
      expect(result.page).toBe(1);
      expect(result.limit).toBe(50);
    });

    it('should throw NotFoundError when conversation does not exist', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({ data: null, error: null })),
          })),
        })),
      } as any);

      const { getMessages } = await import('./service.js');
      await expect(getMessages('customer_123', 'token', {
        conversationId: 'nonexistent',
        page: 1,
        limit: 50,
      })).rejects.toThrow('Conversation');
    });

    it('should throw AuthorizationError when user is not a participant', async () => {
      vi.mocked(mockSupabase.from).mockReturnValue({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() => Promise.resolve({
              data: {
                id: 'conv_123',
                participant1_id: 'other_customer',
                participant2_id: 'provider_123',
              },
              error: null,
            })),
          })),
        })),
      } as any);

      const { getMessages } = await import('./service.js');
      await expect(getMessages('customer_123', 'token', {
        conversationId: 'conv_123',
        page: 1,
        limit: 50,
      })).rejects.toThrow('participant');
    });
  });

  describe('getConversations', () => {
    it('should return user conversations', async () => {
      const { getConversations } = await import('./service.js');
      const result = await getConversations('customer_123', 'token');

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('conv_123');
    });
  });

  describe('createConversation', () => {
    it('should create a new conversation', async () => {
      const { createConversation } = await import('./service.js');
      const result = await createConversation('customer_123', 'token', {
        participantId: 'provider_123',
        initialMessage: 'Hello, I need your service',
      });

      expect(result.conversationId).toBeDefined();
      expect(result.messageId).toBeDefined();
    });
  });

  describe('markConversationAsRead', () => {
    it('should mark conversation messages as read', async () => {
      const { markConversationAsRead } = await import('./service.js');
      await expect(markConversationAsRead('customer_123', 'conv_123', 'token')).resolves.toBeUndefined();
    });
  });
});
