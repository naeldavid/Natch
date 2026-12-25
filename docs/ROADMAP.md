# Development Roadmap

## Phase 1: Discovery & Architecture (Week 1-2) ✅

- [x] Inspect development environment
- [x] Define technology stack
- [x] Create project structure
- [x] Document architecture (ARCHITECTURE.md)
- [x] Design database schema (DATABASE.md)
- [x] Define API contracts (API.md)
- [x] Establish design system (DESIGN_SYSTEM.md)
- [x] Create roadmap (ROADMAP.md)

**Deliverables:** All documentation complete, project initialized

---

## Phase 2: Foundation (Week 3-5) ✅ (Completed)

### 2.1 Backend Setup
- [ ] Initialize Node.js/TypeScript project
- [ ] Configure Supabase client
- [ ] Set up database migrations
- [ ] Implement authentication (Supabase Auth)
- [ ] Create user roles & RLS policies
- [ ] Set up Stripe Connect integration
- [ ] Configure webhook endpoints
- [ ] Implement error handling & logging
- [ ] Set up CI/CD pipeline

### 2.2 iOS Project Setup
- [ ] Create Xcode project (Swift Package Manager)
- [ ] Configure build settings (deployment target iOS 18+)
- [ ] Set up SwiftData models
- [ ] Implement dependency injection container
- [ ] Create design system components
- [ ] Set up navigation (Coordinator pattern)
- [ ] Configure networking layer (URLSession + async/await)
- [ ] Set up Keychain for token storage
- [ ] Implement authentication flow

### 2.3 Admin Dashboard Setup
- [ ] Initialize Vite + React + TypeScript
- [ ] Configure Tailwind with design tokens
- [ ] Set up React Router
- [ ] Configure React Query
- [ ] Create component library
- [ ] Implement auth flow
- [ ] Set up layout (sidebar, header)

### 2.4 Shared Package
- [ ] Create TypeScript types from OpenAPI
- [ ] Generate Swift models from OpenAPI
- [ ] Shared validation schemas (Zod)

**Deliverables:** Running backend, iOS app shell, admin dashboard shell, shared types

---

## Phase 3: Customer Marketplace (Week 6-10) 🔄 (In Progress)

### 3.1 Core Marketplace
- [ ] Category browsing (hierarchical)
- [ ] Service search & filtering
- [ ] Service detail page
- [ ] Provider profile view
- [ ] Favorites (services & providers)
- [ ] Recently viewed

### 3.2 Booking Flow
- [ ] Availability calendar
- [ ] Time slot selection
- [ ] Address selection/entry
- [ ] Booking summary
- [ ] Payment integration (PayDunya)
- [ ] Booking confirmation

### 3.3 User Account
- [ ] Registration (email, Apple)
- [ ] Login/logout
- [ ] Profile management
- [ ] Address book
- [ ] Notification settings
- [ ] Account deletion

### 3.4 Booking Management
- [ ] My bookings list
- [ ] Booking details
- [ ] Cancellation
- [ ] Rescheduling
- [ ] Booking history

**Deliverables:** Complete customer marketplace experience

---

## Phase 4: Provider Platform (Week 11-15)

### 4.1 Provider Onboarding
- [ ] Provider registration
- [ ] Verification document upload
- [ ] PayDunya sub-account onboarding
- [ ] Profile completion

### 4.2 Service Management
- [ ] Create/edit/delete services
- [ ] Service images upload
- [ ] Pricing models (fixed, hourly, starting_from, custom_quote)
- [ ] Service options
- [ ] Service locations
- [ ] Availability calendar (weekly + exceptions)

### 4.3 Booking Management
- [ ] Dashboard (today, pending, upcoming)
- [ ] Accept/reject requests
- [ ] Update booking status
- [ ] Start/complete bookings
- [ ] Cancellation handling

### 4.4 Earnings & Payouts
- [ ] Earnings dashboard
- [ ] Transaction history
- [ ] Payout tracking
- [ ] Commission breakdown
- [ ] Payout history

### 4.5 Communication
- [ ] In-app messaging
- [ ] Push notifications
- [ ] Review responses

**Deliverables:** Complete provider dashboard

---

## Phase 5: Payments & Financial Operations (Week 16-19)

