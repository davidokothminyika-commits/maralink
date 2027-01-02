import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createOtpService } from '../../lib/otp.service';
import {
  lookupPhone,
  activateUserForPhone,
  hashOtpCode,
  recordOtpVerification,
} from '../../lib/user.service';
import { createAuthService, resolveRoleAndPermissions } from '../../lib/auth.service';
import { createSessionService } from '../../lib/session-service';
import type { PrismaClient } from '@prisma/client';

/**
 * Authentication routes.
 *
 * Slice 1: phone verification and login.
 *
 * Endpoints:
 * - POST /auth/otp/request    Request an OTP for a phone number. Response is
 *   deliberately generic so it does not reveal whether the phone already has an
 *   account.
 * - POST /auth/otp/verify     Verify an OTP code. On acceptance the user is
 *   activated (or already active) without leaking existence.
 * - POST /auth/login          Verify phone + code and issue session + access
 *   token + refresh token.
 *
 * Refresh tokens are hashed and stored server-side; the plain-text value is
 * returned once to the client.
 */

const phoneSchema = z.object({
  phone: z.string().trim().min(1, 'Phone is required').max(32),
});

const otpRequestSchema = phoneSchema;

const otpVerifySchema = z.object({
  phone: z.string().trim().min(1, 'Phone is required').max(32),
  code: z.string().max(32).optional(),
  requestId: z.string().max(64).optional(),
});

const loginSchema = z.object({
  phone: z.string().trim().min(1, 'Phone is required').max(32),
  code: z.string().min(1, 'Code is required').max(32),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required').max(256),
});
type RefreshTokenBody = z.infer<typeof refreshTokenSchema>;

export interface AuthRouterDeps {
  prisma: PrismaClient;
  /** Signing secret for access tokens and refresh-token hashing. In production
   * this must be an explicit, secure value. The current value is a development
   * default and is not an approved production secret. */
  authSecret: Buffer;
  /** OTP provider to use for delivery. A mock provider is used in development
   * only; production must refuse to start with it. */
  otpProvider: import('../../lib/otp-provider').OtpProviderAdapter;
  /** Optional OTP policy overrides. These are unresolved business-policy values
   * and are not approved production values. */
  otpPolicy?: import('../../lib/otp-provider').OtpPolicy;
}

