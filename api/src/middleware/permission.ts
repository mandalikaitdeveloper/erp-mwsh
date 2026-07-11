// src/middleware/permission.ts
import type { MiddlewareHandler } from 'hono';
import { ForbiddenError } from '../lib/errors.js';
import type { RequestUser } from '../types/index.js';

export const requirePerm = (key: string): MiddlewareHandler<{ Variables: { user: RequestUser } }> =>
  async (c, next) => {
    const user = c.get('user');
    if (!user?.perms?.includes(key)) {
      throw new ForbiddenError(`Permission required: ${key}`);
    }
    await next();
  };
