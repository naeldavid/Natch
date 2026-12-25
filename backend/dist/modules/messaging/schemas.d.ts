import { z } from 'zod';
export declare const sendMessageSchema: z.ZodObject<{
    conversationId: z.ZodString;
    content: z.ZodString;
    messageType: z.ZodDefault<z.ZodEnum<["text", "image", "file"]>>;
    attachmentUrl: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    content: string;
    conversationId: string;
    messageType: "text" | "image" | "file";
    attachmentUrl?: string | undefined;
}, {
    content: string;
    conversationId: string;
    messageType?: "text" | "image" | "file" | undefined;
    attachmentUrl?: string | undefined;
}>;
export declare const getMessagesQuerySchema: z.ZodObject<{
    conversationId: z.ZodString;
    page: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, "strip", z.ZodTypeAny, {
    limit: number;
    page: number;
    conversationId: string;
}, {
    conversationId: string;
    limit?: number | undefined;
    page?: number | undefined;
}>;
export declare const createConversationSchema: z.ZodObject<{
    participantId: z.ZodString;
    initialMessage: z.ZodString;
}, "strip", z.ZodTypeAny, {
    participantId: string;
    initialMessage: string;
}, {
    participantId: string;
    initialMessage: string;
}>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type GetMessagesQuery = z.infer<typeof getMessagesQuerySchema>;
export type CreateConversationInput = z.infer<typeof createConversationSchema>;
//# sourceMappingURL=schemas.d.ts.map