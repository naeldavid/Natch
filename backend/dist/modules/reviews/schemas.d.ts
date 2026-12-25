import { z } from 'zod';
export declare const createReviewSchema: z.ZodObject<{
    bookingId: z.ZodString;
    rating: z.ZodNumber;
    titleFr: z.ZodOptional<z.ZodString>;
    commentFr: z.ZodOptional<z.ZodString>;
    isPublic: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    rating: number;
    bookingId: string;
    isPublic: boolean;
    titleFr?: string | undefined;
    commentFr?: string | undefined;
}, {
    rating: number;
    bookingId: string;
    titleFr?: string | undefined;
    commentFr?: string | undefined;
    isPublic?: boolean | undefined;
}>;
export declare const getReviewsQuerySchema: z.ZodObject<{
    serviceId: z.ZodOptional<z.ZodString>;
    providerId: z.ZodOptional<z.ZodString>;
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    page: number;
    providerId?: string | undefined;
    serviceId?: string | undefined;
}, {
    providerId?: string | undefined;
    limit?: number | undefined;
    serviceId?: string | undefined;
    page?: number | undefined;
}>;
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type GetReviewsQuery = z.infer<typeof getReviewsQuerySchema>;
//# sourceMappingURL=schemas.d.ts.map