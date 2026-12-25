export interface ReviewListItem {
    id: string;
    bookingId: string;
    customerId: string;
    providerId: string;
    serviceId: string;
    rating: number;
    titleFr?: string;
    commentFr?: string;
    isPublic: boolean;
    createdAt: string;
    updatedAt: string;
    customer?: {
        id: string;
        firstName?: string;
        lastName?: string;
        avatarUrl?: string | null;
    };
}
export interface ReviewSummary {
    averageRating: number;
    total: number;
    distribution: {
        five: number;
        four: number;
        three: number;
        two: number;
        one: number;
    };
}
export declare function createReview(customerId: string, accessToken: string, input: {
    bookingId: string;
    rating: number;
    titleFr?: string;
    commentFr?: string;
    isPublic?: boolean;
}): Promise<ReviewListItem>;
export declare function getReviews(input: {
    serviceId?: string;
    providerId?: string;
    page: number;
    limit: number;
}): Promise<{
    reviews: ReviewListItem[];
    total: number;
    page: number;
    limit: number;
}>;
export declare function getReviewSummary(providerId?: string, serviceId?: string): Promise<ReviewSummary>;
export declare function deleteReview(reviewId: string, userId: string, accessToken: string): Promise<void>;
//# sourceMappingURL=service.d.ts.map