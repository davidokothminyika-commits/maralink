import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { ERROR_CODES, type ApiErrorBody } from '@maralink/shared';
import { AppError, notFoundError } from '../lib/errors';

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(notFoundError());
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  let status = 500;
  let code: string = ERROR_CODES.INTERNAL_ERROR;
  let message = 'An unexpected error occurred';
  let details: unknown;

  if (err instanceof AppError) {
    status = err.status;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err instanceof ZodError) {
    status = 400;
    code = ERROR_CODES.VALIDATION_ERROR;
    message = 'Request validation failed';
    details = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
  }

  const requestId = req.requestId ?? 'unknown';
  const log = req.log;
  if (status >= 500) {
    log?.error({ code, status, err }, 'request failed');
  } else {
    log?.warn({ code, status }, 'request rejected');
  }

  const body: ApiErrorBody = {
    error: {
      code,
      message,
      requestId,
      ...(details !== undefined ? { details } : {}),
    },
  };
  res.status(status).json(body);
}
