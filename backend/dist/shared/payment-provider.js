import { config } from '../config/index.js';
export class PaymentProvider {
    generateIdempotencyKey(prefix) {
        return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    }
}
export class PaymentProviderFactory {
    static providers = new Map();
    static register(provider) {
        this.providers.set(provider.name, provider);
    }
    static get(name) {
        return this.providers.get(name);
    }
    static getDefault() {
        const providerName = config.payment.defaultProvider || 'paydunya';
        const provider = this.providers.get(providerName);
        if (!provider) {
            throw new Error(`Default payment provider '${providerName}' not registered`);
        }
        return provider;
    }
    static getAll() {
        return Array.from(this.providers.values());
    }
}
//# sourceMappingURL=payment-provider.js.map