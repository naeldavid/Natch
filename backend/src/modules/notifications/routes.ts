import { Router, Request, Response, NextFunction } from 'express';
import { validateQuery, validateParams } from '../../middleware/validation.js';
import {
  authenticate,
  AuthenticatedRequest,
  authRoute,
} from '../../middleware/auth.js';
import { apiLimiter } from '../../middleware/rateLimiter.js';
import * as notificationService from './service.js';
import * as schemas from './schemas.js';
import { z } from 'zod';

const router = Router();
router.use(apiLimiter);

// Get notifications
router.get(
  '/notifications',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await notificationService.getNotifications(
      req.user!.id,
      req.headers.authorization!.slice(7),
      {
        page: (req.query.page as unknown as number) ?? 1,
        limit: (req.query.limit as unknown as number) ?? 20,
        unreadOnly: req.query.unreadOnly === 'true',
      }
    );
    res.json({ data: result });
  }),
  validateQuery(schemas.getNotificationsQuerySchema)
);

// Get unread count
router.get(
  '/notifications/unread-count',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    const result = await notificationService.getUnreadCount(
      req.user!.id,
      req.headers.authorization!.slice(7)
    );
    res.json({ data: result });
  })
);

// Mark notification as read
router.post(
  '/notifications/:id/read',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    await notificationService.markNotificationAsRead(
      req.user!.id,
      req.params.id,
      req.headers.authorization!.slice(7)
    );
    res.json({ data: { success: true } });
  }),
  validateParams(z.object({ id: z.string().uuid() }))
);

// Mark all notifications as read
router.post(
  '/notifications/read-all',
  authRoute(async (req: AuthenticatedRequest, res: Response) => {
    await notificationService.markAllNotificationsAsRead(
      req.user!.id,
      req.headers.authorization!.slice(7)
    );
    res.json({ data: { success: true } });
  })
);

export default router;
