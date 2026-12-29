import { z } from 'zod';

export const categoryInputSchema = z.object({
  parentId: z.string().uuid().nullable().optional(),
  nameFr: z.string().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'Le slug doit contenir des minuscules, chiffres et tirets'),
  descriptionFr: z.string().max(500).optional(),
  icon: z.string().max(60).optional(),
  imageUrl: z.string().url().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const serviceInputSchema = z.object({
  categoryId: z.string().uuid(),
  titleFr: z.string().min(3).max(120),
  descriptionFr: z.string().min(20).max(5000),
  pricingModel: z.enum(['fixed', 'hourly', 'starting_from']).optional(),
  basePriceXof: z.number().int().positive().max(100_000_000),
  estimatedDurationMinutes: z.number().int().positive().max(1440).optional(),
  images: z
    .array(
      z.object({
        imageUrl: z.string().url(),
        altTextFr: z.string().max(200).optional(),
        isPrimary: z.boolean().optional(),
      }),
    )
    .max(10)
    .optional(),
  packages: z
    .array(
      z.object({
        nameFr: z.string().min(2).max(120),
        descriptionFr: z.string().max(1000).optional(),
        priceXof: z.number().int().positive().max(100_000_000),
        durationMinutes: z.number().int().positive().max(1440).optional(),
      }),
    )
    .max(10)
    .optional(),
  addOns: z
    .array(
      z.object({
        nameFr: z.string().min(2).max(120),
        descriptionFr: z.string().max(1000).optional(),
        priceXof: z.number().int().min(0).max(100_000_000).optional(),
      }),
    )
    .max(20)
    .optional(),
  locations: z
    .array(
      z.object({
        locationType: z.enum(['provider_travels', 'customer_visits', 'remote', 'specific_address']),
        city: z.string().max(100).optional(),
        addressLine1: z.string().max(200).optional(),
        travelFeeXof: z.number().int().min(0).max(10_000_000).optional(),
        isPrimary: z.boolean().optional(),
      }),
    )
    .max(5)
    .optional(),
});

export const serviceUpdateSchema = serviceInputSchema.partial();

export const serviceSearchSchema = z.object({
  query: z.string().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  includeSubcategories: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  sort: z.enum(['recent', 'price_asc', 'price_desc', 'rating', 'popular']).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const moderationDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected', 'suspended']),
  note: z.string().max(500).optional(),
});

export type ServiceInput = z.infer<typeof serviceInputSchema>;
export type ServiceSearchInput = z.infer<typeof serviceSearchSchema>;