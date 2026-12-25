import pino from 'pino';
import { config, isDevelopment } from '../config/index.js';
const logger = pino({
    level: isDevelopment ? 'debug' : 'info',
    transport: isDevelopment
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
export function createChildLogger(bindings) {
    return logger.child(bindings);
}
//# sourceMappingURL=logger.js.map