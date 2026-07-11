import type { MiddlewareHandler } from 'hono';
import { logger } from '../lib/logger.js';

export const requestLogger: MiddlewareHandler = async (c, next) => {
  const start = Date.now();
  await next();
  const status = c.res.status;
  const duration = Date.now() - start;
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'http';
  logger[level](`${c.req.method} ${c.req.path} ${status} ${duration}ms`, {
    requestId: c.get('requestId'),
    method: c.req.method,
    path: c.req.path,
    status,
    durationMs: duration,
  });
};
