import { config } from '../config/index.js';

export type PaymentMethod =
  | 'orange_money'
  | 'wave'
  | 'card'
  | 'bank_transfer'
  | 'paydunya';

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
  paymentUrl?: string; // For redirect-based payments
  qrCodeUrl?: string;  // For QR code payments (Wave)
  expiresAt: Date;
  metadata: Record<string, string>;
  clientSecret?: string; // For client-side payment confirmation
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

export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract readonly supportedMethods: PaymentMethod[];
  
  abstract createPaymentIntent(request: PaymentRequest): Promise<PaymentIntent>;
  abstract confirmPayment(paymentId: string, method: PaymentMethod): Promise<PaymentResult>;
  abstract createRefund(paymentId: string, amountXof: number, reason: string, metadata: Record<string, string>, idempotencyKey: string): Promise<RefundResult>;
  abstract getPayoutStatus(payoutId: string): Promise<PayoutStatus>;
  abstract verifyWebhook(payload: string, signature: string): WebhookEvent | null;
  
  protected generateIdempotencyKey(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
  }
}

export class PaymentProviderFactory {
  private static providers: Map<string, PaymentProvider> = new Map();
  
  static register(provider: PaymentProvider) {
    this.providers.set(provider.name, provider);
  }
  
  static get(name: string): PaymentProvider | undefined {
    return this.providers.get(name);
  }
  
  static getDefault(): PaymentProvider {
    const providerName = config.payment.defaultProvider || 'paydunya';
    const provider = this.providers.get(providerName);
    if (!provider) {
      throw new Error(`Default payment provider '${providerName}' not registered`);
    }
    return provider;
  }
  
  static getAll(): PaymentProvider[] {
    return Array.from(this.providers.values());
  }
}