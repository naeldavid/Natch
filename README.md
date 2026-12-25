# Natch - Service Marketplace Platform

A production-grade service marketplace application for Senegal, built with modern technologies.

## Project Structure

```
Natch/
├── ios/                 # iOS Application (Swift/SwiftUI)
├── backend/             # Backend API (Node.js/TypeScript + Supabase)
├── admin-dashboard/     # Administration Dashboard (React/TypeScript)
├── shared/              # Shared types, API contracts, utilities
├── docs/                # Documentation
└── tests/               # Cross-platform tests
```

## Technology Stack

### iOS Application
- Swift 6.4+
- SwiftUI
- Swift Concurrency (async/await)
- SwiftData for local persistence
- MVVM Architecture
- PayDunya iOS SDK (for payments)

### Backend
- Node.js 26+ with TypeScript
- Supabase (PostgreSQL + Auth + Storage + Realtime)
- PayDunya for payments (marketplace split payments)
- Express.js API

### Admin Dashboard
- React 19+ with TypeScript
- Vite
- Tailwind CSS
- React Query
- React Router

## Development Setup

### Prerequisites
- Xcode 27.3+
- Node.js 26+
- Docker (for Supabase local development)
- PayDunya sandbox credentials

### Environment Variables
Copy `.env.example` to `.env` in each project and configure:

```bash
# Backend
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
PAYDUNYA_MASTER_KEY=your_master_key
PAYDUNYA_PRIVATE_KEY=your_private_key
PAYDUNYA_PUBLIC_KEY=your_public_key
PAYDUNYA_TOKEN=your_token
PAYDUNYA_SANDBOX=true

# iOS
PAYDUNYA_PUBLISHABLE_KEY=your_paydunya_publishable_key

# Admin Dashboard
VITE_API_URL=http://localhost:3000
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE.md)
- [API Contracts](docs/API.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [Roadmap](docs/ROADMAP.md)
- [Payment Providers Analysis](docs/PAYMENT_PROVIDERS.md)

## License

Proprietary - All rights reserved