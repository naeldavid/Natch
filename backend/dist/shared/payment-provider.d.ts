export type PaymentMethod = 'orange_money' | 'wave' | 'card' | 'bank_transfer' | 'paydunya';
export interface PaymentRequest {
    amountXof: number;
    currency: 'XOF';
    customerEmail: string;
    customerPhone?: string;
    customerName: string;
    description: string;
    metadata: Record<string, string>;
    split?: {
        providerAccountId: string;
        providerAmountXof: number;
        platformAmountXof: number;
    };
    returnUrl?: string;
    cancelUrl?: string;
}
export interface PaymentIntent {
    id: string;
    provider: string;
    status: 'pending' | 'processing' | 'succeeded' | 'failed' | 'cancelled';
    amountXof: number;
    currency: 'XOF';
    paymentUrl?: string;
    qrCodeUrl?: string;
    expiresAt: Date;
    metadata: Record<string, string>;
    clientSecret?: string;
}
export interface PaymentResult {
    success: boolean;
    paymentId: string;
    providerTransactionId?: string;
    status: 'succeeded' | 'failed' | 'pending';
    providerResponse?: Record<string, unknown>;
    errorMessage?: string;
}
export interface RefundResult {
    success: boolean;
    refundId: string;
    amountXof: number;
    status: 'succeeded' | 'failed' | 'pending';
}
export interface PayoutStatus {
    id: string;
    status: 'pending' | 'processing' | 'paid' | 'failed';
    amountXof: number;
    providerReference?: string;
    completedAt: Date | undefined;
    failureReason: string | undefined;
}
export interface WebhookEvent {
    type: 'payment.succeeded' | 'payment.failed' | 'payout.completed' | 'payout.failed' | 'refund.succeeded';
    paymentId: string;
    providerTransactionId: string;
    amountXof: number;
    metadata: Record<string, string>;
    timestamp: Date;
    rawPayload: Record<string, unknown>;
}
export declare abstract class PaymentProvider {
    abstract readonly name: string;
    abstract readonly supportedMethods: PaymentMethod[];
    abstract createPaymentIntent(request: PaymentRequest): Promise<PaymentIntent>;
    abstract confirmPayment(paymentId: string, method: PaymentMethod): Promise<PaymentResult>;
    abstract createRefund(paymentId: string, amountXof: number, reason: string, metadata: Record<string, string>, idempotencyKey: string): Promise<RefundResult>;
    abstract getPayoutStatus(payoutId: string): Promise<PayoutStatus>;
    abstract verifyWebhook(payload: string, signature: string): WebhookEvent | null;
    protected generateIdempotencyKey(prefix: string): string;
}
export declare class PaymentProviderFactory {
    private static providers;
    static register(provider: PaymentProvider): void;
    static get(name: string): PaymentProvider | undefined;
    static getDefault(): PaymentProvider;
    static getAll(): PaymentProvider[];
}
//# sourceMappingURL=payment-provider.d.ts.map