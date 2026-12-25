import { z } from 'zod';

export const createServiceSchema = z.object({
  categoryId: z.string().uuid(),
  subcategoryId: z.string().uuid().optional(),
  titleFr: z.string().min(1).max(200),
  descriptionFr: z.string().min(1),
  pricingModel: z.enum(['fixed', 'hourly', 'starting_from', 'custom_quote']),
  basePriceXof: z.number().int().positive(),
  hourlyRateXof: z.number().int().positive().optional(),
  estimatedDurationMinutes: z.number().int().positive().optional(),
  options: z.array(z.object({
    nameFr: z.string().min(1).max(100),
    descriptionFr: z.string().optional(),
    additionalPriceXof: z.number().int().nonnegative().default(0),
    isRequired: z.boolean().default(false),
    displayOrder: z.number().int().nonnegative().default(0),
  })).optional(),
  locations: z.array(z.object({
    locationType: z.enum(['provider_travels', 'customer_visits', 'remote', 'specific_address']),
    addressLine1: z.string().max(255).optional(),
    addressLine2: z.string().max(255).optional(),
    city: z.string().max(100).optional(),
    region: z.string().max(100).optional(),
    postalCode: z.string().max(20).optional(),
    country: z.string().length(2).default('SN'),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    travelFeeXof: z.number().int().nonnegative().default(0),
    maxTravelDistanceKm: z.number().int().positive().optional(),
    isPrimary: z.boolean().default(false),
  })).optional(),
  weeklyAvailability: z.array(z.object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  })).optional(),
});

export const updateServiceSchema = createServiceSchema.partial();

export const createCategorySchema = z.object({
  nameFr: z.string().min(1).max(100),
  slug: z.string().min(1).max(100),
  descriptionFr: z.string().optional(),
  iconName: z.string().max(50).optional(),
  imageUrl: z.string().url().optional(),
  displayOrder: z.number().int().nonnegative().default(0),
  parentCategoryId: z.string().uuid().optional(),
  isActive: z.boolean().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export const serviceSearchSchema = z.object({
  q: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  subcategoryId: z.string().uuid().optional(),
  providerId: z.string().uuid().optional(),
  minPrice: z.number().int().nonnegative().optional(),
  maxPrice: z.number().int().nonnegative().optional(),
  rating: z.number().int().min(1).max(5).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  radiusKm: z.number().int().positive().default(50),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'rating', 'distance', 'newest']).default('relevance'),
  cursor: z.string().optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ServiceSearchParams = z.infer<typeof serviceSearchSchema>;