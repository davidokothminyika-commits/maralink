import type { RequestHandler } from 'express';
import { AppError } from '../lib/errors';
import { ERROR_CODES } from '@maralink/shared';

/**
 * Authorization middleware factory.
 *
 * Creates middleware that checks whether the authenticated principal has a
 * specific permission before allowing the request to proceed.
 *
 * This is the primary authorization primitive for protected endpoints. It works
 * with the permissions resolved from the user's role at login time, so it does
 * not require a database lookup on every request.
 *
 * Usage:
 *   router.get('/some-route', requirePermission('system:read'), handler);
 *
 * The permission check is applied after authentication, so `req.auth` is
 * guaranteed to be present.
 */

export function requirePermission(permission: string): RequestHandler {
  return (req, res, next) => {
    const context = req.auth;
    if (!context) {
      return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Authentication is required', 401));
    }

    if (!context.permissions.includes(permission)) {
      return next(
        new AppError(
          ERROR_CODES.FORBIDDEN,
          'You do not have permission to perform this action',
          403,
        ),
      );
    }

    next();
  };
}

export function requireAnyPermission(...permissions: string[]): RequestHandler {
  return (req, res, next) => {
    const context = req.auth;
    if (!context) {
      return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Authentication is required', 401));
    }
    if (!permissions.some((p) => context.permissions.includes(p))) {
      return next(
        new AppError(ERROR_CODES.FORBIDDEN, 'You do not have permission to perform this action', 403),
      );
    }
    next();
  };
}
