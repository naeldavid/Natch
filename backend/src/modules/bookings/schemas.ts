import { z } from 'zod';

export const createBookingSchema = z.object({
  serviceId: z.string().uuid(),
  scheduledStart: z.string().datetime({ offset: true }),
  packageIds: z.array(z.string().uuid()).max(5).optional(),
  addOnIds: z.array(z.string().uuid()).max(20).optional(),
  address: z
    .object({
      addressLine1: z.string().max(200).optional(),
      addressLine2: z.string().max(200).optional(),
      city: z.string().max(100).optional(),
      region: z.string().max(100).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      recipientName: z.string().max(120).optional(),
      phone: z.string().max(30).optional(),
    })
    .optional(),
  customerNotes: z.string().max(1000).optional(),
});

export const bookingListQuerySchema = z.object({
  role: z.enum(['customer', 'provider']),
  status: z
    .enum([
      'pending',
      'accepted',
      'rejected',
      'confirmed',
      'in_progress',
      'completed',
      'cancelled',
      'refunded',
      'disputed',
      'active',
      'upcoming',
      'past',
    ])
    .optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const cancelBookingSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const rejectBookingSchema = z.object({
  reason: z.string().max(500).optional(),
});

export const disputeSchema = z.object({
  reason: z.string().min(5).max(200),
  description: z.string().max(2000).optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;