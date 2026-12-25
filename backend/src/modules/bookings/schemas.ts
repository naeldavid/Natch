import { z } from 'zod';

export const createBookingSchema = z.object({
  serviceId: z.string().uuid(),
  scheduledStartAt: z.string().datetime(),
  addressId: z.string().uuid().optional(),
  address: z.object({
    label: z.string().optional(),
    recipientName: z.string().optional(),
    phone: z.string().optional(),
    addressLine1: z.string().min(1).max(255),
    addressLine2: z.string().max(255).optional(),
    city: z.string().min(1).max(100),
    region: z.string().max(100).optional(),
    postalCode: z.string().max(20).optional(),
    country: z.string().length(2).default('SN'),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    isDefault: z.boolean().optional(),
  }).optional(),
  customerNotes: z.string().optional(),
  selectedOptions: z.array(z.string().uuid()).default([]),
  idempotencyKey: z.string().min(1),
});

export const cancelBookingSchema = z.object({
  reason: z.string().min(1).max(500),
});

export const rescheduleBookingSchema = z.object({
  newStartAt: z.string().datetime(),
  reason: z.string().optional(),
});

export const confirmBookingSchema = z.object({
  providerNotes: z.string().optional(),
});

export const completeBookingSchema = z.object({});

export const bookingQuerySchema = z.object({
  status: z.string().optional(),
  role: z.enum(['customer', 'provider']).optional(),
  cursor: z.string().optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;
export type RescheduleBookingInput = z.infer<typeof rescheduleBookingSchema>;
export type ConfirmBookingInput = z.infer<typeof confirmBookingSchema>;
export type CompleteBookingInput = z.infer<typeof completeBookingSchema>;
export type BookingQueryParams = z.infer<typeof bookingQuerySchema>;