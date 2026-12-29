import pino from 'pino';
import { config } from '../config/index.js';

const level = process.env.LOG_LEVEL ?? (config.isDevelopment ? 'debug' : 'info');

const logger = pino({
  level,
  transport: config.isDevelopment && level !== 'silent'
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  base: {
    service: 'natch-backend',
    environment: config.nodeEnv,
  },
});

export { logger };

export function createChildLogger(bindings: Record<string, unknown>) {
  return logger.child(bindings);
}