import { z } from 'zod';

export const createReviewSchema = z.object({
  bookingId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  titleFr: z.string().min(1).max(100).optional(),
  commentFr: z.string().min(1).max(1000).optional(),
  isPublic: z.boolean().default(true),
});

export const getReviewsQuerySchema = z.object({
  serviceId: z.string().uuid().optional(),
  providerId: z.string().uuid().optional(),
  page: z.coerce.number().min(1).default(1),
  limit: z.coerce.number().min(1).max(100).default(20),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type GetReviewsQuery = z.infer<typeof getReviewsQuerySchema>;
