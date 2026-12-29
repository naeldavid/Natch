/**
 * Natch backend — entry point.
 *
 * Mount order matters:
 *  1. Security middleware (helmet, CORS, request id, rate limiting)
 *  2. Payment provider webhooks with RAW body (signature verification)
 *  3. JSON body parsing
 *  4. API routers
 *  5. 404 + centralized error handler
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { config } from './config/index.js';
import { logger } from './shared/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimiter.js';

// Register payment adapters (side-effect import order: mock only outside prod)
import './modules/payments/adapters/register.js';

import authRoutes from './modules/auth/routes.js';
import userRoutes from './modules/users/routes.js';
import providerRoutes from './modules/providers/routes.js';
import serviceRoutes from './modules/services/routes.js';
import bookingRoutes from './modules/bookings/routes.js';
import paymentRoutes from './modules/payments/routes.js';
import paymentWebhookRoutes from './modules/payments/webhook-routes.js';
import { payoutsRouter, refundsRouter } from './modules/payments/payouts-routes.js';
import reviewRoutes from './modules/reviews/routes.js';
import messagingRoutes from './modules/messaging/routes.js';
import notificationRoutes from './modules/notifications/routes.js';
import adminRoutes from './modules/admin/routes.js';
import platformRoutes from './modules/platform/routes.js';

const app = express();

// Trust proxy for correct client IP behind load balancers
app.set('trust proxy', 1);

// Security headers
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false, // API server: no HTML served except mock checkout
  }),
);

// CORS
app.use(
  cors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-ID'],
  }),
);

// Request ID
app.use((req, res, next) => {
  const requestId = (req.headers['x-request-id'] as string) || randomUUID();
  req.headers['x-request-id'] = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
});

// Global rate limiter
app.use(apiLimiter);

// Logging
app.use(
  morgan(config.isDevelopment ? 'dev' : 'combined', {
    stream: { write: (msg) => logger.info(msg.trim()) },
  }),
);

// Health check
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    environment: config.nodeEnv,
  });
});

// ---------------------------------------------------------------------------
// Webhooks BEFORE the JSON parser (raw body required for verification)
// ---------------------------------------------------------------------------
app.use('/api/v1/payments/webhooks', paymentWebhookRoutes);

// JSON body parsing (after webhooks)
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ---------------------------------------------------------------------------
// API routes
// ---------------------------------------------------------------------------
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/providers', providerRoutes);
app.use('/api/v1/services', serviceRoutes);
app.use('/api/v1/bookings', bookingRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/payouts', payoutsRouter);
app.use('/api/v1/refunds', refundsRouter);
app.use('/api/v1/reviews', reviewRoutes);
app.use('/api/v1/messaging', messagingRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/platform', platformRoutes);

// 404 + error handling
app.use(notFoundHandler);
app.use(errorHandler);

// ---------------------------------------------------------------------------
// Server lifecycle
//
// The app is exported for testing; the listener (and background sweep) only
// start when this module is the entry point, never when imported by tests.
// ---------------------------------------------------------------------------

const isEntryPoint = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;

export function startServer(): Server {
  const server = app.listen(config.port, () => {
    logger.info(`Natch API démarrée sur le port ${config.port} (${config.nodeEnv})`);
    logger.info(`API: ${config.apiUrl}/api/v1`);
  });

  // Background sweep: expire stale accepted bookings every 10 minutes.
  // (In a multi-instance deployment this would move to a queue/cron; the
  // operation is idempotent and safe to run from each instance.)
  const sweepInterval = setInterval(async () => {
    try {
      const { expireStaleBookings } = await import('./modules/payments/service.js');
      const { getSupabaseAdmin } = await import('./shared/supabase.js');
      const expired = await expireStaleBookings(getSupabaseAdmin());
      if (expired > 0) {
        logger.info({ expired }, 'Expired bookings swept');
      }
    } catch (err) {
      logger.error({ err }, 'Booking expiry sweep failed');
    }
  }, 10 * 60 * 1000);

  function shutdown(signal: string) {
    logger.info({ signal }, 'Arrêt gracieux…');
    clearInterval(sweepInterval);
    server.close(() => {
      logger.info('Serveur arrêté');
      process.exit(0);
    });
    // Force exit if connections hang
    setTimeout(() => process.exit(1), 10_000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}

if (isEntryPoint) {
  startServer();
}

export { app };