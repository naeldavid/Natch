# Payment Providers - Senegal Market Analysis

## Market Context
- **Country**: Senegal
- **Currency**: XOF (FCFA)
- **Language**: French
- **Regulation**: BCEAO (Banque Centrale des États de l'Afrique de l'Ouest)

## Available Payment Providers

### 1. PayDunya (RECOMMENDED PRIMARY)
**Website**: https://paydunya.com
**Coverage**: Senegal, Ivory Coast, Benin, Burkina Faso, Mali
**Methods**: Orange Money, Wave, Moov Money, Card (Visa/Mastercard), Bank Transfer
**Features**:
- ✅ Marketplace/Split payments support
- ✅ Automatic provider payouts
- ✅ Webhook notifications
- ✅ Sandbox environment
- ✅ French documentation
- ✅ Local support
- ✅ PCI DSS compliant

**API Model**:
- Direct charge with `split` parameter for marketplace
- Webhook for payment confirmation
- Automatic split settlement to sub-accounts
- Sub-account onboarding via API

**Integration Status**: 
- Requires business registration in Senegal
- KYC required for production
- Sandbox available for development

### 2. Wave (Mobile Money)
**Website**: https://wave.com
**Coverage**: Senegal, Ivory Coast
**Methods**: Wave wallet
**Features**:
- ✅ High adoption in Senegal
- ✅ Business API available
- ✅ QR code payments
- ⚠️ Limited marketplace/split functionality
- ⚠️ Payout to Wave wallets only

**Integration Status**: 
- Requires Wave Business account
- API access by application

### 3. Orange Money
**Website**: https://orange.com/sn/orange-money
**Coverage**: Senegal and 17 African countries
**Methods**: Orange Money wallet
**Features**:
- ✅ Largest mobile money network
- ✅ Merchant API
- ⚠️ Complex integration
- ⚠️ Limited split payment support
- ⚠️ Payout to Orange Money wallets only

**Integration Status**:
- Requires Orange Money Merchant partnership
- Contract negotiation required

### 4. CinetPay
**Website**: https://cinetpay.com
**Coverage**: 10+ Francophone African countries
**Methods**: Orange Money, Wave, MTN MoMo, Card, Bank Transfer
**Features**:
- ✅ Multi-country
- ✅ Marketplace features
- ✅ French support
- ✅ Sandbox available

### 5. Stripe Connect
**Status**: ❌ **NOT SUITABLE** for Senegal-incorporated business
- Stripe Connect not available for Senegal entities
- Requires US/EU/UK incorporation for marketplace model
- Would require complex legal structure (holding company)
- Not recommended for initial launch

## Recommended Architecture

### Payment Abstraction Layer
```swift
protocol PaymentProvider {
    var name: String { get }
    var supportedMethods: [PaymentMethod] { get }
    func createPaymentIntent(_ request: PaymentRequest) async throws -> PaymentIntent
    func confirmPayment(_ intentId: String, _ method: PaymentMethod) async throws -> PaymentResult
    func createRefund(_ paymentId: String, _ amount: Int) async throws -> RefundResult
    func getProviderPayoutStatus(_ payoutId: String) async throws -> PayoutStatus
}
```

### Marketplace Flow (PayDunya Model)
1. Customer selects service → creates booking
2. Backend creates PayDunya invoice with `split` configuration
3. Customer pays via preferred method (Orange Money, Wave, Card)
4. PayDunya webhook confirms payment
5. PayDunya automatically splits: Platform commission → Platform account, Provider amount → Provider sub-account
6. Provider receives funds in their PayDunya sub-account
7. Provider initiates withdrawal to bank/mobile money

### Implementation Priority
1. **Phase 1**: PayDunya sandbox integration (primary)
2. **Phase 2**: Wave direct integration (high adoption)
3. **Phase 3**: Orange Money via PayDunya (covered)
4. **Fallback**: CinetPay if PayDunya issues

## Required Credentials (Production)
- PayDunya: MasterKey, PrivateKey, PublicKey, Token
- Wave: API Key, Merchant ID
- Orange Money: Client ID, Client Secret, Merchant ID

## Development Approach
1. Build provider-agnostic abstraction in backend
2. Implement PayDunya adapter first (sandbox)
3. Create iOS payment UI with provider selection
4. Handle webhook verification server-side
5. Never trust client-reported payment status
6. All commission calculations server-side