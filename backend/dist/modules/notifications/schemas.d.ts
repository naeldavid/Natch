import { z } from 'zod';
export declare const getNotificationsQuerySchema: z.ZodObject<{
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
    unreadOnly: z.ZodOptional<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    page: number;
    unreadOnly?: boolean | undefined;
}, {
    limit?: number | undefined;
    page?: number | undefined;
    unreadOnly?: boolean | undefined;
}>;
export declare const markNotificationReadSchema: z.ZodObject<{
    notificationId: z.ZodString;
}, "strip", z.ZodTypeAny, {
    notificationId: string;
}, {
    notificationId: string;
}>;
export declare const markAllReadSchema: z.ZodObject<{}, "strip", z.ZodTypeAny, {}, {}>;
export type GetNotificationsQuery = z.infer<typeof getNotificationsQuerySchema>;
//# sourceMappingURL=schemas.d.ts.map