// src/middleware/permission.ts
import type { MiddlewareHandler } from 'hono';
import { ForbiddenError } from '../lib/errors.js';
import type { RequestUser } from '../types/index.js';

export const requirePerm = (key: string): MiddlewareHandler<{ Variables: { user: RequestUser } }> =>
  async (c, next) => {
    const user = c.get('user');
    // System positions bypass per-key checks — access must not depend on the
    // seed keeping permissions[] in sync with the registry after new keys ship.
    if (user?.is_system) {
      await next();
      return;
    }
    if (!user?.perms?.includes(key)) {
      throw new ForbiddenError(`Permission required: ${key}`);
    }
    await next();
  };

export const requireAnyPerm = (...keys: string[]): MiddlewareHandler<{ Variables: { user: RequestUser } }> =>
  async (c, next) => {
    const user = c.get('user');
    if (user?.is_system || keys.some((key) => user?.perms?.includes(key))) {
      await next();
      return;
    }
    throw new ForbiddenError(`One permission required: ${keys.join(', ')}`);
  };
