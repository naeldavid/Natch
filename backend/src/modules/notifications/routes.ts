import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../../middleware/auth.js';
import { asyncHandler } from '../../middleware/errorHandler.js';
import { validateBody, validateParams } from '../../middleware/validation.js';
import { getSupabaseAdmin } from '../../shared/supabase.js';
import * as notificationsService from './service.js';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

const pushTokenSchema = z.object({
  token: z.string().min(10).max(300),
  platform: z.enum(['ios', 'web']).optional(),
});

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const q = req.query as { cursor?: string; limit?: string; unread?: string };
    const result = await notificationsService.listNotifications(
      getSupabaseAdmin(),
      req.user!.id,
      {
        cursor: q.cursor,
        limit: q.limit ? Number(q.limit) : undefined,
        unreadOnly: q.unread === 'true',
      },
    );
    res.json({ data: result.data, meta: result.meta });
  }),
);

router.get(
  '/unread-count',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const count = await notificationsService.getUnreadCount(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { count } });
  }),
);

router.post(
  '/:id/read',
  validateParams(idParamSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await notificationsService.markNotificationRead(
      getSupabaseAdmin(),
      req.user!.id,
      req.params.id,
    );
    res.status(204).end();
  }),
);

router.post(
  '/read-all',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const updated = await notificationsService.markAllNotificationsRead(
      getSupabaseAdmin(),
      req.user!.id,
    );
    res.json({ data: { updated } });
  }),
);

router.post(
  '/push-token',
  validateBody(pushTokenSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await notificationsService.registerPushToken(
      getSupabaseAdmin(),
      req.user!.id,
      req.body.token,
      req.body.platform ?? 'ios',
    );
    res.status(204).end();
  }),
);

export default router;