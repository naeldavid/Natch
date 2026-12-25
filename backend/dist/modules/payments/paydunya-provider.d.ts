import { PaymentProvider, PaymentRequest, PaymentIntent, PaymentResult, RefundResult, PayoutStatus, WebhookEvent, PaymentMethod } from '../../shared/payment-provider.js';
export declare class PayDunyaProvider extends PaymentProvider {
    readonly name = "paydunya";
    readonly supportedMethods: PaymentMethod[];
    private config;
    private baseUrl;
    constructor();
    private getHeaders;
    createPaymentIntent(request: PaymentRequest): Promise<PaymentIntent>;
    confirmPayment(paymentId: string, method: PaymentMethod): Promise<PaymentResult>;
    createRefund(paymentId: string, amountXof: number, reason: string, metadata: Record<string, string>, idempotencyKey: string): Promise<RefundResult>;
    getPayoutStatus(payoutId: string): Promise<PayoutStatus>;
    verifyWebhook(payload: string, signature: string): WebhookEvent | null;
}
//# sourceMappingURL=paydunya-provider.d.ts.map