import { z } from 'zod';

export const getNotificationsQuerySchema = z.object({
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
  unreadOnly: z.coerce.boolean().optional(),
});

export const markNotificationReadSchema = z.object({
  notificationId: z.string().uuid(),
});

export const markAllReadSchema = z.object({});

export type GetNotificationsQuery = z.infer<typeof getNotificationsQuerySchema>;
