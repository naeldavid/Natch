import { Router } from 'express';
import { config } from '../../config/index.js';
import { logger } from '../../shared/logger.js';
import { sendAlertInBackground } from '../../shared/alerting.js';
import { renderMetrics } from '../../shared/metrics.js';
import { isMetricsRequestAuthorized } from '../../middleware/observability.js';
import { checkReadiness } from './service.js';

const router = Router();

/** Liveness: the process is running and able to serve requests. */
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '2.0.0',
    environment: config.nodeEnv,
  });
});

/** Readiness: essential dependencies are reachable. No error internals leaked. */
router.get('/ready', async (_req, res) => {
  const report = await checkReadiness();
  if (!report.ready) {
    const down = Object.entries(report.checks)
      .filter(([, check]) => check.status === 'down')
      .map(([name]) => name)
      .sort();
    logger.warn({ checks: report.checks }, 'Readiness check failed');
    sendAlertInBackground({
      key: `readiness:${down.join(',') || 'unknown'}`,
      severity: 'critical',
      title: 'Service readiness check failed',
      message: 'One or more essential dependencies are unavailable.',
      context: {
        timedOutOrDown: down.join(',') || 'unknown',
      },
    });
  }
  res.status(report.ready ? 200 : 503).json(report);
});

/** Prometheus scrape endpoint. Token-protected in production. */
router.get('/metrics', async (req, res) => {
  if (!isMetricsRequestAuthorized(req)) {
    if (config.isProduction && !config.observability.metricsToken) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Route GET /metrics not found' },
      });
      return;
    }
    res.status(401).json({
      error: { code: 'UNAUTHENTICATED', message: 'Metrics authentication required' },
    });
    return;
  }
  const { contentType, body } = await renderMetrics();
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'no-store');
  res.send(body);
});

export default router;
