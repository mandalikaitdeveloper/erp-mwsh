import { validator } from 'hono/validator';
import type { Context } from 'hono';
import type { ZodSchema } from 'zod';
import { ValidationError } from './errors.js';
import type { RequestUser } from '../types/index.js';

export function validate<T>(
  target: 'json' | 'query' | 'param',
  schema: ZodSchema<T>,
  statusCode = 422,
) {
  return validator(target, (value) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      throw new ValidationError('Validasi gagal', result.error.issues, statusCode);
    }
    return result.data as T;
  });
}

export function getValidated<T>(c: Context, target: 'json' | 'query' | 'param'): T {
  return (c.req.valid as (t: string) => unknown)(target) as T;
}

export const hasPerm = (c: Context, perm: string): boolean => {
    const user = c.get('user') as RequestUser | undefined;
    // System positions bypass per-key checks — mirror requirePerm in
    // middleware/permission.ts so route access and data-level gating stay in sync.
    if (user?.is_system) return true;
    return user?.perms?.includes(perm) ?? false;
};
