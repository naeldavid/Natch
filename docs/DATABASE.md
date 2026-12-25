# Database Schema

## Overview

PostgreSQL database hosted on Supabase with Row Level Security (RLS) enabled on all tables.

## Naming Conventions

- Tables: `snake_case`, plural
- Columns: `snake_case`
- Primary keys: `id` (UUID v7)
- Foreign keys: `{table}_id`
- Timestamps: `created_at`, `updated_at` (timestamptz)
- Soft deletes: `deleted_at` (nullable)
- Enums: `{table}_{column}_enum`

## Extensions

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
```

## Custom Types

```sql
-- User roles
CREATE TYPE user_role_enum AS ENUM ('customer', 'provider', 'admin');

-- Provider verification status
CREATE TYPE provider_verification_status_enum AS ENUM (
    'unverified',
    'pending_verification',
    'verified',
    'suspended'
);

-- Booking status
CREATE TYPE booking_status_enum AS ENUM (
    'pending',
    'confirmed',
    'in_progress',
    'completed',
    'cancelled_by_customer',
    'cancelled_by_provider',
    'cancelled_by_admin',
    'disputed'
);

-- Payment status
CREATE TYPE payment_status_enum AS ENUM (
    'pending',
    'processing',
    'succeeded',
    'failed',
    'cancelled',
    'refunded',
    'partially_refunded'
);

-- Payout status
CREATE TYPE payout_status_enum AS ENUM (
    'pending',
    'processing',
    'paid',
    'failed',
    'cancelled'
);

-- Commission calculation basis (only 'global' for initial launch per business requirements)
CREATE TYPE commission_basis_enum AS ENUM ('global');

-- Message type
CREATE TYPE message_type_enum AS ENUM ('text', 'image', 'system', 'booking_update');

-- Notification type
CREATE TYPE notification_type_enum AS ENUM (
    'booking_request',
    'booking_confirmed',
    'booking_cancelled',
    'booking_completed',
    'payment_received',
    'payout_initiated',
    'payout_completed',
    'payout_failed',
    'new_message',
    'new_review',
    'verification_update',
    'system_announcement'
);

-- Report reason
CREATE TYPE report_reason_enum AS ENUM (
    'spam',
    'fraud',
    'inappropriate_content',
    'no_show',
    'poor_quality',
    'payment_issue',
    'harassment',
    'other'
);

-- Dispute status
CREATE TYPE dispute_status_enum AS ENUM (
    'open',
    'under_review',
    'resolved_customer',
    'resolved_provider',
    'resolved_split',
    'closed'
);
```

## Tables

### 1. users

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    email_verified BOOLEAN DEFAULT FALSE,
    phone VARCHAR(20),
    phone_verified BOOLEAN DEFAULT FALSE,
    password_hash VARCHAR(255), -- Nullable for Apple Sign In
    apple_user_id VARCHAR(255) UNIQUE, -- For Sign in with Apple
    role user_role_enum NOT NULL DEFAULT 'customer',
    is_active BOOLEAN DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_apple_user_id ON users(apple_user_id);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_is_active ON users(is_active);
```

### 2. user_profiles

```sql
CREATE TABLE user_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    avatar_url VARCHAR(500),
    date_of_birth DATE,
    gender VARCHAR(20),
    preferred_language VARCHAR(10) DEFAULT 'fr',
    timezone VARCHAR(50) DEFAULT 'Africa/Dakar',
    notification_preferences JSONB DEFAULT '{
        "push": true,
        "email": true,
        "sms": false,
        "booking_updates": true,
        "messages": true,
        "promotions": false,
        "payouts": true
    }'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_user_profiles_name ON user_profiles(first_name, last_name);
```

### 3. provider_profiles

