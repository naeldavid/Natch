import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { mutationLimiter } from '../../middleware/rateLimiter.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as messagingService from './service.js';

const router = Router();

const conversationIdParam = z.object({ conversationId: z.string().uuid() });

const createConversationSchema = z.object({
  otherUserId: z.string().uuid(),
  bookingId: z.string().uuid().optional(),
});

const sendMessageSchema = z.object({
  content: z.string().max(4000).optional(),
  messageType: z.enum(['text', 'image', 'file']).optional(),
  attachmentUrl: z.string().url().optional(),
});

router.use(requireAuth);

router.get(
  '/conversations',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const conversations = await messagingService.listConversations(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { conversations } });
  }),
);

router.post(
  '/conversations',
  mutationLimiter,
  validateBody(createConversationSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const conversation = await messagingService.getOrCreateConversation(
      getSupabaseAdmin(),
      req.user!.id,
      req.body,
    );
    res.status(conversation.created ? 201 : 200).json({ data: { conversation } });
  }),
);

router.get(
  '/conversations/:conversationId/participant',
  validateParams(conversationIdParam),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const participant = await messagingService.getConversationParticipants(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.conversationId,
    );
    res.json({ data: { participant } });
  }),
);

router.get(
  '/conversations/:conversationId/messages',
  validateParams(conversationIdParam),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const cursor = (req.query as { cursor?: string }).cursor;
    const limit = Number((req.query as { limit?: string }).limit ?? 50);
    const result = await messagingService.listMessages(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.conversationId,
      { cursor, limit: Number.isFinite(limit) ? limit : 50 },
    );
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.post(
  '/conversations/:conversationId/messages',
  validateParams(conversationIdParam),
  validateBody(sendMessageSchema),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const message = await messagingService.sendMessage(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.conversationId,
      req.body,
    );
    res.status(201).json({ data: { message } });
  }),
);

router.post(
  '/conversations/:conversationId/read',
  validateParams(conversationIdParam),
  mutationLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await messagingService.markConversationRead(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.conversationId,
    );
    res.status(204).end();
  }),
);

export default router;