type OtpRequestBody = z.infer<typeof otpRequestSchema>;
type OtpVerifyBody = z.infer<typeof otpVerifySchema>;
type LoginBody = z.infer<typeof loginSchema>;

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();

  const otpService = createOtpService({
    provider: deps.otpProvider,
    policy: deps.otpPolicy,
  });

  const sessionService = createSessionService(deps.prisma);
  const authService = createAuthService(sessionService);

  /**
   * Request an OTP for a phone number.
   *
   * The response is generic. It does not reveal whether the phone already has an
   * account.
   */
  router.post('/otp/request', validate({ body: otpRequestSchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as OtpRequestBody;
      const phoneRaw = body.phone;
      const { usable, normalized } = lookupPhone(phoneRaw);

      if (!usable) {
        // We do not reveal whether this phone is registered. Return the same
        // generic pending response for any non-usable input so callers cannot
        // enumerate.
        const issued = await otpService.requestOtp({
          phone: phoneRaw,
          requestId: req.requestId,
          ip: req.ip,
        });
        return res.json({ data: issued });
      }

      const issued = await otpService.requestOtp({
        phone: normalized!,
        requestId: req.requestId,
        ip: req.ip,
      });
      return res.json({ data: issued });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Verify an OTP code.
   *
   * On acceptance, the user is activated (created if new, or reactivated if
   * pending). The response does not reveal whether the phone previously existed.
   */
  router.post('/otp/verify', validate({ body: otpVerifySchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as OtpVerifyBody;
      const phoneRaw = body.phone;
      const code = body.code;
      const { usable, normalized } = lookupPhone(phoneRaw);

      if (!usable) {
        return next(
          new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            'Phone must be a valid international number',
            400,
          ),
        );
      }

      const outcome = await otpService.verifyOtp({
        phone: normalized!,
        code,
        requestId: req.requestId,
      });

      if (outcome.outcome === 'accepted') {
        await activateUserForPhone(normalized!);

        // Record the verification for audit/replay analysis.
        if (code) {
          await recordOtpVerification({
            phone: normalized!,
            codeHash: hashOtpCode(code),
            requestId: req.requestId,
            outcome,
          });
        }
      }

      // Always return a generic outcome. Do not leak whether verification
      // succeeded in a way that reveals account existence.
      return res.json({
        data: {
          outcome: outcome.outcome,
          ...(outcome.verifiedAt ? { verifiedAt: outcome.verifiedAt.toISOString() } : {}),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Log in with a phone and OTP code.
   *
   * This verifies the code, activates the user if needed, and issues a session,
   * access token, and refresh token. The refresh token value is returned once and
   * must be stored by the client; we store only its hash.
   */
  router.post('/login', validate({ body: loginSchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as LoginBody;
      const phoneRaw = body.phone;
      const code = body.code;
      const { usable, normalized } = lookupPhone(phoneRaw);

      if (!usable) {
        return next(
          new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            'Phone must be a valid international number',
            400,
          ),
        );
      }

      const outcome = await otpService.verifyOtp({
        phone: normalized!,
        code,
        requestId: req.requestId,
      });

      if (outcome.outcome !== 'accepted') {
        return next(new AppError(ERROR_CODES.VALIDATION_ERROR, 'Invalid verification code', 400));
      }

      // Activate or confirm the user. This does not reveal existence to the
      // caller because the same successful login path is taken either way.
      const user = await activateUserForPhone(normalized!);

      // Resolve the role and permissions to issue for this session.
      // S4: client app is for boarding/passenger. Prefer a non-admin-app staff role.
      const assignments = await deps.prisma.staffAssignment.findMany({
        where: { userId: user.id, active: true },
        include: { role: true },
        orderBy: { createdAt: 'asc' },
      });
      const ADMIN_APP_ROLES = new Set(['ADMINISTRATOR', 'OPERATIONS', 'FINANCE']);
      const clientAssignment =
        assignments.find((a) => !ADMIN_APP_ROLES.has(a.role.name)) ?? null;
      const adminOnly = !clientAssignment && assignments.some((a) => ADMIN_APP_ROLES.has(a.role.name));
      if (adminOnly) {
        return next(
          new AppError(
            ERROR_CODES.FORBIDDEN,
            'This account must sign in through the admin app with TOTP',
            403,
          ),
        );
      }
      const assignment = clientAssignment;
      const roleName = assignment?.role?.name ?? 'USER';

      let roleGrant;
      try {
        roleGrant = await resolveRoleAndPermissions(roleName);
      } catch (error) {
        if (error instanceof AppError && error.code === ERROR_CODES.NOT_FOUND) {
          // The assigned role is missing; fall back to USER.
          try {
            roleGrant = await resolveRoleAndPermissions('USER');
          } catch (fallbackError) {
            if (fallbackError instanceof AppError && fallbackError.code === ERROR_CODES.NOT_FOUND) {
              return next(
                new AppError(
                  ERROR_CODES.SERVICE_NOT_READY,
                  'Authentication is not configured',
                  503,
                ),
              );
            }
            throw fallbackError;
          }
        } else {
          throw error;
        }
      }

      const credentials = await authService.issueCredentialsForPhone(
        {
          userId: user.id,
          phone: normalized!,
          code,
          requestId: req.requestId,
          companyId: assignment?.companyId ?? undefined,
          officeId: assignment?.officeId ?? undefined,
        },
        roleGrant,
        deps.authSecret,
      );

      if (code) {
        await recordOtpVerification({
          phone: normalized!,
          codeHash: hashOtpCode(code),
          requestId: req.requestId,
          outcome,
        });
      }

      return res.json({
        data: {
          accessToken: credentials.accessToken,
          refreshToken: credentials.refreshToken,
          sessionId: credentials.sessionId,
          expiresAt: credentials.expiresAt.toISOString(),
          user: {
            id: user.id,
            phone: user.phone ?? normalized!,
            status: user.status,
            companyId: assignment?.companyId ?? null,
            officeId: assignment?.officeId ?? null,
          },
          role: roleGrant.role,
          permissions: roleGrant.permissions,
          companyId: assignment?.companyId ?? null,
          officeId: assignment?.officeId ?? null,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Refresh access credentials using a valid refresh token.
   *
   * The refresh token is verified against the database (hash check), the session
   * is checked, and a new refresh token is issued (rotating the old one). If the
   * refresh token has been reused (family revocation detected), the whole family
   * is revoked and the request is rejected.
   */
  router.post('/refresh', validate({ body: refreshTokenSchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as RefreshTokenBody;
      const refreshTokenValue = body.refreshToken;

      const credentials = await authService.refresh(refreshTokenValue, deps.authSecret);

      if (!credentials) {
        return next(
          new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid or expired refresh token', 401),
        );
      }

      return res.json({
        data: {
          accessToken: credentials.accessToken,
          refreshToken: credentials.refreshToken,
          sessionId: credentials.sessionId,
          expiresAt: credentials.expiresAt.toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Log out the current user.
   *
   * Requires a valid access token. Revokes the session and all associated refresh
   * tokens. After this call, the access token and refresh token are no longer
   * valid.
   */
  router.post(
    '/logout',
    createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret }),
    async (req, res, next) => {
      try {
        const sessionId = req.auth?.sessionId;
        if (!sessionId) {
          return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Authentication is required', 401));
        }

        await sessionService.revokeSession(sessionId);
        await sessionService.revokeRefreshTokensForSession(sessionId);

        return res.status(204).send();
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Return the current authenticated principal's context.
   *
   * This is a convenience endpoint for testing and debugging. It requires
   * authentication and returns the session context including resolved
   * permissions.
   */
  router.get(
    '/me',
    createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret }),
    async (req, res, next) => {
      try {
        const user = await deps.prisma.user.findUnique({
          where: { id: req.auth!.userId },
          select: { phone: true },
        });
        let companyId = req.auth?.companyId ?? null;
        if (!companyId) {
          const assignment = await deps.prisma.staffAssignment.findFirst({
            where: { userId: req.auth!.userId, active: true },
            select: { companyId: true },
            orderBy: { createdAt: 'asc' },
          });
          companyId = assignment?.companyId ?? null;
          companyId = assignment?.companyId ?? null;
        }
        const company = companyId
          ? await deps.prisma.company.findUnique({
              where: { id: companyId },
              select: { id: true, name: true, status: true, isMaralink: true },
            })
          : null;
        return res.json({
          data: {
            userId: req.auth?.userId,
            phone: user?.phone ?? null,
            role: req.auth?.role,
            permissions: req.auth?.permissions,
            companyId,
            officeId: req.auth?.officeId ?? null,
            company: company
              ? {
                  id: company.id,
                  name: company.name,
                  status: company.status,
                  isMaralink: company.isMaralink,
                }
              : null,
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * A route that requires the 'system:read' permission.
   *
   * This endpoint exists to verify that the authorization middleware correctly
   * enforces permission-based access control. It is not a product feature; it is
   * a test scaffold for authorization.
   */
  router.get(
    '/admin-only',
    createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret }),
    requirePermission('system:read'),
    (req, res) => {
      return res.json({ data: { ok: true } });
    },
  );

  return router;
}