```sql
CREATE TABLE provider_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    business_name VARCHAR(200),
    description TEXT,
    verification_status provider_verification_status_enum DEFAULT 'unverified',
    verification_submitted_at TIMESTAMPTZ,
    verification_approved_at TIMESTAMPTZ,
    verification_rejected_at TIMESTAMPTZ,
    verification_rejection_reason TEXT,
    verified_by_admin_id UUID REFERENCES users(id),
    average_rating DECIMAL(3,2) DEFAULT 0.00,
    total_reviews INTEGER DEFAULT 0,
    total_completed_bookings INTEGER DEFAULT 0,
    response_time_minutes INTEGER DEFAULT 0,
    is_available BOOLEAN DEFAULT TRUE,
    coverage_radius_km INTEGER DEFAULT 50, -- Service radius from base location
    base_latitude DECIMAL(10,8),
    base_longitude DECIMAL(11,8),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_provider_profiles_verification ON provider_profiles(verification_status);
CREATE INDEX idx_provider_profiles_location ON provider_profiles(base_latitude, base_longitude);
CREATE INDEX idx_provider_profiles_available ON provider_profiles(is_available) WHERE is_available = TRUE;
```

### 4. provider_verification_documents

```sql
CREATE TABLE provider_verification_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id) ON DELETE CASCADE,
    document_type VARCHAR(50) NOT NULL, -- 'id_card', 'business_license', 'insurance', 'certification'
    file_url VARCHAR(500) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    file_size_bytes INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'pending', -- 'pending', 'approved', 'rejected'
    reviewed_by_admin_id UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_verification_docs_provider ON provider_verification_documents(provider_id);
```

### 5. provider_payment_accounts

```sql
CREATE TABLE provider_payment_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id) ON DELETE CASCADE,
    paydunya_subaccount_id VARCHAR(100) UNIQUE, -- PayDunya sub-account ID
    account_type VARCHAR(20) NOT NULL, -- 'paydunya', 'wave', 'orange_money'
    onboarding_complete BOOLEAN DEFAULT FALSE,
    charges_enabled BOOLEAN DEFAULT FALSE,
    payouts_enabled BOOLEAN DEFAULT FALSE,
    details_submitted BOOLEAN DEFAULT FALSE,
    requirements_currently_due JSONB DEFAULT '[]'::jsonb,
    requirements_eventually_due JSONB DEFAULT '[]'::jsonb,
    requirements_past_due JSONB DEFAULT '[]'::jsonb,
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payment_accounts_provider ON provider_payment_accounts(provider_id);
CREATE INDEX idx_payment_accounts_paydunya ON provider_payment_accounts(paydunya_subaccount_id);
```

### 6. categories

```sql
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name_fr VARCHAR(100) NOT NULL,
    slug VARCHAR(100) UNIQUE NOT NULL,
    description_fr TEXT,
    icon_name VARCHAR(50), -- SF Symbol name
    image_url VARCHAR(500),
    display_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    parent_category_id UUID REFERENCES categories(id), -- For subcategories
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_categories_parent ON categories(parent_category_id);
CREATE INDEX idx_categories_active ON categories(is_active) WHERE is_active = TRUE;
```

### 7. services

```sql
CREATE TABLE services (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories(id),
    subcategory_id UUID REFERENCES categories(id),
    title_fr VARCHAR(200) NOT NULL,
    description_fr TEXT NOT NULL,
    pricing_model VARCHAR(20) NOT NULL, -- 'fixed', 'hourly', 'starting_from', 'custom_quote'
    base_price_xof INTEGER NOT NULL, -- In FCFA (smallest unit)
    hourly_rate_xof INTEGER, -- For hourly pricing
    estimated_duration_minutes INTEGER,
    is_active BOOLEAN DEFAULT TRUE,
    is_featured BOOLEAN DEFAULT FALSE,
    view_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_services_provider ON services(provider_id);
CREATE INDEX idx_services_category ON services(category_id);
CREATE INDEX idx_services_active ON services(is_active) WHERE is_active = TRUE;
CREATE INDEX idx_services_featured ON services(is_featured) WHERE is_featured = TRUE;
CREATE INDEX idx_services_search ON services USING GIN (to_tsvector('french', title_fr || ' ' || description_fr));
```

