export interface ClientPaymentIntent {
    paymentId: string;
    clientSecret?: string;
    amountXof: number;
    publishableKey: string;
    paymentMethodTypes: string[];
}
export interface PaymentConfirmationResult {
    success: boolean;
    paymentId: string;
    status: string;
    errorMessage?: string;
}
export declare function createPaymentIntent(userId: string, accessToken: string, input: {
    bookingId: string;
    paymentMethodType: string;
    idempotencyKey: string;
}): Promise<ClientPaymentIntent>;
export declare function confirmPayment(paymentId: string, accessToken: string): Promise<PaymentConfirmationResult>;
export declare function createRefund(userId: string, accessToken: string, input: {
    paymentId: string;
    amountXof?: number;
    reason: 'customer_request' | 'provider_cancelled' | 'admin_action' | 'dispute_resolution';
}): Promise<any>;
export declare function getPaymentDetail(paymentId: string, accessToken: string): Promise<any>;
export declare function listPayouts(providerId: string, accessToken: string, params?: {
    status?: string;
    cursor?: string;
    limit?: number;
}): Promise<any>;
export declare function getEarningsSummary(providerId: string, accessToken: string): Promise<any>;
export declare function verifyWebhook(payload: string, signature: string): Promise<{
    type: string;
    paymentId: string;
    providerTransactionId: string;
    amountXof: number;
    metadata: Record<string, string>;
    timestamp: Date;
    rawPayload: Record<string, unknown>;
} | null>;
export declare function handlePaymentSucceeded(event: {
    paymentId: string;
    providerTransactionId: string;
    amountXof: number;
    metadata: Record<string, string>;
}): Promise<void>;
export declare function handlePaymentFailed(event: {
    paymentId: string;
    providerTransactionId: string;
    amountXof: number;
    metadata: Record<string, string>;
}): Promise<void>;
//# sourceMappingURL=service.d.ts.map