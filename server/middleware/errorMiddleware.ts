import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { ApiError, type ValidationFieldError } from '../utils/ApiError.js';

interface MongoDuplicateKeyError extends Error {
  code?: number;
  keyValue?: Record<string, unknown>;
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, `API route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  let statusCode = 500;
  let message = 'Internal server error';
  let errors: ValidationFieldError[] | undefined;

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    errors = err.issues.map((issue) => ({
      field: issue.path.join('.') || 'body',
      message: issue.message,
    }));
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid identifier format for field "${err.path}"`;
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 400;
    message = 'Database validation failed';
    errors = Object.values(err.errors).map((item) => ({
      field: item.path,
      message: item.message,
    }));
  } else if (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as MongoDuplicateKeyError).code === 11000
  ) {
    const duplicateErr = err as MongoDuplicateKeyError;
    const fields = Object.keys(duplicateErr.keyValue ?? {});
    const fieldName = fields[0] ?? 'field';
    statusCode = 409;
    message = `A record with this ${fieldName} already exists`;
  } else if (
    typeof err === 'object' &&
    err !== null &&
    (('code' in err && (err as MongoDuplicateKeyError).code === 13) ||
      (err instanceof Error && err.message.includes('not allowed to do action')))
  ) {
    statusCode = 503;
    message =
      'Database user lacks readWrite permission on the opsdesk database. Grant readWrite role in MongoDB Atlas Database Access.';
    console.error(
      '[MongoDB] Permission denied on opsdesk database. Grant the "readWrite" role on "opsdesk" (or "readWriteAnyDatabase") in MongoDB Atlas -> Security -> Database Access.'
    );
  } else if (err instanceof Error) {
    if (err.name === 'JsonWebTokenError') {
      statusCode = 401;
      message = 'Invalid authentication token';
    } else if (err.name === 'TokenExpiredError') {
      statusCode = 401;
      message = 'Authentication token has expired';
    } else if (err.message === 'CORS origin not allowed') {
      statusCode = 403;
      message = 'Origin is not permitted by CORS policy';
    } else if (err.name === 'SyntaxError' && 'body' in err) {
      statusCode = 400;
      message = 'Malformed JSON payload';
    } else {
      console.error('[Server Error]', err);
    }
  } else {
    console.error('[Server Error] Unknown error object:', err);
  }

  const payload: {
    success: false;
    message: string;
    errors?: ValidationFieldError[];
    stack?: string;
  } = {
    success: false,
    message,
  };

  if (errors && errors.length > 0) {
    payload.errors = errors;
  }

  if (process.env.NODE_ENV === 'development' && err instanceof Error && statusCode >= 500) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}