### 5.1 PayDunya Integration
- [ ] PayDunya sandbox setup and credentials
- [ ] PayDunya invoice creation with split configuration
- [ ] PayDunya webhook endpoint with signature verification
- [ ] Sub-account onboarding for providers

### 5.2 Payment Processing
- [ ] PayDunya invoice creation with split configuration
- [ ] Customer payment confirmation via webhook
- [ ] Server-side payment verification (HMAC signature)
- [ ] Commission calculation (global rate from platform_settings)
- [ ] Commission recording

### 5.3 Payouts
- [ ] Automatic payout initiation (immediate after payment)
- [ ] PayDunya split settlement to provider sub-accounts
- [ ] Payout status tracking
- [ ] Failed payout handling & retry
- [ ] Idempotency guarantees

### 5.4 Refunds & Disputes
- [ ] Customer refund requests via PayDunya
- [ ] Provider refunds
- [ ] Admin refunds
- [ ] Dispute management
- [ ] Chargeback handling via PayDunya

### 5.5 Financial Reporting
- [ ] Platform revenue tracking
- [ ] Provider earnings reports
- [ ] Reconciliation reports
- [ ] Audit trail

**Deliverables:** Production-ready payment system

---

## Phase 6: Administration Dashboard (Week 20-24)

### 6.1 User Management
- [ ] User list & search
- [ ] User details & actions
- [ ] Suspend/reactivate
- [ ] Role management

### 6.2 Provider Verification
- [ ] Verification queue
- [ ] Document review
- [ ] Approve/reject with reasons

### 6.3 Marketplace Management
- [ ] Category CRUD
- [ ] Service moderation
- [ ] Featured services
- [ ] Promotional campaigns

### 6.4 Financial Management
- [ ] Commission rate configuration
- [ ] Transaction monitoring
- [ ] Payout monitoring
- [ ] Revenue analytics
- [ ] Export reports

### 6.5 Booking Management
- [ ] All bookings view
- [ ] Dispute resolution
- [ ] Cancellation oversight

### 6.6 Platform Management
- [ ] Support tickets
- [ ] Announcements
- [ ] Notification templates
- [ ] Policy management
- [ ] Audit logs

**Deliverables:** Complete admin dashboard

---

## Phase 7: Communication & Advanced Features (Week 25-28)

### 7.1 Real-time Messaging
- [ ] Conversation list
- [ ] Message thread
- [ ] Image attachments
- [ ] Push notifications
- [ ] Read receipts
- [ ] Booking context in chat

### 7.2 Notifications
- [ ] In-app notification center
- [ ] Push notifications (APNs)
- [ ] Email notifications
- [ ] Notification preferences
- [ ] System announcements

### 7.3 Reviews & Ratings
- [ ] Review creation (post-booking)
- [ ] Provider responses
- [ ] Review display
- [ ] Rating calculations

### 7.4 Trust & Safety
- [ ] Reporting system
- [ ] Blocking users
- [ ] Content moderation
- [ ] Fraud detection basics

### 7.5 Analytics
- [ ] Platform metrics dashboard
- [ ] Provider analytics
- [ ] Conversion funnels
- [ ] Retention cohorts

**Deliverables:** Complete feature set

---

## Phase 8: Testing & Refinement (Week 29-32)

### 8.1 Automated Testing
- [ ] Backend unit tests (>80% coverage)
- [ ] Backend integration tests
- [ ] API contract tests
- [ ] iOS unit tests
- [ ] iOS UI tests (critical flows)
- [ ] Admin dashboard tests
- [ ] E2E tests (Playwright)

### 8.2 Manual Testing
- [ ] iPhone 16 Pro (current)
- [ ] iPhone 16 (standard)
- [ ] iPhone SE (small screen)
- [ ] iPad (regular size class)
- [ ] Light/Dark mode
- [ ] Dynamic Type (AX1-AX5)
- [ ] VoiceOver
- [ ] Poor network (Link Conditioner)
- [ ] Offline scenarios

### 8.3 Performance
- [ ] Launch time < 2s
- [ ] 60fps scrolling
- [ ] Image loading optimization
- [ ] Memory usage < 150MB
- [ ] Battery impact minimal

### 8.4 Security Audit
- [ ] OWASP MASVS checklist
- [ ] Penetration testing
- [ ] Dependency audit
- [ ] Secrets scan
- [ ] RLS policy verification