### 8. service_images

```sql
CREATE TABLE service_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    image_url VARCHAR(500) NOT NULL,
    display_order INTEGER DEFAULT 0,
    is_primary BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_service_images_service ON service_images(service_id);
```

### 9. service_options

```sql
CREATE TABLE service_options (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    name_fr VARCHAR(100) NOT NULL,
    description_fr TEXT,
    additional_price_xof INTEGER DEFAULT 0,
    is_required BOOLEAN DEFAULT FALSE,
    display_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_service_options_service ON service_options(service_id);
```

### 10. service_locations

```sql
CREATE TABLE service_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    location_type VARCHAR(20) NOT NULL, -- 'provider_travels', 'customer_visits', 'remote', 'specific_address'
    address_line_1 VARCHAR(255),
    address_line_2 VARCHAR(255),
    city VARCHAR(100),
    region VARCHAR(100),
    postal_code VARCHAR(20),
    country VARCHAR(2) DEFAULT 'SN',
    latitude DECIMAL(10,8),
    longitude DECIMAL(11,8),
    travel_fee_xof INTEGER DEFAULT 0,
    max_travel_distance_km INTEGER,
    is_primary BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_service_locations_service ON service_locations(service_id);
```

### 11. provider_availability

```sql
CREATE TABLE provider_availability (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0 = Sunday
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(provider_id, day_of_week, start_time, end_time)
);

CREATE INDEX idx_provider_availability_provider ON provider_availability(provider_id);
```

### 12. provider_unavailable_dates

```sql
CREATE TABLE provider_unavailable_dates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason VARCHAR(255),
    is_recurring BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_unavailable_dates_provider ON provider_unavailable_dates(provider_id);
CREATE INDEX idx_unavailable_dates_range ON provider_unavailable_dates(start_date, end_date);
```

### 13. bookings

```sql
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_number VARCHAR(20) UNIQUE NOT NULL, -- Human-readable: NCH-2026-001234
    customer_id UUID NOT NULL REFERENCES users(id),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id),
    service_id UUID NOT NULL REFERENCES services(id),
    status booking_status_enum DEFAULT 'pending',
    scheduled_start_at TIMESTAMPTZ NOT NULL,
    scheduled_end_at TIMESTAMPTZ NOT NULL,
    actual_start_at TIMESTAMPTZ,
    actual_end_at TIMESTAMPTZ,
    service_address_id UUID REFERENCES booking_addresses(id),
    customer_notes TEXT,
    provider_notes TEXT,
    cancellation_reason TEXT,
    cancelled_by UUID REFERENCES users(id),
    cancelled_at TIMESTAMPTZ,
    confirmed_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    dispute_id UUID, -- Set if dispute opened
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_bookings_customer ON bookings(customer_id);
CREATE INDEX idx_bookings_provider ON bookings(provider_id);
CREATE INDEX idx_bookings_service ON bookings(service_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_bookings_scheduled ON bookings(scheduled_start_at);
CREATE INDEX idx_bookings_number ON bookings(booking_number);
```

### 14. booking_status_history

```sql
CREATE TABLE booking_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    from_status booking_status_enum,
    to_status booking_status_enum NOT NULL,
    changed_by UUID NOT NULL REFERENCES users(id),
    reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_status_history_booking ON booking_status_history(booking_id);
```

### 15. booking_addresses

```sql
CREATE TABLE booking_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(50), -- 'home', 'work', 'other'
    recipient_name VARCHAR(200),
    phone VARCHAR(20),
    address_line_1 VARCHAR(255) NOT NULL,
    address_line_2 VARCHAR(255),
    city VARCHAR(100) NOT NULL,
    region VARCHAR(100),
    postal_code VARCHAR(20),
    country VARCHAR(2) DEFAULT 'SN',
    latitude DECIMAL(10,8),
    longitude DECIMAL(11,8),
    is_default BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_booking_addresses_user ON booking_addresses(user_id);
```

