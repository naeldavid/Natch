/**
 * Natch backend — entry point.
 *
 * Mount order matters:
 *  1. Security middleware (helmet, CORS, request context, timeout)
 *  2. Health/readiness/metrics endpoints (not rate limited)
 *  3. Global rate limiter
 *  4. Payment provider webhooks with RAW body (signature verification)
 *  5. JSON body parsing
 *  6. API routers
 *  7. 404 + centralized error handler
 */

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { Server } from 'node:http';
import { config } from './config/index.js';
import { logger } from './shared/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiLimiter, closeRateLimitStore } from './middleware/rateLimiter.js';
import {
  createRequestTimeoutMiddleware,
  requestContextMiddleware,
} from './middleware/observability.js';
import {
  captureException,
  flushErrorReporting,
  initErrorReporting,
} from './shared/errorReporting.js';
import { sendAlertInBackground } from './shared/alerting.js';
import healthRoutes from './modules/health/routes.js';
import storageRoutes from './modules/storage/routes.js';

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
app.set('trust proxy', config.trustProxyHops);
app.disable('x-powered-by');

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

// Request correlation ID, structured access logs, metrics and timeout
app.use(requestContextMiddleware);
app.use(createRequestTimeoutMiddleware(config.server.requestTimeoutMs));

// Liveness, readiness and metrics (excluded from API rate limiting so probes
// and scrapers are not throttled by user traffic).
app.use(healthRoutes);

// Global rate limiter
app.use(apiLimiter);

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
app.use('/api/v1/storage', storageRoutes);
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
  if (config.isProduction && !config.rateLimit.usesRedis) {
    logger.fatal('REDIS_URL is required in production for shared rate limiting');
    process.exit(1);
  }
  initErrorReporting();

  const server = app.listen(config.port, () => {
    logger.info(`Natch API démarrée sur le port ${config.port} (${config.nodeEnv})`);
    logger.info(`API: ${config.apiUrl}/api/v1`);
  });

  // HTTP server timeouts: bound connection/header handling while the
  // application-level timeout handles handler deadlines.
  server.requestTimeout = config.server.requestTimeoutMs + 5_000;
  server.headersTimeout = 60_000;
  server.keepAliveTimeout = 65_000;

  const runSweep = async () => {
    try {
      const { expireStaleBookings } = await import('./modules/payments/service.js');
      const { getSupabaseAdmin } = await import('./shared/supabase.js');
      const expired = await expireStaleBookings(getSupabaseAdmin());
      if (expired > 0) {
        logger.info({ expired }, 'Expired bookings swept');
      }
    } catch (error) {
      logger.error(
        { errorName: error instanceof Error ? error.name : 'UnknownError' },
        'Booking expiry sweep failed',
      );
      captureException(error, { route: 'background:booking-expiry-sweep' });
      sendAlertInBackground({
        key: 'booking-expiry-sweep',
        severity: 'warning',
        title: 'Booking expiry sweep failed',
        message: 'Stale booking expiration did not complete.',
      });
    }
  };

  // Background sweep: expire stale accepted bookings every 10 minutes.
  // (In a multi-instance deployment this moves to a queue/cron; the
  // operation is idempotent and safe to run from each instance.)
  const sweepInterval = setInterval(() => {
    void runSweep();
  }, 10 * 60 * 1000);
  sweepInterval.unref();

  let shuttingDown = false;

  function shutdown(signal: string, exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Arrêt gracieux…');
    clearInterval(sweepInterval);

    // Stop accepting new connections and close idle keep-alive sockets; wait
    // for in-flight requests up to the configured grace period.
    server.close(async () => {
      try {
        await closeRateLimitStore();
        await flushErrorReporting();
      } finally {
        logger.info('Serveur arrêté');
        process.exit(exitCode);
      }
    });
    server.closeIdleConnections?.();

    const forceTimer = setTimeout(() => {
      logger.warn('Graceful shutdown deadline reached — closing connections');
      server.closeAllConnections?.();
      setTimeout(() => process.exit(exitCode), 500).unref();
    }, config.server.shutdownGraceMs);
    forceTimer.unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error(
      { errorName: reason instanceof Error ? reason.name : typeof reason },
      'Unhandled promise rejection',
    );
    captureException(reason, { route: 'process:unhandledRejection' });
    sendAlertInBackground({
      key: 'unhandled-rejection',
      severity: 'critical',
      title: 'Unhandled promise rejection',
      message: 'A background promise rejected without a handler.',
    });
  });

  process.on('uncaughtException', (error) => {
    logger.fatal({ errorName: error.name }, 'Uncaught exception — shutting down');
    captureException(error, { route: 'process:uncaughtException' });
    void flushErrorReporting(1_500).finally(() => {
      shutdown('uncaughtException', 1);
    });
  });

  return server;
}

if (isEntryPoint) {
  startServer();
}

export { app };
