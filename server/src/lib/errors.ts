import { ERROR_CODES, type ErrorCode } from '@maralink/shared';

export class AppError extends Error {
  readonly code: ErrorCode | string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ErrorCode | string, message: string, status = 500, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function validationError(details: unknown): AppError {
  return new AppError(ERROR_CODES.VALIDATION_ERROR, 'Request validation failed', 400, details);
}

export function notFoundError(): AppError {
  return new AppError(ERROR_CODES.NOT_FOUND, 'Resource not found', 404);
}