### 16. payments

```sql
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id),
    paydunya_invoice_token VARCHAR(100) UNIQUE NOT NULL, -- PayDunya invoice token
    paydunya_transaction_id VARCHAR(100), -- PayDunya transaction ID
    amount_xof INTEGER NOT NULL, -- Total paid by customer
    currency VARCHAR(3) DEFAULT 'XOF',
    status payment_status_enum DEFAULT 'pending',
    payment_method_type VARCHAR(50), -- 'orange_money', 'wave', 'card', 'bank_transfer'
    customer_email VARCHAR(255),
    customer_phone VARCHAR(20),
    fees_xof INTEGER DEFAULT 0, -- Payment provider fees
    net_amount_xof INTEGER NOT NULL, -- Amount after payment provider fees
    commission_rate DECIMAL(5,4) NOT NULL, -- e.g., 0.1000 for 10%
    commission_amount_xof INTEGER NOT NULL,
    provider_amount_xof INTEGER NOT NULL,
    metadata JSONB DEFAULT '{}'::jsonb,
    paid_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    failure_reason TEXT,
    refunded_amount_xof INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payments_booking ON payments(booking_id);
CREATE INDEX idx_payments_paydunya_token ON payments(paydunya_invoice_token);
CREATE INDEX idx_payments_status ON payments(status);
```

### 17. payment_events

```sql
CREATE TABLE payment_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
    paydunya_event_id VARCHAR(100) UNIQUE NOT NULL,
    event_type VARCHAR(100) NOT NULL, -- 'invoice.created', 'invoice.paid', 'invoice.failed', 'split.completed'
    payload JSONB NOT NULL,
    processed BOOLEAN DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payment_events_payment ON payment_events(payment_id);
CREATE INDEX idx_payment_events_paydunya ON payment_events(paydunya_event_id);
CREATE INDEX idx_payment_events_processed ON payment_events(processed) WHERE processed = FALSE;
```

### 18. commissions

```sql
CREATE TABLE commissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID UNIQUE NOT NULL REFERENCES payments(id),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id),
    calculation_basis commission_basis_enum DEFAULT 'global',
    rate DECIMAL(5,4) NOT NULL, -- e.g., 0.1000 for 10%
    base_amount_xof INTEGER NOT NULL, -- Amount commission calculated on
    commission_amount_xof INTEGER NOT NULL,
    status VARCHAR(20) DEFAULT 'pending', -- 'pending', 'collected', 'refunded'
    collected_at TIMESTAMPTZ,
    refunded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_commissions_provider ON commissions(provider_id);
CREATE INDEX idx_commissions_booking ON commissions(booking_id);
CREATE INDEX idx_commissions_status ON commissions(status);
```

### 19. payouts

```sql
CREATE TABLE payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id),
    payment_id UUID NOT NULL REFERENCES payments(id),
    stripe_transfer_id VARCHAR(100) UNIQUE,
    amount_xof INTEGER NOT NULL,
    currency VARCHAR(3) DEFAULT 'XOF',
    status payout_status_enum DEFAULT 'pending',
    initiated_at TIMESTAMPTZ DEFAULT NOW(),
    paid_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    failure_reason TEXT,
    retry_count INTEGER DEFAULT 0,
    last_retry_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payouts_provider ON payouts(provider_id);
CREATE INDEX idx_payouts_payment ON payouts(payment_id);
CREATE INDEX idx_payouts_stripe_transfer ON payouts(stripe_transfer_id);
CREATE INDEX idx_payouts_status ON payouts(status);
```

### 20. refunds

