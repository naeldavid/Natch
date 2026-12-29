/**
 * Payment adapter registration.
 *
 * The PayDunya adapter is always registered (it reports isConfigured=false
 * when credentials are missing, and payment creation is then refused).
 *
 * The MOCK adapter is registered only outside production; its constructor
 * throws in production as a second line of defense.
 */

import { config } from '../../../config/index.js';
import { registerPaymentProvider } from '../../../shared/payment-provider.js';
import { PayDunyaProvider } from './paydunya-provider.js';
import { MockPaymentProvider } from './mock-provider.js';

registerPaymentProvider(new PayDunyaProvider());

if (!config.isProduction) {
  registerPaymentProvider(new MockPaymentProvider());
}