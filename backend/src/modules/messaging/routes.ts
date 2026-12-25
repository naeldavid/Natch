import { Router, Request, Response, NextFunction } from 'express';
import { validateBody, validateQuery, validateParams } from '../../middleware/validation.js';
import {
  authenticate,
  AuthenticatedRequest,
  authRoute,
} from '../../middleware/auth.js';
import { apiLimiter, mutationLimiter } from '../../middleware/rateLimiter.js';
import * as messagingService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Get conversations
router.get(
  '/conversations',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const conversations = await messagingService.getConversations(
      req.user!.id,
      req.headers.authorization!.slice(7)
    );
    res.json({ data: conversations });
  })
);

// Create conversation
router.post(
  '/conversations',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await messagingService.createConversation(
      req.user!.id,
      req.headers.authorization!.slice(7),
      req.body
    );
    res.status(201).json({ data: result });
  }),
  mutationLimiter,
  validateBody(schemas.createConversationSchema)
);

// Get messages
router.get(
  '/conversations/:conversationId/messages',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await messagingService.getMessages(
      req.user!.id,
      req.headers.authorization!.slice(7),
      {
        conversationId: req.params.conversationId,
        page: (req.query.page as unknown as number) ?? 1,
        limit: (req.query.limit as unknown as number) ?? 50,
      }
    );
    res.json({ data: result });
  }),
  validateParams(z.object({ conversationId: z.string().uuid() }))
);

// Send message
router.post(
  '/conversations/:conversationId/messages',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await messagingService.sendMessage(
      req.user!.id,
      req.headers.authorization!.slice(7),
      {
        conversationId: req.params.conversationId,
        ...req.body,
      }
    );
    res.status(201).json({ data: result });
  }),
  mutationLimiter,
  validateParams(z.object({ conversationId: z.string().uuid() })),
  validateBody(schemas.sendMessageSchema)
);

// Mark conversation as read
router.post(
  '/conversations/:conversationId/read',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    await messagingService.markConversationAsRead(
      req.user!.id,
      req.params.conversationId,
      req.headers.authorization!.slice(7)
    );
    res.json({ data: { success: true } });
  }),
  validateParams(z.object({ conversationId: z.string().uuid() }))
);

export default router;