```sql
CREATE TABLE refunds (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID NOT NULL REFERENCES payments(id),
    booking_id UUID NOT NULL REFERENCES bookings(id),
    stripe_refund_id VARCHAR(100) UNIQUE,
    amount_xof INTEGER NOT NULL,
    reason VARCHAR(100), -- 'customer_request', 'provider_cancelled', 'admin_action', 'dispute_resolution'
    status VARCHAR(20) DEFAULT 'pending', -- 'pending', 'succeeded', 'failed', 'cancelled'
    initiated_by UUID REFERENCES users(id),
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_refunds_payment ON refunds(payment_id);
CREATE INDEX idx_refunds_booking ON refunds(booking_id);
```

### 21. disputes

```sql
CREATE TABLE disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id),
    opened_by UUID NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    evidence_urls JSONB DEFAULT '[]'::jsonb,
    status dispute_status_enum DEFAULT 'open',
    assigned_admin_id UUID REFERENCES users(id),
    resolution TEXT,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_disputes_booking ON disputes(booking_id);
CREATE INDEX idx_disputes_status ON disputes(status);
```

### 22. conversations

```sql
CREATE TABLE conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID REFERENCES bookings(id), -- Nullable for general inquiries
    subject VARCHAR(200),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_conversations_booking ON conversations(booking_id);
```

### 23. conversation_participants

```sql
CREATE TABLE conversation_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    left_at TIMESTAMPTZ,
    is_muted BOOLEAN DEFAULT FALSE,
    unread_count INTEGER DEFAULT 0,
    UNIQUE(conversation_id, user_id)
);

CREATE INDEX idx_conv_participants_user ON conversation_participants(user_id);
```

### 24. messages

```sql
CREATE TABLE messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES users(id),
    message_type message_type_enum DEFAULT 'text',
    content TEXT,
    image_url VARCHAR(500),
    reply_to_message_id UUID REFERENCES messages(id),
    is_read BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    is_system BOOLEAN DEFAULT FALSE,
    system_event_type VARCHAR(50), -- 'booking_confirmed', 'booking_cancelled', etc.
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_messages_conversation ON messages(conversation_id, created_at DESC);
CREATE INDEX idx_messages_sender ON messages(sender_id);
```

### 25. notifications

```sql
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type notification_type_enum NOT NULL,
    title_fr VARCHAR(200) NOT NULL,
    body_fr TEXT NOT NULL,
    data JSONB DEFAULT '{}'::jsonb,
    is_read BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_notifications_user ON notifications(user_id, created_at DESC);
CREATE INDEX idx_notifications_unread ON notifications(user_id, is_read) WHERE is_read = FALSE;
```

### 26. favorites

```sql
CREATE TABLE favorites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_id UUID REFERENCES services(id) ON DELETE CASCADE,
    provider_id UUID REFERENCES provider_profiles(user_id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(customer_id, service_id),
    UNIQUE(customer_id, provider_id),
    CHECK (service_id IS NOT NULL OR provider_id IS NOT NULL)
);

CREATE INDEX idx_favorites_customer ON favorites(customer_id);
```

### 27. reviews

```sql
CREATE TABLE reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID UNIQUE NOT NULL REFERENCES bookings(id),
    customer_id UUID NOT NULL REFERENCES users(id),
    provider_id UUID NOT NULL REFERENCES provider_profiles(user_id),
    service_id UUID NOT NULL REFERENCES services(id),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment_fr TEXT,
    provider_response_fr TEXT,
    provider_responded_at TIMESTAMPTZ,
    is_public BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_reviews_provider ON reviews(provider_id);
CREATE INDEX idx_reviews_booking ON reviews(booking_id);
CREATE INDEX idx_reviews_customer ON reviews(customer_id);
```

### 28. reports

