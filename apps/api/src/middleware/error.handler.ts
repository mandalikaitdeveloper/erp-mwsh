import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { AppError, ValidationError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const errorHandler: ErrorHandler = (err, c) => {
  const requestId = c.get('requestId');

  if (err instanceof ValidationError) {
    if (err.statusCode === 400) {
      return c.json({ errors: err.details }, 400);
    }
    return c.json(
      {
        success: false,
        error: 'ValidationError',
        message: err.message,
        details: err.details,
        requestId,
      },
      err.statusCode as Parameters<typeof c.json>[1],
    );
  }

  if (err instanceof AppError) {
    return c.json(
      {
        success: false,
        error: err.constructor.name,
        message: err.message,
        requestId,
      },
      err.statusCode as Parameters<typeof c.json>[1],
    );
  }

  if (err instanceof HTTPException) {
    return c.json(
      {
        success: false,
        error: 'HttpException',
        message: err.message,
        requestId,
      },
      err.status,
    );
  }

  logger.error('Unhandled Exception', {
    error: err.message,
    stack: process.env['NODE_ENV'] === 'production' ? undefined : err.stack,
    requestId,
  });

  return c.json(
    {
      success: false,
      error: 'InternalServerError',
      message: 'Internal Server Error',
      requestId,
    },
    500,
  );
};