### 8.5 Bug Fixes & Polish
- [ ] Critical bugs: 0
- [ ] High bugs: < 5
- [ ] Medium bugs: < 20
- [ ] UI polish pass
- [ ] Copy review (French)

**Deliverables:** Release candidate

---

## Phase 9: Production Preparation (Week 33-36)

### 9.1 Deployment
- [ ] Production Supabase project
- [ ] Production Stripe account
- [ ] Backend deployment (Railway/Render)
- [ ] Admin dashboard deployment (Vercel)
- [ ] Domain & SSL configuration
- [ ] CDN setup

### 9.2 Monitoring
- [ ] Error tracking (Sentry)
- [ ] Performance monitoring
- [ ] Uptime monitoring
- [ ] Log aggregation
- [ ] Alerting rules

### 9.3 App Store
- [ ] App Store Connect setup
- [ ] TestFlight beta
- [ ] Screenshots (all sizes)
- [ ] App preview video
- [ ] Privacy policy (French)
- [ ] Terms of service (French)
- [ ] Age rating
- [ ] Export compliance

### 9.4 Legal & Compliance
- [ ] Senegal business registration
- [ ] Payment provider compliance
- [ ] Data protection (GDPR + Senegal law)
- [ ] Consumer protection
- [ ] Tax obligations (TVA)

### 9.5 Launch Checklist
- [ ] Runbook documented
- [ ] Rollback plan
- [ ] On-call rotation
- [ ] Support escalation
- [ ] Incident response

**Deliverables:** Production launch

---

## Milestone Summary

| Milestone | Target Week | Key Deliverable |
|-----------|-------------|-----------------|
| M1: Architecture Complete | 2 | All docs, project structure |
| M2: Foundation Running | 5 | Backend, iOS shell, Admin shell |
| M3: Customer Marketplace | 10 | Bookable marketplace |
| M4: Provider Platform | 15 | Provider dashboard |
| M5: Payments Live (PayDunya) | 19 | Real payments (sandbox mode) |
| M6: Admin Complete | 24 | Full admin dashboard |
| M7: Features Complete | 28 | All features implemented |
| M8: Release Candidate | 32 | Tested, polished, bug-free |
| M9: Production Launch | 36 | Live in App Store |

---

## Risk Mitigation

| Risk | Impact | Likelihood | Mitigation |
|------|--------|------------|------------|
| PayDunya not available in Senegal | High | Low | Verified available; fallback to CinetPay/Wave |
| PayDunya split payment not working as expected | High | Medium | Test sandbox thoroughly; fallback to manual payouts |
| Supabase RLS complexity | Medium | High | Invest time in RLS testing, use helper functions |
| Apple Review rejection (payments) | High | Medium | Follow guidelines, prepare demo account, use external payments for services |
| Performance on older devices | Medium | Medium | Test early, profile, optimize images |
| Provider verification bottleneck | Medium | High | Automate where possible, clear criteria |
| French localization quality | Medium | Low | Native reviewer, professional translation |

---

## Team Allocation (Suggested)

| Role | Phase 2 | Phase 3 | Phase 4 | Phase 5 | Phase 6 | Phase 7 | Phase 8 | Phase 9 |
|------|---------|---------|---------|---------|---------|---------|---------|---------|
| Backend Engineer | 2 | 1 | 1 | 2 | 1 | 1 | 1 | 1 |
| iOS Engineer | 2 | 2 | 1 | 1 | 0 | 1 | 1 | 1 |
| Frontend Engineer (Admin) | 1 | 0 | 0 | 0 | 2 | 1 | 1 | 0.5 |
| QA Engineer | 0.5 | 0.5 | 0.5 | 1 | 1 | 1 | 2 | 1 |
| DevOps | 1 | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 | 1 |
| Designer | 1 | 1 | 1 | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 |

---

## Definition of Done (Per Feature)

- [ ] Implementation complete
- [ ] Unit tests written (>80% coverage)
- [ ] Integration tests pass
- [ ] Code reviewed & approved
- [ ] Design review passed
- [ ] Accessibility tested
- [ ] Performance profiled
- [ ] Documentation updated
- [ ] Deployed to staging
- [ ] Stakeholder demo