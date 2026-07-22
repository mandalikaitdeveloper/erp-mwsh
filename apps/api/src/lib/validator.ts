import { validator } from 'hono/validator';
import type { Context } from 'hono';
import { ZodSchema } from 'zod';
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
      throw new ValidationError('Validation failed', result.error.issues, statusCode);
    }
    return result.data as T;
  });
}

export function getValidated<T>(c: Context, target: 'json' | 'query' | 'param'): T {
  return (c.req.valid as (t: string) => unknown)(target) as T;
}

export const hasPerm = (c: Context, perm: string): boolean =>
    (c.get('user') as RequestUser)?.perms?.includes(perm) ?? false;
