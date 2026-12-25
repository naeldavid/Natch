import { z } from 'zod';

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  content: z.string().min(1).max(5000),
  messageType: z.enum(['text', 'image', 'file']).default('text'),
  attachmentUrl: z.string().optional(),
});

export const getMessagesQuerySchema = z.object({
  conversationId: z.string().uuid(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(50),
});

export const createConversationSchema = z.object({
  participantId: z.string().uuid(),
  initialMessage: z.string().min(1).max(5000),
});

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type GetMessagesQuery = z.infer<typeof getMessagesQuerySchema>;
export type CreateConversationInput = z.infer<typeof createConversationSchema>;
