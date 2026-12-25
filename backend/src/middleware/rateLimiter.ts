import { Request, Response, NextFunction } from 'express';
import { RateLimitError } from '../shared/errors.js';
import { logger } from '../shared/logger.js';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const memoryStore = new Map<string, RateLimitEntry>();

export function createRateLimiter(
  windowMs: number,
  maxRequests: number,
  keyPrefix: string
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${keyPrefix}:${getClientIdentifier(req)}`;
    const now = Date.now();
    const windowStart = now - windowMs;

    // Clean up expired entries periodically
    if (Math.random() < 0.01) {
      for (const [k, v] of memoryStore.entries()) {
        if (v.resetAt < now) {
          memoryStore.delete(k);
        }
      }
    }

    const entry = memoryStore.get(key);
    
    if (!entry || entry.resetAt < now) {
      memoryStore.set(key, {
        count: 1,
        resetAt: now + windowMs,
      });
      setRateLimitHeaders(res, maxRequests, maxRequests - 1, windowMs);
      return next();
    }

    if (entry.count >= maxRequests) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      setRateLimitHeaders(res, maxRequests, 0, windowMs);
      throw new RateLimitError('Too many requests', retryAfter);
    }

    entry.count++;
    setRateLimitHeaders(res, maxRequests, maxRequests - entry.count, windowMs);
    next();
  };
}

function getClientIdentifier(req: Request): string {
  // Use IP + User Agent for better identification
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const userAgent = req.headers['user-agent'] || 'unknown';
  return `${ip}:${hashString(userAgent)}`;
}

function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(36);
}

function setRateLimitHeaders(
  res: Response,
  limit: number,
  remaining: number,
  windowMs: number
) {
  res.setHeader('X-RateLimit-Limit', limit);
  res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));
  res.setHeader('X-RateLimit-Reset', Math.ceil((Date.now() + windowMs) / 1000));
}

// Pre-configured limiters
export const authLimiter = createRateLimiter(60_000, 10, 'auth');
export const searchLimiter = createRateLimiter(60_000, 30, 'search');
export const mutationLimiter = createRateLimiter(60_000, 60, 'mutation');
export const webhookLimiter = createRateLimiter(60_000, 100, 'webhook');
export const apiLimiter = createRateLimiter(60_000, 120, 'api');