```sql
CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID NOT NULL REFERENCES users(id),
    reported_user_id UUID REFERENCES users(id),
    reported_service_id UUID REFERENCES services(id),
    reported_provider_id UUID REFERENCES provider_profiles(user_id),
    reason report_reason_enum NOT NULL,
    description TEXT,
    evidence_urls JSONB DEFAULT '[]'::jsonb,
    status VARCHAR(20) DEFAULT 'pending', -- 'pending', 'under_review', 'resolved', 'dismissed'
    reviewed_by_admin_id UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    resolution TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_reports_reporter ON reports(reporter_id);
CREATE INDEX idx_reports_reported_user ON reports(reported_user_id);
CREATE INDEX idx_reports_status ON reports(status);
```

### 29. support_tickets

```sql
CREATE TABLE support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    subject VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(50), -- 'billing', 'technical', 'account', 'dispute', 'other'
    priority VARCHAR(20) DEFAULT 'normal', -- 'low', 'normal', 'high', 'urgent'
    status VARCHAR(20) DEFAULT 'open', -- 'open', 'in_progress', 'waiting_customer', 'resolved', 'closed'
    assigned_admin_id UUID REFERENCES users(id),
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_support_tickets_user ON support_tickets(user_id);
CREATE INDEX idx_support_tickets_status ON support_tickets(status);
```

### 30. commission_rules

```sql
-- Only global commission rules supported in initial launch (per business requirements)
-- Category/provider specific overrides reserved for future phases
CREATE TABLE commission_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    rate DECIMAL(5,4) NOT NULL, -- e.g., 0.1000 for 10%
    basis commission_basis_enum DEFAULT 'global',
    priority INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    effective_from DATE DEFAULT CURRENT_DATE,
    effective_to DATE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_commission_rules_active ON commission_rules(is_active, effective_from, effective_to);
```

### 31. promotional_campaigns

```sql
CREATE TABLE promotional_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description TEXT,
    discount_type VARCHAR(20), -- 'percentage', 'fixed_amount'
    discount_value INTEGER NOT NULL, -- Percentage (basis points) or XOF
    code VARCHAR(50) UNIQUE,
    max_uses INTEGER,
    used_count INTEGER DEFAULT 0,
    applies_to VARCHAR(20), -- 'all', 'category', 'service', 'provider', 'new_customer'
    target_id UUID, -- Category, service, or provider ID
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_promo_campaigns_code ON promotional_campaigns(code);
CREATE INDEX idx_promo_campaigns_active ON promotional_campaigns(is_active, starts_at, ends_at);
```

### 32. audit_logs

```sql
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES users(id),
    actor_role user_role_enum,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address VARCHAR(45),
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_actor ON audit_logs(actor_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);
```

### 33. platform_settings

```sql
CREATE TABLE platform_settings (
    key VARCHAR(100) PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT,
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Default settings
INSERT INTO platform_settings (key, value, description) VALUES
('global_commission_rate', '0.1000', 'Global platform commission rate (10%)'),
('currency', '"XOF"', 'Platform currency'),
('country', '"SN"', 'Platform country (ISO 3166-1 alpha-2)'),
('timezone', '"Africa/Dakar"', 'Platform timezone'),
('supported_languages', '["fr"]', 'Supported languages'),
('min_payout_amount_xof', '1000', 'Minimum payout amount in FCFA'),
('max_booking_advance_days', '90', 'Maximum days in advance for booking'),
('booking_cancellation_window_hours', '24', 'Hours before booking to cancel without penalty'),
('platform_name', '"Natch"', 'Platform display name'),
('platform_support_email', '"support@natch.sn"', 'Support contact email');
```

## Row Level Security Policies

### Users
```sql
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Users can read their own record
CREATE POLICY "Users can read own profile" ON users
    FOR SELECT USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON users
    FOR UPDATE USING (auth.uid() = id);

-- Admins can read all users
CREATE POLICY "Admins can read all users" ON users
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Provider Profiles
```sql
ALTER TABLE provider_profiles ENABLE ROW LEVEL SECURITY;

