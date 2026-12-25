import { PaymentProvider, PaymentRequest, PaymentIntent, PaymentResult, RefundResult, PayoutStatus, WebhookEvent, PaymentMethod } from '../../shared/payment-provider.js';
import { config } from '../../config/index.js';
import { logger } from '../../shared/logger.js';
import crypto from 'crypto';

interface PayDunyaConfig {
  masterKey: string;
  privateKey: string;
  publicKey: string;
  token: string;
  sandbox: boolean;
}

interface PayDunyaInvoiceResponse {
  response_code: string;
  response_text: string;
  description: string;
  token: string;
  invoice_url: string;
}

interface PayDunyaConfirmResponse {
  response_code: string;
  response_text: string;
  token: string;
  invoice: {
    items: Array<{
      name: string;
      quantity: number;
      unit_price: number;
      total_price: number;
      description: string;
    }>;
    taxes: Array<{ name: string; amount: number }>;
    tokens: string[];
    total_amount: number;
    status: string;
    receipt_url: string;
  };
}

export class PayDunyaProvider extends PaymentProvider {
  readonly name = 'paydunya';
  readonly supportedMethods: PaymentMethod[] = ['orange_money', 'wave', 'card', 'bank_transfer'];
  
  private config: PayDunyaConfig;
  private baseUrl: string;
  
  constructor() {
    super();
    this.config = {
      masterKey: config.payment.paydunya.masterKey,
      privateKey: config.payment.paydunya.privateKey,
      publicKey: config.payment.paydunya.publicKey,
      token: config.payment.paydunya.token,
      sandbox: config.payment.paydunya.sandbox ?? true,
    };
    this.baseUrl = this.config.sandbox 
      ? 'https://app.sandbox.paydunya.com/api/v1'
      : 'https://app.paydunya.com/api/v1';
  }
  
  private getHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'PAYDUNYA-MASTER-KEY': this.config.masterKey,
      'PAYDUNYA-PRIVATE-KEY': this.config.privateKey,
      'PAYDUNYA-PUBLIC-KEY': this.config.publicKey,
      'PAYDUNYA-TOKEN': this.config.token,
    };
  }
  
  async createPaymentIntent(request: PaymentRequest): Promise<PaymentIntent> {
    const idempotencyKey = this.generateIdempotencyKey('paydunya_invoice');
    
    const invoiceData = {
      invoice: {
        items: [{
          name: request.description,
          quantity: 1,
          unit_price: request.amountXof,
          total_price: request.amountXof,
          description: request.description,
        }],
        total_amount: request.amountXof,
        description: request.description,
      },
      store: {
        name: config.platform.name,
        tagline: 'Service Marketplace',
        phone_number: config.platform.supportPhone,
        postal_address: config.platform.address,
        logo_url: config.platform.logoUrl,
        website_url: config.apiUrl,
      },
      actions: {
        cancel_url: request.cancelUrl || `${config.apiUrl}/payment/cancel`,
        return_url: request.returnUrl || `${config.apiUrl}/payment/success`,
        callback_url: `${config.apiUrl}/webhooks/paydunya`,
      },
      custom_data: {
        booking_id: request.metadata.bookingId,
        customer_id: request.metadata.customerId,
        provider_id: request.metadata.providerId,
        ...request.metadata,
      },
    };
    
    // Add split configuration if provided
    if (request.split) {
      (invoiceData as any).split = {
        receiver: request.split.providerAccountId,
        amount: request.split.providerAmountXof,
      };
    }
    
    try {
      const response = await fetch(`${this.baseUrl}/checkout-invoice/create`, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(invoiceData),
      });
      
      const data = await response.json() as PayDunyaInvoiceResponse;
      
      if (data.response_code !== '00') {
        throw new Error(`PayDunya error: ${data.response_text}`);
      }
      
      return {
        id: data.token,
        provider: this.name,
        status: 'pending',
        amountXof: request.amountXof,
        currency: 'XOF',
        paymentUrl: data.invoice_url,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 minutes
        metadata: request.metadata,
        clientSecret: data.token, // Use token as client secret for redirect
      };
    } catch (error) {
      logger.error({ err: error, request }, 'Failed to create PayDunya invoice');
      throw error;
    }
  }
  
  async confirmPayment(paymentId: string, method: PaymentMethod): Promise<PaymentResult> {
    try {
      const response = await fetch(`${this.baseUrl}/checkout-invoice/confirm/${paymentId}`, {
        method: 'GET',
        headers: this.getHeaders(),
      });
      
      const data = await response.json() as PayDunyaConfirmResponse;
      
      const success = data.response_code === '00' && data.invoice.status === 'completed';
      
      return {
        success,
        paymentId,
        providerTransactionId: data.invoice.tokens[0],
        status: success ? 'succeeded' : 'failed',
        providerResponse: data as unknown as Record<string, unknown>,
        errorMessage: success ? undefined : data.response_text,
      };
    } catch (error) {
      logger.error({ err: error, paymentId }, 'Failed to confirm PayDunya payment');
      return {
        success: false,
        paymentId,
        status: 'failed',
        errorMessage: error instanceof Error ? error.message : 'Confirmation failed',
      };
    }
  }
  
  async createRefund(paymentId: string, amountXof: number, reason: string, metadata: Record<string, string>, idempotencyKey: string): Promise<RefundResult> {
    // PayDunya refunds require manual process or support contact
    // This is a placeholder - actual implementation depends on PayDunya's refund API
    logger.warn({ paymentId, amountXof, reason }, 'PayDunya refund requested - manual process required');
    
    return {
      success: false,
      refundId: `refund_${paymentId}_${Date.now()}`,
      amountXof,
      status: 'pending',
    };
  }
  
  async getPayoutStatus(payoutId: string): Promise<PayoutStatus> {
    // PayDunya split payouts are automatic
    // This would check the provider's sub-account balance or payout history
    return {
      id: payoutId,
      status: 'paid', // Assuming automatic split
      amountXof: 0,
      providerReference: undefined,
      completedAt: new Date(),
      failureReason: undefined,
    };
  }
  
  verifyWebhook(payload: string, signature: string): WebhookEvent | null {
    // Verify HMAC signature
    const expectedSignature = crypto
      .createHmac('sha256', this.config.privateKey)
      .update(payload)
      .digest('hex');
    
    if (signature !== expectedSignature) {
      logger.warn({ signature, expected: expectedSignature }, 'Invalid PayDunya webhook signature');
      return null;
    }
    
    try {
      const data = JSON.parse(payload);
      
      return {
        type: data.invoice?.status === 'completed' ? 'payment.succeeded' : 'payment.failed',
        paymentId: data.token,
        providerTransactionId: data.invoice?.tokens?.[0] || '',
        amountXof: data.invoice?.total_amount || 0,
        metadata: data.custom_data || {},
        timestamp: new Date(),
        rawPayload: data,
      };
    } catch (error) {
      logger.error({ err: error }, 'Failed to parse PayDunya webhook');
      return null;
    }
  }
}

// Register provider
import { PaymentProviderFactory } from '../../shared/payment-provider.js';
PaymentProviderFactory.register(new PayDunyaProvider());