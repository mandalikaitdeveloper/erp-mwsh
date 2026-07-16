import type { MiddlewareHandler } from 'hono';
import { logger } from '../lib/logger.js';

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

export const requestLogger: MiddlewareHandler = async (c, next) => {
  const start = Date.now();
  await next();
  const status = c.res.status;
  const duration = Date.now() - start;
  const level = status >= 500 ? 'error' : status >= 400 ? 'warn' : 'http';

  // Prefer the already-validated/parsed data (set by `validate()` downstream) over
  // re-reading the raw request — cheaper and never touches multipart/file bodies.
  const query = c.req.valid('query' as never) ?? c.req.query();
  let body: unknown;
  if (BODY_METHODS.has(c.req.method)) {
    body = c.req.valid('json' as never);
    if (body === undefined && (c.req.header('content-type') ?? '').includes('application/json')) {
      body = await c.req.json().catch(() => undefined);
    }
  }

  logger[level](`${c.req.method} ${c.req.path} ${status} ${duration}ms`, {
    requestId: c.get('requestId'),
    method: c.req.method,
    path: c.req.path,
    status,
    durationMs: duration,
    ...(Object.keys(query).length ? { query } : {}),
    ...(body !== undefined ? { body } : {}),
  });
};
