# Monitoring & Alerting

This document describes the observability stack implemented in Natch backend, the metrics exposed, alerting rules, and dashboard requirements. All components are implemented in the codebase — external visualization/alerting platforms must be configured separately.

## Architecture Overview

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│  Natch Backend  │────▶│  Prometheus      │────▶│  Grafana /          │
│  (Node.js 22)   │     │  (scrapes        │     │  Datadog /          │
│                 │     │   /metrics)      │     │  Custom             │
└─────────────────┘     └──────────────────┘     └─────────────────────┘
        │                       │                        │
        │                       │                        │
        ▼                       ▼                        ▼
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────────┐
│  Structured     │     │  Alert Webhook   │     │  Log Aggregation    │
│  JSON Logs      │     │  (Slack/PagerDuty/│     │  (Datadog, Logtail, │
│  (stdout)       │     │   Opsgenie, HTTP)│     │   Grafana Loki)     │
└─────────────────┘     └──────────────────┘     └─────────────────────┘
        │
        ▼
┌─────────────────┐
│  Sentry         │
│  (Error         │
│   Reporting)    │
└─────────────────┘
```

## Metrics (Prometheus)

All metrics exposed at `/metrics` (bearer-token protected in production).

### HTTP Request Metrics

| Metric | Type | Labels | Description |
|--------|------|--------|-------------|
| `natch_http_requests_total` | Counter | `method`, `route`, `status` | Total HTTP requests handled |
| `natch_http_request_duration_seconds` | Histogram | `method`, `route`, `status` | Request latency (buckets: 0.01–10s) |
| `natch_http_requests_in_flight` | Gauge | — | Requests currently being processed |

**Route Normalization**: Dynamic segments (UUIDs, IDs) are collapsed to `unmatched` or normalized route pattern (e.g., `/api/v1/providers/:id` → `/api/v1/providers/:id`). High-cardinality values (query strings, user IDs) are **never** used as labels.

### Rate Limiting Metrics

| Metric | Type | Labels | Description |
|--------|------|--------|-------------|
| `natch_rate_limit_denied_total` | Counter | `limiter` | Requests rejected by rate limiting (`auth`, `search`, `mutation`, `webhook`, `api`, `document-download`) |
| `natch_rate_limit_store_errors_total` | Counter | `limiter`, `mode` | Rate-limit store failures (`mode`: `closed`/`open`) |

### Dependency Health

| Metric | Type | Labels | Values | Description |
|--------|------|--------|--------|-------------|
| `natch_dependency_health` | Gauge | `component` | `1`=up, `0`=down, `-1`=disabled | Readiness check results: `database`, `auth`, `rate_limit_store` |

### Payment Webhooks

| Metric | Type | Labels | Values | Description |
|--------|------|--------|--------|-------------|
| `natch_payment_webhook_events_total` | Counter | `provider`, `result` | `rejected`, `unknown_reference`, `error`, `processed`, `pending` | PayDunya webhook processing outcomes |

### Push Notifications

| Metric | Type | Labels | Values | Description |
|--------|------|--------|--------|-------------|
| `natch_push_notifications_total` | Counter | `result` | `sent`, `skipped`, `failed`, `invalid_token` | APNs delivery attempts |

### Application Info

| Metric | Type | Labels | Description |
|--------|------|--------|-------------|
| `natch_app_info` | Gauge | `version` | Build version (always 1) |

## Health & Readiness Endpoints

### `/health` (Liveness)

- **Purpose**: Kubernetes/ECS liveness probe.
- **Response**: `200 OK` with `{ "status": "ok", "timestamp": "...", "version": "2.0.0", "environment": "production" }`
- **Dependencies**: None — always returns 200 if process is running.
- **Probe Config**: `initialDelaySeconds: 10`, `periodSeconds: 10`, `timeoutSeconds: 5`

### `/ready` (Readiness)

- **Purpose**: Kubernetes/ECS readiness probe + load balancer health check.
- **Response**: `200` if ready, `503` if not ready.
- **Body** (200):
  ```json
  {
    "ready": true,
    "timestamp": "2026-01-02T12:00:00.000Z",
    "version": "2.0.0",
    "checks": {
      "database": { "status": "up", "latencyMs": 12 },
      "auth": { "status": "up", "latencyMs": 45 },
      "rateLimit": { "status": "up", "latencyMs": 3 }
    }
  }
  ```
- **Body** (503):
  ```json
  {
    "ready": false,
    "timestamp": "...",
    "version": "2.0.0",
    "checks": {
      "database": { "status": "down", "latencyMs": 3000 },
      "auth": { "status": "up", "latencyMs": 45 },
      "rateLimit": { "status": "up", "latencyMs": 3 }
    }
  }
  ```
- **Checks**:
  - `database`: `SELECT 1` on `platform_config` via service role (timeout: `HEALTH_CHECK_TIMEOUT_MS`, default 3s).
  - `auth`: `GET /auth/v1/health` on Supabase Auth (timeout: same).
  - `rateLimit`: Redis ping via shared store (timeout: same). Returns `disabled` in non-prod without Redis.
- **Probe Config**: `initialDelaySeconds: 15`, `periodSeconds: 10`, `timeoutSeconds: 5`, `failureThreshold: 3`.

### `/metrics` (Prometheus Scrape)

- **Auth**: Bearer token required in production (`METRICS_TOKEN` env var). Returns `401` without token, `404` in prod if token unset (fail closed).
- **Response**: Prometheus text format.
- **Scrape Config**: `scrape_interval: 15s`, `scrape_timeout: 10s`.

## Structured Logging

All logs emitted as JSON lines to stdout. Fields:

| Field | Description |
|-------|-------------|
| `level` | `debug`, `info`, `warn`, `error`, `fatal` |
| `time` | ISO 8601 timestamp |
| `service` | `natch-backend` |
| `environment` | `production` / `development` / `test` |
| `requestId` | Correlation ID (from `X-Request-ID` header or generated) |
| `userId` | Opaque user ID (when authenticated) |
| `msg` | Human-readable message |
| `...context` | Structured key-value pairs (no secrets/PII) |

### Redaction Rules (`LOG_REDACT_PATHS`)

The following paths are automatically replaced with `[REDACTED]`:

- `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`
- `authorization`, `*.authorization`
- `password`, `*.password`, `newPassword`, `*.newPassword`, `currentPassword`, `*.currentPassword`
- `token`, `*.token`, `accessToken`, `*.accessToken`, `refreshToken`, `*.refreshToken`, `access_token`, `*.access_token`, `refresh_token`, `*.refresh_token`
- `apnsToken`, `*.apnsToken`
- `secret`, `*.secret`, `apiKey`, `*.apiKey`, `serviceRoleKey`, `*.serviceRoleKey`
- `masterKey`, `*.masterKey`, `privateKey`, `*.privateKey`, `publicKey`, `*.publicKey`
- `fileContent`, `*.fileContent`, `documentContent`, `*.documentContent`
- `email`, `*.email`, `phone`, `*.phone`
- `body`, `req.body`, `headers`

> **Verification**: Unit test `observability.test.ts` confirms redaction works and request context is injected.

### Log Levels

| Environment | Default Level |
|-------------|---------------|
| `development` | `debug` (pretty-printed) |
| `production` | `info` (JSON) |
| `test` | `silent` (configurable via `LOG_LEVEL`) |

## Error Reporting (Sentry)

### Initialization

- Optional: `SENTRY_DSN` env var enables Sentry.
- PII disabled at SDK level (`sendDefaultPii: false`).
- Release tracking: `SENTRY_RELEASE` (git SHA).
- Environment: `SENTRY_ENVIRONMENT` (defaults to `NODE_ENV`).
- Tracing: `SENTRY_TRACES_SAMPLE_RATE` (default 0).

### Event Sanitization (`sanitizeSentryEvent`)

Before sending, every event is scrubbed:

- Request: `data`, `cookies`, `query_string` removed. Sensitive headers (`authorization`, `cookie`, `set-cookie`, `x-api-key`, `proxy-authorization`) removed.
- User: Only `id` retained (no email, IP, username).
- Extra/Contexts/Breadcrumbs: Recursive redaction of keys matching `password`, `token`, `secret`, `email`, `phone`, `body`, `authorization`, etc.
- File/document content keys (`fileContent`, `documentContent`) redacted.

### Capture Context

Errors captured with:
```typescript
captureException(error, {
  requestId: '...',
  userId: '...',
  method: 'POST',
  route: '/api/v1/bookings',
  statusCode: 500
});
```

### Flush on Shutdown

`flushErrorReporting(2000ms)` called during graceful shutdown to ensure in-flight events are sent.

## Alerting

### Webhook Delivery

- Endpoint: `ALERT_WEBHOOK_URL` (Slack, PagerDuty, Opsgenie, generic HTTP).
- Auth: `Authorization: Bearer <ALERT_WEBHOOK_SECRET>` if secret set.
- Throttling: In-process, per alert key, default 5 min (configurable).
- Payload: Slack-compatible `text` + structured fields (`source`, `environment`, `severity`, `title`, `message`, `context`, `timestamp`).
- Timeout: 5s, best-effort (never throws).

### Alert Keys & Severity

| Key | Trigger | Severity | Throttle |
|-----|---------|----------|----------|
| `http-5xx:{method}:{route}` | Unhandled 5xx error | `critical` | 5 min |
| `rate-limit-store:{limiter}` | Redis store down | `critical` (fail-closed) / `warning` (fail-open) | 5 min |
| `readiness:{components}` | `/ready` returns 503 | `critical` | 5 min |
| `verification-doc-cleanup` | Orphaned storage object after delete | `warning` | 5 min |
| `verification-doc-replace-cleanup` | Orphaned storage object after replace | `warning` | 5 min |
| `verification-doc-delete-cleanup` | Orphaned storage object after delete | `warning` | 5 min |
| `booking-expiry-sweep` | Background sweep failed | `warning` | 5 min |
| `unhandled-rejection` | Unhandled promise rejection | `critical` | 5 min |

### Alert Payload Example

```json
{
  "text": "[CRITICAL] Service readiness check failed: One or more essential dependencies are unavailable.",
  "source": "natch-backend",
  "environment": "production",
  "severity": "critical",
  "title": "Service readiness check failed",
  "message": "One or more essential dependencies are unavailable.",
  "context": { "timedOutOrDown": "database,auth" },
  "timestamp": "2026-01-02T12:00:00.000Z"
}
```

## Dashboard Requirements (Grafana / Datadog)

### Required Panels

| Panel | Metrics | Visualization | Alert Threshold |
|-------|---------|---------------|-----------------|
| Request Rate | `sum(rate(natch_http_requests_total[5m]))` by `route` | Time series | — |
| Error Rate | `sum(rate(natch_http_requests_total{status=~"5.."}[5m])) / sum(rate(natch_http_requests_total[5m]))` | Stat / Time series | > 1% for 5m |
| Latency (p50, p95, p99) | `histogram_quantile(0.5/0.95/0.99, rate(natch_http_request_duration_seconds_bucket[5m]))` | Time series | p99 > 2s |
| In-Flight Requests | `natch_http_requests_in_flight` | Time series | — |
| Rate Limit Denials | `sum(rate(natch_rate_limit_denied_total[5m]))` by `limiter` | Time series | Spike > 10x baseline |
| Rate Limit Store Errors | `sum(rate(natch_rate_limit_store_errors_total[5m]))` | Stat | > 0 |
| Dependency Health | `natch_dependency_health` | Table (Up/Down/Disabled) | Any `down` = alert |
| Payment Webhooks | `sum(rate(natch_payment_webhook_events_total[5m]))` by `provider,result` | Stacked bar | `error` > 0 |
| Push Notifications | `sum(rate(natch_push_notifications_total[5m]))` by `result` | Pie / Bar | `failed` > 5% |
| Rate Limit Store Mode | `natch_rate_limit_store_errors_total` by `mode` | Table | `closed` errors = alert |

### SLOs (Service Level Objectives)

| SLO | Target | Measurement |
|-----|--------|-------------|
| Availability | 99.9% | `sum(rate(http_requests_total{status!~"5.."}[30d])) / sum(rate(http_requests_total[30d]))` |
| Latency (p99) | < 1s | `histogram_quantile(0.99, rate(http_request_duration_seconds_bucket[5m]))` |
| Readiness | 99.95% | `(ready_checks_passed / total_ready_checks)` over 30d |
| Rate Limit Availability | 99.99% | `1 - (rate_limit_store_errors / total_rate_limit_checks)` |

## Log-Based Alerts (SIEM)

If using Datadog/Logtail/Grafana Loki, create alerts on log patterns:

| Pattern | Level | Alert |
|---------|-------|-------|
| `"Unhandled error"` | error | Critical |
| `"Rate-limit store unavailable"` | error | Critical |
| `"Readiness check failed"` | warn | Critical |
| `"Verification document storage operation failed"` | error | Warning |
| `"APNs credentials could not be loaded"` | error | Warning |
| `"PayDunya request failed"` | warn | Warning |

## On-Call Runbooks

### High Error Rate (5xx > 1%)

1. Check `/ready` — if failing, see dependency alerts.
2. Check Sentry for error grouping — new deploy? Rollback.
3. Check rate limit store — if down, Redis issue.
4. Check logs for `"Unhandled error"` — correlate with deploy.

### Readiness Failing

1. `/ready` body shows which check(s) down.
2. `database`: Supabase status page, check connection pool.
3. `auth`: Supabase Auth status, check network from backend.
4. `rateLimit`: Redis connectivity, check provider dashboard.

### Rate Limit Store Down

1. Alert key: `rate-limit-store:{limiter}`.
2. Check Redis provider dashboard (Upstash/AWS ElastiCache).
3. If fail-open: auth/mutations still fail closed — users see 503 on login/payments.
4. Restore Redis or wait for provider failover.

### Payment Webhook Errors

1. Alert on `natch_payment_webhook_events_total{result="error"}`.
2. Check PayDunya merchant dashboard for outage.
3. Payments stuck in `pending` — manual reconciliation via admin dashboard.

---

*All metrics and alerts are implemented in the backend codebase. External platforms (Prometheus, Grafana, Sentry, Slack/PagerDuty) must be configured to receive and visualize them.*