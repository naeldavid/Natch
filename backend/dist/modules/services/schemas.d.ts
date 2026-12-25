import { z } from 'zod';
export declare const createServiceSchema: z.ZodObject<{
    categoryId: z.ZodString;
    subcategoryId: z.ZodOptional<z.ZodString>;
    titleFr: z.ZodString;
    descriptionFr: z.ZodString;
    pricingModel: z.ZodEnum<["fixed", "hourly", "starting_from", "custom_quote"]>;
    basePriceXof: z.ZodNumber;
    hourlyRateXof: z.ZodOptional<z.ZodNumber>;
    estimatedDurationMinutes: z.ZodOptional<z.ZodNumber>;
    options: z.ZodOptional<z.ZodArray<z.ZodObject<{
        nameFr: z.ZodString;
        descriptionFr: z.ZodOptional<z.ZodString>;
        additionalPriceXof: z.ZodDefault<z.ZodNumber>;
        isRequired: z.ZodDefault<z.ZodBoolean>;
        displayOrder: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        nameFr: string;
        displayOrder: number;
        additionalPriceXof: number;
        isRequired: boolean;
        descriptionFr?: string | undefined;
    }, {
        nameFr: string;
        descriptionFr?: string | undefined;
        displayOrder?: number | undefined;
        additionalPriceXof?: number | undefined;
        isRequired?: boolean | undefined;
    }>, "many">>;
    locations: z.ZodOptional<z.ZodArray<z.ZodObject<{
        locationType: z.ZodEnum<["provider_travels", "customer_visits", "remote", "specific_address"]>;
        addressLine1: z.ZodOptional<z.ZodString>;
        addressLine2: z.ZodOptional<z.ZodString>;
        city: z.ZodOptional<z.ZodString>;
        region: z.ZodOptional<z.ZodString>;
        postalCode: z.ZodOptional<z.ZodString>;
        country: z.ZodDefault<z.ZodString>;
        latitude: z.ZodOptional<z.ZodNumber>;
        longitude: z.ZodOptional<z.ZodNumber>;
        travelFeeXof: z.ZodDefault<z.ZodNumber>;
        maxTravelDistanceKm: z.ZodOptional<z.ZodNumber>;
        isPrimary: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        country: string;
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        travelFeeXof: number;
        isPrimary: boolean;
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        maxTravelDistanceKm?: number | undefined;
    }, {
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        country?: string | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        travelFeeXof?: number | undefined;
        maxTravelDistanceKm?: number | undefined;
        isPrimary?: boolean | undefined;
    }>, "many">>;
    weeklyAvailability: z.ZodOptional<z.ZodArray<z.ZodObject<{
        dayOfWeek: z.ZodNumber;
        startTime: z.ZodString;
        endTime: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }, {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }>, "many">>;
}, "strip", z.ZodTypeAny, {
    categoryId: string;
    titleFr: string;
    descriptionFr: string;
    pricingModel: "fixed" | "hourly" | "starting_from" | "custom_quote";
    basePriceXof: number;
    options?: {
        nameFr: string;
        displayOrder: number;
        additionalPriceXof: number;
        isRequired: boolean;
        descriptionFr?: string | undefined;
    }[] | undefined;
    locations?: {
        country: string;
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        travelFeeXof: number;
        isPrimary: boolean;
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        maxTravelDistanceKm?: number | undefined;
    }[] | undefined;
    subcategoryId?: string | undefined;
    hourlyRateXof?: number | undefined;
    estimatedDurationMinutes?: number | undefined;
    weeklyAvailability?: {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }[] | undefined;
}, {
    categoryId: string;
    titleFr: string;
    descriptionFr: string;
    pricingModel: "fixed" | "hourly" | "starting_from" | "custom_quote";
    basePriceXof: number;
    options?: {
        nameFr: string;
        descriptionFr?: string | undefined;
        displayOrder?: number | undefined;
        additionalPriceXof?: number | undefined;
        isRequired?: boolean | undefined;
    }[] | undefined;
    locations?: {
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        country?: string | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        travelFeeXof?: number | undefined;
        maxTravelDistanceKm?: number | undefined;
        isPrimary?: boolean | undefined;
    }[] | undefined;
    subcategoryId?: string | undefined;
    hourlyRateXof?: number | undefined;
    estimatedDurationMinutes?: number | undefined;
    weeklyAvailability?: {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }[] | undefined;
}>;
export declare const updateServiceSchema: z.ZodObject<{
    categoryId: z.ZodOptional<z.ZodString>;
    subcategoryId: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    titleFr: z.ZodOptional<z.ZodString>;
    descriptionFr: z.ZodOptional<z.ZodString>;
    pricingModel: z.ZodOptional<z.ZodEnum<["fixed", "hourly", "starting_from", "custom_quote"]>>;
    basePriceXof: z.ZodOptional<z.ZodNumber>;
    hourlyRateXof: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
    estimatedDurationMinutes: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
    options: z.ZodOptional<z.ZodOptional<z.ZodArray<z.ZodObject<{
        nameFr: z.ZodString;
        descriptionFr: z.ZodOptional<z.ZodString>;
        additionalPriceXof: z.ZodDefault<z.ZodNumber>;
        isRequired: z.ZodDefault<z.ZodBoolean>;
        displayOrder: z.ZodDefault<z.ZodNumber>;
    }, "strip", z.ZodTypeAny, {
        nameFr: string;
        displayOrder: number;
        additionalPriceXof: number;
        isRequired: boolean;
        descriptionFr?: string | undefined;
    }, {
        nameFr: string;
        descriptionFr?: string | undefined;
        displayOrder?: number | undefined;
        additionalPriceXof?: number | undefined;
        isRequired?: boolean | undefined;
    }>, "many">>>;
    locations: z.ZodOptional<z.ZodOptional<z.ZodArray<z.ZodObject<{
        locationType: z.ZodEnum<["provider_travels", "customer_visits", "remote", "specific_address"]>;
        addressLine1: z.ZodOptional<z.ZodString>;
        addressLine2: z.ZodOptional<z.ZodString>;
        city: z.ZodOptional<z.ZodString>;
        region: z.ZodOptional<z.ZodString>;
        postalCode: z.ZodOptional<z.ZodString>;
        country: z.ZodDefault<z.ZodString>;
        latitude: z.ZodOptional<z.ZodNumber>;
        longitude: z.ZodOptional<z.ZodNumber>;
        travelFeeXof: z.ZodDefault<z.ZodNumber>;
        maxTravelDistanceKm: z.ZodOptional<z.ZodNumber>;
        isPrimary: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        country: string;
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        travelFeeXof: number;
        isPrimary: boolean;
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        maxTravelDistanceKm?: number | undefined;
    }, {
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        country?: string | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        travelFeeXof?: number | undefined;
        maxTravelDistanceKm?: number | undefined;
        isPrimary?: boolean | undefined;
    }>, "many">>>;
    weeklyAvailability: z.ZodOptional<z.ZodOptional<z.ZodArray<z.ZodObject<{
        dayOfWeek: z.ZodNumber;
        startTime: z.ZodString;
        endTime: z.ZodString;
    }, "strip", z.ZodTypeAny, {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }, {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }>, "many">>>;
}, "strip", z.ZodTypeAny, {
    options?: {
        nameFr: string;
        displayOrder: number;
        additionalPriceXof: number;
        isRequired: boolean;
        descriptionFr?: string | undefined;
    }[] | undefined;
    locations?: {
        country: string;
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        travelFeeXof: number;
        isPrimary: boolean;
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        maxTravelDistanceKm?: number | undefined;
    }[] | undefined;
    categoryId?: string | undefined;
    subcategoryId?: string | undefined;
    titleFr?: string | undefined;
    descriptionFr?: string | undefined;
    pricingModel?: "fixed" | "hourly" | "starting_from" | "custom_quote" | undefined;
    basePriceXof?: number | undefined;
    hourlyRateXof?: number | undefined;
    estimatedDurationMinutes?: number | undefined;
    weeklyAvailability?: {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }[] | undefined;
}, {
    options?: {
        nameFr: string;
        descriptionFr?: string | undefined;
        displayOrder?: number | undefined;
        additionalPriceXof?: number | undefined;
        isRequired?: boolean | undefined;
    }[] | undefined;
    locations?: {
        locationType: "provider_travels" | "customer_visits" | "remote" | "specific_address";
        city?: string | undefined;
        region?: string | undefined;
        latitude?: number | undefined;
        longitude?: number | undefined;
        country?: string | undefined;
        addressLine1?: string | undefined;
        addressLine2?: string | undefined;
        postalCode?: string | undefined;
        travelFeeXof?: number | undefined;
        maxTravelDistanceKm?: number | undefined;
        isPrimary?: boolean | undefined;
    }[] | undefined;
    categoryId?: string | undefined;
    subcategoryId?: string | undefined;
    titleFr?: string | undefined;
    descriptionFr?: string | undefined;
    pricingModel?: "fixed" | "hourly" | "starting_from" | "custom_quote" | undefined;
    basePriceXof?: number | undefined;
    hourlyRateXof?: number | undefined;
    estimatedDurationMinutes?: number | undefined;
    weeklyAvailability?: {
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }[] | undefined;
}>;
export declare const createCategorySchema: z.ZodObject<{
    nameFr: z.ZodString;
    slug: z.ZodString;
    descriptionFr: z.ZodOptional<z.ZodString>;
    iconName: z.ZodOptional<z.ZodString>;
    imageUrl: z.ZodOptional<z.ZodString>;
    displayOrder: z.ZodDefault<z.ZodNumber>;
    parentCategoryId: z.ZodOptional<z.ZodString>;
    isActive: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    slug: string;
    isActive: boolean;
    nameFr: string;
    displayOrder: number;
    descriptionFr?: string | undefined;
    iconName?: string | undefined;
    imageUrl?: string | undefined;
    parentCategoryId?: string | undefined;
}, {
    slug: string;
    nameFr: string;
    descriptionFr?: string | undefined;
    isActive?: boolean | undefined;
    iconName?: string | undefined;
    imageUrl?: string | undefined;
    displayOrder?: number | undefined;
    parentCategoryId?: string | undefined;
}>;
export declare const updateCategorySchema: z.ZodObject<{
    nameFr: z.ZodOptional<z.ZodString>;
    slug: z.ZodOptional<z.ZodString>;
    descriptionFr: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    iconName: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    imageUrl: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    displayOrder: z.ZodOptional<z.ZodDefault<z.ZodNumber>>;
    parentCategoryId: z.ZodOptional<z.ZodOptional<z.ZodString>>;
    isActive: z.ZodOptional<z.ZodDefault<z.ZodBoolean>>;
}, "strip", z.ZodTypeAny, {
    slug?: string | undefined;
    descriptionFr?: string | undefined;
    isActive?: boolean | undefined;
    nameFr?: string | undefined;
    iconName?: string | undefined;
    imageUrl?: string | undefined;
    displayOrder?: number | undefined;
    parentCategoryId?: string | undefined;
}, {
    slug?: string | undefined;
    descriptionFr?: string | undefined;
    isActive?: boolean | undefined;
    nameFr?: string | undefined;
    iconName?: string | undefined;
    imageUrl?: string | undefined;
    displayOrder?: number | undefined;
    parentCategoryId?: string | undefined;
}>;
export declare const serviceSearchSchema: z.ZodObject<{
    q: z.ZodOptional<z.ZodString>;
    categoryId: z.ZodOptional<z.ZodString>;
    subcategoryId: z.ZodOptional<z.ZodString>;
    providerId: z.ZodOptional<z.ZodString>;
    minPrice: z.ZodOptional<z.ZodNumber>;
    maxPrice: z.ZodOptional<z.ZodNumber>;
    rating: z.ZodOptional<z.ZodNumber>;
    latitude: z.ZodOptional<z.ZodNumber>;
    longitude: z.ZodOptional<z.ZodNumber>;
    radiusKm: z.ZodDefault<z.ZodNumber>;
    sort: z.ZodDefault<z.ZodEnum<["relevance", "price_asc", "price_desc", "rating", "distance", "newest"]>>;
    cursor: z.ZodOptional<z.ZodString>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    sort: "rating" | "relevance" | "price_asc" | "price_desc" | "distance" | "newest";
    radiusKm: number;
    limit: number;
    q?: string | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    rating?: number | undefined;
    providerId?: string | undefined;
    categoryId?: string | undefined;
    subcategoryId?: string | undefined;
    minPrice?: number | undefined;
    maxPrice?: number | undefined;
    cursor?: string | undefined;
}, {
    q?: string | undefined;
    sort?: "rating" | "relevance" | "price_asc" | "price_desc" | "distance" | "newest" | undefined;
    latitude?: number | undefined;
    longitude?: number | undefined;
    rating?: number | undefined;
    providerId?: string | undefined;
    categoryId?: string | undefined;
    subcategoryId?: string | undefined;
    minPrice?: number | undefined;
    maxPrice?: number | undefined;
    radiusKm?: number | undefined;
    cursor?: string | undefined;
    limit?: number | undefined;
}>;
export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ServiceSearchParams = z.infer<typeof serviceSearchSchema>;
//# sourceMappingURL=schemas.d.ts.map