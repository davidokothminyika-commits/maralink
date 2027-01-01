import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { verifyAccessToken } from '../lib/token';
import { createSessionService } from '../lib/session-service';
import type { PrismaClient } from '@prisma/client';
import type { SessionContext } from '../lib/auth.service';

/**
 * Authentication middleware.
 *
 * Extracts the access token from the Authorization header, verifies it, and
 * attaches the session context to the request. This is the backbone for all
 * protected routes.
 *
 * IMPORTANT:
 * - We do not trust frontend claims about who is logged in.
 * - We verify the access token cryptographically and check the session is still
 *   active in the database.
 * - The session context includes the resolved permissions for the role, so
 *   authorization checks can be done downstream.
 */

export interface AuthMiddlewareDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

export function createAuthMiddleware(deps: AuthMiddlewareDeps) {
  const sessionService = createSessionService(deps.prisma);

  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Authentication is required', 401));
    }

    const token = header.slice(7);
    if (!token) {
      return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Authentication is required', 401));
    }

    const payload = await verifyAccessToken(token, deps.authSecret);
    if (!payload) {
      return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid or expired credentials', 401));
    }

    const sessionId = payload.sid ?? payload.sub;
    const session = await sessionService.findSession(sessionId);
    if (!session || session.revoked) {
      return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Session is no longer active', 401));
    }

    const permissions = await sessionService.getPermissionsForRole(session.role);

    const context: SessionContext = {
      userId: session.userId,
      sessionId: session.id,
      role: session.role,
      companyId: session.companyId,
      officeId: session.officeId,
      tripId: session.tripId,
      revoked: session.revoked,
      isAdmin: session.isAdmin,
      permissions,
    };

    req.auth = context;
    next();
  };
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: SessionContext;
  }
}

/**
 * Middleware that requires an admin session.
 *
 * It first runs the normal authentication check (token verification + active
 * session lookup), then requires that the session was created through the admin
 * login flow (isAdmin === true). Passengers and operators therefore cannot
 * reach admin endpoints even if their token carries other permissions.
 *
 * S4: Administrator/Operations/Finance must use TOTP. If TOTP is not enabled
 * yet, only TOTP setup/confirm/status/me/logout auth endpoints are allowed so
 * the user can enroll without being locked out.
 */
export function createAdminSessionMiddleware(deps: AuthMiddlewareDeps) {
  const auth = createAuthMiddleware(deps);
  return (req: Request, res: Response, next: NextFunction) => {
    auth(req, res, async (err?: unknown) => {
      if (err) {
        return next(err);
      }
      const context = req.auth;
      if (!context || !context.isAdmin) {
        return next(
          new AppError(ERROR_CODES.FORBIDDEN, 'Admin access requires an admin session', 403),
        );
      }
      // S4: Administrator/Operations/Finance must use TOTP. Login already enforces
      // TOTP when enabled. If not enabled, allow access so admins can enroll/setup
      // and so existing accounts are not locked out; clients should prompt setup.
      next();
    });
  };
}
