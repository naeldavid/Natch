export interface ServiceListItem {
    id: string;
    providerId: string;
    categoryId: string;
    subcategoryId: string | null;
    titleFr: string;
    descriptionFr: string;
    pricingModel: 'fixed' | 'hourly' | 'starting_from' | 'custom_quote';
    basePriceXof: number;
    hourlyRateXof: number | null;
    estimatedDurationMinutes: number | null;
    isActive: boolean;
    isFeatured: boolean;
    viewCount: number;
    createdAt: string;
    updatedAt: string;
    provider?: {
        id: string;
        businessName: string;
        avatarUrl: string | null;
        verificationStatus: string;
        averageRating: number;
        totalReviews: number;
        distanceKm?: number;
    };
    category?: {
        id: string;
        nameFr: string;
        slug: string;
    };
    subcategory?: {
        id: string;
        nameFr: string;
        slug: string;
    };
    images?: Array<{
        id: string;
        imageUrl: string;
        isPrimary: boolean;
    }>;
    options?: Array<{
        id: string;
        nameFr: string;
        additionalPriceXof: number;
        isRequired: boolean;
    }>;
    locations?: Array<{
        id: string;
        locationType: string;
        city: string | null;
        travelFeeXof: number;
    }>;
    availability?: {
        weeklySchedule: Array<{
            id: string;
            dayOfWeek: number;
            startTime: string;
            endTime: string;
        }>;
        unavailableDates: Array<{
            id: string;
            startDate: string;
            endDate: string;
        }>;
    };
    reviewsSummary?: {
        averageRating: number;
        total: number;
        distribution: {
            five: number;
            four: number;
            three: number;
            two: number;
            one: number;
        };
    };
    isFavorite?: boolean;
    primaryImageUrl?: string | null;
}
export declare function createService(providerId: string, accessToken: string, input: {
    categoryId: string;
    subcategoryId?: string;
    titleFr: string;
    descriptionFr: string;
    pricingModel: 'fixed' | 'hourly' | 'starting_from' | 'custom_quote';
    basePriceXof: number;
    hourlyRateXof?: number;
    estimatedDurationMinutes?: number;
    options?: Array<{
        nameFr: string;
        descriptionFr?: string;
        additionalPriceXof: number;
        isRequired: boolean;
        displayOrder: number;
    }>;
    locations?: Array<{
        locationType: 'provider_travels' | 'customer_visits' | 'remote' | 'specific_address';
        addressLine1?: string;
        addressLine2?: string;
        city?: string;
        region?: string;
        postalCode?: string;
        country?: string;
        latitude?: number;
        longitude?: number;
        travelFeeXof?: number;
        maxTravelDistanceKm?: number;
        isPrimary?: boolean;
    }>;
    weeklyAvailability?: Array<{
        dayOfWeek: number;
        startTime: string;
        endTime: string;
    }>;
}): Promise<ServiceListItem>;
export declare function getServiceDetail(serviceId: string, accessToken: string): Promise<ServiceListItem>;
export declare function updateService(serviceId: string, providerId: string, accessToken: string, input: Partial<{
    categoryId: string;
    subcategoryId: string;
    titleFr: string;
    descriptionFr: string;
    pricingModel: 'fixed' | 'hourly' | 'starting_from' | 'custom_quote';
    basePriceXof: number;
    hourlyRateXof: number;
    estimatedDurationMinutes: number;
    isActive: boolean;
}>): Promise<ServiceListItem>;
export declare function deleteService(serviceId: string, providerId: string, accessToken: string): Promise<void>;
export declare function searchServices(accessToken: string | null, params: {
    q?: string;
    categoryId?: string;
    subcategoryId?: string;
    providerId?: string;
    minPrice?: number;
    maxPrice?: number;
    rating?: number;
    latitude?: number;
    longitude?: number;
    radiusKm?: number;
    sort?: 'relevance' | 'price_asc' | 'price_desc' | 'rating' | 'distance' | 'newest';
    cursor?: string;
    limit?: number;
}): Promise<{
    data: ServiceListItem[];
    meta: {
        pagination: {
            cursor: string | null;
            hasMore: boolean;
            limit: number;
        };
    };
}>;
export declare function getCategories(includeInactive?: boolean): Promise<Array<{
    id: string;
    nameFr: string;
    slug: string;
    descriptionFr: string | null;
    iconName: string | null;
    imageUrl: string | null;
    displayOrder: number;
    isActive: boolean;
    parentCategoryId: string | null;
    subcategories: Array<{
        id: string;
        nameFr: string;
        slug: string;
        descriptionFr: string | null;
        iconName: string | null;
        imageUrl: string | null;
        displayOrder: number;
        isActive: boolean;
    }>;
}>>;
export declare function createCategory(input: {
    nameFr: string;
    slug: string;
    descriptionFr?: string;
    iconName?: string;
    imageUrl?: string;
    displayOrder?: number;
    parentCategoryId?: string;
    isActive?: boolean;
}): Promise<{
    id: string;
    nameFr: string;
    slug: string;
}>;
export declare function updateCategory(categoryId: string, input: Partial<{
    nameFr: string;
    slug: string;
    descriptionFr: string;
    iconName: string;
    imageUrl: string;
    displayOrder: number;
    parentCategoryId: string;
    isActive: boolean;
}>): Promise<{
    id: string;
    nameFr: string;
    slug: string;
}>;
export declare function deleteCategory(categoryId: string): Promise<void>;
//# sourceMappingURL=service.d.ts.map