-- Providers can read/update their own profile
CREATE POLICY "Providers can manage own profile" ON provider_profiles
    FOR ALL USING (user_id = auth.uid());

-- Customers can read verified providers
CREATE POLICY "Customers can read verified providers" ON provider_profiles
    FOR SELECT USING (verification_status = 'verified');

-- Admins can read all
CREATE POLICY "Admins can read all providers" ON provider_profiles
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Services
```sql
ALTER TABLE services ENABLE ROW LEVEL SECURITY;

-- Providers can manage their own services
CREATE POLICY "Providers can manage own services" ON services
    FOR ALL USING (provider_id = auth.uid());

-- Customers can read active services from verified providers
CREATE POLICY "Customers can read active services" ON services
    FOR SELECT USING (
        is_active = TRUE
        AND EXISTS (
            SELECT 1 FROM provider_profiles
            WHERE user_id = services.provider_id
            AND verification_status = 'verified'
        )
    );

-- Admins can read all
CREATE POLICY "Admins can read all services" ON services
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Bookings
```sql
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;

-- Customers can read their own bookings
CREATE POLICY "Customers can read own bookings" ON bookings
    FOR SELECT USING (customer_id = auth.uid());

-- Providers can read their own bookings
CREATE POLICY "Providers can read own bookings" ON bookings
    FOR SELECT USING (provider_id = auth.uid());

-- Customers can create bookings
CREATE POLICY "Customers can create bookings" ON bookings
    FOR INSERT WITH CHECK (customer_id = auth.uid());

-- Providers can update their bookings (status changes)
CREATE POLICY "Providers can update own bookings" ON bookings
    FOR UPDATE USING (provider_id = auth.uid());

-- Admins can read all
CREATE POLICY "Admins can read all bookings" ON bookings
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Payments
```sql
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

-- Customers can read their own payments
CREATE POLICY "Customers can read own payments" ON payments
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM bookings WHERE id = payments.booking_id AND customer_id = auth.uid())
    );

-- Providers can read payments for their bookings
CREATE POLICY "Providers can read own payments" ON payments
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM bookings WHERE id = payments.booking_id AND provider_id = auth.uid())
    );

-- Admins can read all
CREATE POLICY "Admins can read all payments" ON payments
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Commissions
```sql
ALTER TABLE commissions ENABLE ROW LEVEL SECURITY;

-- Providers can read their own commissions
CREATE POLICY "Providers can read own commissions" ON commissions
    FOR SELECT USING (provider_id = auth.uid());

-- Admins can read all
CREATE POLICY "Admins can read all commissions" ON commissions
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Payouts
```sql
ALTER TABLE payouts ENABLE ROW LEVEL SECURITY;

-- Providers can read their own payouts
CREATE POLICY "Providers can read own payouts" ON payouts
    FOR SELECT USING (provider_id = auth.uid());

-- Admins can read all
CREATE POLICY "Admins can read all payouts" ON payouts
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM users WHERE id = auth.uid() AND role = 'admin')
    );
```

### Conversations & Messages
```sql
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- Participants can read their conversations
CREATE POLICY "Participants can read conversations" ON conversations
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = conversations.id AND user_id = auth.uid()
        )
    );

-- Participants can read messages in their conversations
CREATE POLICY "Participants can read messages" ON messages
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = messages.conversation_id AND user_id = auth.uid()
        )
    );

-- Participants can send messages
CREATE POLICY "Participants can send messages" ON messages
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM conversation_participants
            WHERE conversation_id = messages.conversation_id AND user_id = auth.uid()
        )
        AND sender_id = auth.uid()
    );
```

