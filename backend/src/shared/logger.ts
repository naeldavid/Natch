import pino, { type DestinationStream, type Logger } from 'pino';
import { config } from '../config/index.js';
import { getRequestContext } from './requestContext.js';

export interface LoggerOptions {
  level?: string;
  destination?: DestinationStream;
}

/**
 * Fields that must never reach log storage, even if a caller passes an object
 * containing them accidentally. Redaction happens inside pino before
 * serialization; the censor replaces values with a fixed marker.
 */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'authorization',
  '*.authorization',
  'password',
  '*.password',
  'newPassword',
  '*.newPassword',
  'currentPassword',
  '*.currentPassword',
  'token',
  '*.token',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'access_token',
  '*.access_token',
  'refresh_token',
  '*.refresh_token',
  'apnsToken',
  '*.apnsToken',
  'secret',
  '*.secret',
  'apiKey',
  '*.apiKey',
  'serviceRoleKey',
  '*.serviceRoleKey',
  'masterKey',
  '*.masterKey',
  'privateKey',
  '*.privateKey',
  'publicKey',
  '*.publicKey',
  'fileContent',
  '*.fileContent',
  'documentContent',
  '*.documentContent',
  'email',
  '*.email',
  'phone',
  '*.phone',
  'body',
  'req.body',
  'headers',
];

/**
 * Build a structured JSON logger. Production and test always emit JSON lines
 * suitable for log drains; development optionally pretty-prints. Request
 * correlation IDs and opaque user IDs are injected via AsyncLocalStorage.
 */
export function createLogger(options: LoggerOptions = {}): Logger {
  const level =
    options.level ?? process.env.LOG_LEVEL ?? (config.isDevelopment ? 'debug' : 'info');
  const usePretty = config.isDevelopment && level !== 'silent' && !options.destination;

  return pino(
    {
      level,
      ...(usePretty
        ? {
            transport: {
              target: 'pino-pretty',
              options: {
                colorize: true,
                translateTime: 'HH:MM:ss Z',
                ignore: 'pid,hostname',
              },
            },
          }
        : {}),
      base: {
        service: 'natch-backend',
        environment: config.nodeEnv,
      },
      mixin() {
        const context = getRequestContext();
        if (!context) return {};
        return {
          requestId: context.requestId,
          ...(context.userId ? { userId: context.userId } : {}),
        };
      },
      redact: {
        paths: LOG_REDACT_PATHS,
        censor: '[REDACTED]',
      },
    },
    options.destination,
  );
}

export const logger = createLogger();

export function createChildLogger(bindings: Record<string, unknown>) {
  return logger.child(bindings);
}
