import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { validationError } from '../lib/errors';

export interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

/** Validate untrusted request input at the API boundary with Zod. */
export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const issues: Array<{ location: string; path: string; message: string }> = [];

    for (const location of ['params', 'query', 'body'] as const) {
      const schema = schemas[location];
      if (!schema) continue;
      const parsed = schema.safeParse(req[location]);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            location,
            path: issue.path.join('.'),
            message: issue.message,
          });
        }
      } else {
        req.validated[location] = parsed.data;
      }
    }

    if (issues.length > 0) {
      next(validationError(issues));
      return;
    }
    next();
  };
}