### Reviews
```sql
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

-- Anyone can read public reviews
CREATE POLICY "Public reviews readable" ON reviews
    FOR SELECT USING (is_public = TRUE);

-- Customers can create reviews for their completed bookings
CREATE POLICY "Customers can create reviews" ON reviews
    FOR INSERT WITH CHECK (
        customer_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM bookings
            WHERE id = reviews.booking_id
            AND customer_id = auth.uid()
            AND status = 'completed'
        )
    );

-- Providers can respond to their reviews
CREATE POLICY "Providers can respond to reviews" ON reviews
    FOR UPDATE USING (provider_id = auth.uid());
```

## Triggers & Functions

### Updated At Trigger

```sql
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Apply to all tables with updated_at
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_profiles_updated_at BEFORE UPDATE ON user_profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ... repeat for all tables with updated_at
```

### Booking Number Generation

```sql
CREATE OR REPLACE FUNCTION generate_booking_number()
RETURNS TRIGGER AS $$
DECLARE
    year TEXT := TO_CHAR(NOW(), 'YYYY');
    seq INTEGER;
BEGIN
    SELECT COALESCE(MAX(CAST(SPLIT_PART(booking_number, '-', 3) AS INTEGER)), 0) + 1
    INTO seq
    FROM bookings
    WHERE booking_number LIKE 'NCH-' || year || '-%';
    
    NEW.booking_number := 'NCH-' || year || '-' || LPAD(seq::TEXT, 6, '0');
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER generate_booking_number_trigger
    BEFORE INSERT ON bookings
    FOR EACH ROW EXECUTE FUNCTION generate_booking_number();
```

### Commission Calculation on Payment Success (PayDunya Webhook Handler)

```sql
-- This function is called from the PayDunya webhook handler after verified payment
CREATE OR REPLACE FUNCTION process_paydunya_payment_success(
    p_payment_id UUID,
    p_paydunya_transaction_id VARCHAR,
    p_amount_xof INTEGER,
    p_booking_id UUID
)
RETURNS VOID AS $$
DECLARE
    v_commission_rate DECIMAL(5,4);
    v_commission_amount INTEGER;
    v_provider_amount INTEGER;
    v_provider_id UUID;
BEGIN
    -- Get global commission rate from settings
    SELECT (value->>0)::DECIMAL(5,4) INTO v_commission_rate
    FROM platform_settings WHERE key = 'global_commission_rate';
    
    -- Get provider ID
    SELECT provider_id INTO v_provider_id
    FROM bookings WHERE id = p_booking_id;
    
    -- Calculate
    v_commission_amount := (p_amount_xof * v_commission_rate)::INTEGER;
    v_provider_amount := p_amount_xof - v_commission_amount;
    
    -- Update payment with calculated values
    UPDATE payments SET
        commission_rate = v_commission_rate,
        commission_amount_xof = v_commission_amount,
        provider_amount_xof = v_provider_amount,
        status = 'succeeded',
        paid_at = NOW(),
        paydunya_transaction_id = p_paydunya_transaction_id
    WHERE id = p_payment_id;
    
    -- Create commission record
    INSERT INTO commissions (payment_id, booking_id, provider_id, calculation_basis, rate, base_amount_xof, commission_amount_xof, status, collected_at)
    VALUES (p_payment_id, p_booking_id, v_provider_id, 'global', v_commission_rate, p_amount_xof, v_commission_amount, 'collected', NOW());
    
    -- Create payout record (immediate payout per business requirements)
    INSERT INTO payouts (provider_id, payment_id, amount_xof, status, initiated_at)
    VALUES (v_provider_id, p_payment_id, v_provider_amount, 'pending', NOW());
END;
$$ language 'plpgsql';
```

## Indexes Summary

Key indexes for performance:
- All foreign keys indexed
- Composite indexes for common query patterns
- Partial indexes for filtered queries (e.g., active records)
- GIN index for full-text search on services
- Geospatial indexes for location-based queries (PostGIS if needed)

## Migrations

Migrations managed via Supabase CLI:
```bash
supabase migration new <name>
supabase db push
supabase db reset
```

Migration files stored in `supabase/migrations/`.