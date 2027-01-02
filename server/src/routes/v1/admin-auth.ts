import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { createOtpService } from '../../lib/otp.service';
import {
  lookupPhone,
  activateUserForPhone,
  hashOtpCode,
  recordOtpVerification,
} from '../../lib/user.service';
import { createAuthService, resolveRoleAndPermissions } from '../../lib/auth.service';
import { createSessionService } from '../../lib/session-service';
import {
  deriveEncryptionKey,
  encryptSecret,
  decryptSecretWithFallback,
  generateTotpSecret,
  buildTotpUri,
  buildQrDataUrl,
  verifyTotpCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  consumeRecoveryCode,
  isLocked,
  TOTP_LIMITS,
} from '../../lib/totp.service';
import type { PrismaClient } from '@prisma/client';

const phoneSchema = z.object({
  phone: z.string().trim().min(1, 'Phone is required').max(32),
});

const otpRequestSchema = phoneSchema;

const otpVerifySchema = z.object({
  phone: z.string().trim().min(1, 'Phone is required').max(32),
  code: z.string().max(32).optional(),
  requestId: z.string().max(64).optional(),
});

const adminLoginSchema = z.object({
  phone: z.string().trim().min(1, 'Phone is required').max(32),
  code: z.string().min(1, 'Code is required').max(32),
  totpCode: z.string().max(16).optional(),
  recoveryCode: z.string().max(32).optional(),
});

const totpConfirmSchema = z.object({
  code: z.string().min(1, 'Code is required').max(16),
});

export interface AdminAuthRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
  totpEncryptionKey: Buffer;
  otpProvider: import('../../lib/otp-provider').OtpProviderAdapter;
  otpPolicy?: import('../../lib/otp-provider').OtpPolicy;
}

export function createAdminAuthRouter(deps: AdminAuthRouterDeps): Router {
  const router = Router();
  const otpService = createOtpService({ provider: deps.otpProvider, policy: deps.otpPolicy });
  const sessionService = createSessionService(deps.prisma);
  const authService = createAuthService(sessionService);
  const authMiddleware = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });
  const encKey = deps.totpEncryptionKey;
  // Older setups encrypted TOTP secrets with a key derived from AUTH_SECRET.
  // Decrypt those with the legacy key and re-encrypt with TOTP_ENCRYPTION_KEY.
  const legacyKeys = [deriveEncryptionKey(deps.authSecret)];

  function decryptUserSecret(encrypted: string): { plain: string; usedLegacyKey: boolean } {
    return decryptSecretWithFallback(encrypted, encKey, legacyKeys);
  }

  function requireAdminSession(req: Request, res: Response, next: NextFunction) {
    authMiddleware(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (!req.auth || !req.auth.isAdmin) {
        return next(
          new AppError(ERROR_CODES.FORBIDDEN, 'Admin access requires an admin session', 403),
        );
      }
      next();
    });
  }

  // Step 1: request an OTP (generic).
  router.post('/otp/request', validate({ body: otpRequestSchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as { phone: string };
      const { usable, normalized } = lookupPhone(body.phone);
      const target = usable ? normalized! : body.phone;
      const issued = await otpService.requestOtp({
        phone: target,
        requestId: req.requestId,
        ip: req.ip,
      });
      return res.json({ data: issued });
    } catch (error) {
      next(error);
    }
  });

  // Step 1: verify the first OTP (generic, activates user if pending).
  router.post('/otp/verify', validate({ body: otpVerifySchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as { phone: string; code?: string };
      const { usable, normalized } = lookupPhone(body.phone);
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
        code: body.code,
        requestId: req.requestId,
      });
      if (outcome.outcome === 'accepted') {
        await activateUserForPhone(normalized!);
        if (body.code) {
          await recordOtpVerification({
            phone: normalized!,
            codeHash: hashOtpCode(body.code),
            requestId: req.requestId,
            outcome,
          });
        }
      }
      return res.json({ data: { outcome: outcome.outcome } });
    } catch (error) {
      next(error);
    }
  });

  // Admin login: phone + first OTP, then TOTP (or recovery code) if enabled.
  router.post('/login', validate({ body: adminLoginSchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as {
        phone: string;
        code: string;
        totpCode?: string;
        recoveryCode?: string;
      };
      const { usable, normalized } = lookupPhone(body.phone);
      if (!usable) {
        return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid credentials', 401));
      }

      const firstOutcome = await otpService.verifyOtp({
        phone: normalized!,
        code: body.code,
        requestId: req.requestId,
      });
      if (firstOutcome.outcome !== 'accepted') {
        return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid credentials', 401));
      }

      const user = await deps.prisma.user.findUnique({ where: { phone: normalized! } });
      if (!user) {
        return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid credentials', 401));
      }
      const ADMIN_APP_ROLES = new Set(['ADMINISTRATOR', 'OPERATIONS', 'FINANCE']);
      const assignment = await deps.prisma.staffAssignment.findFirst({
        where: { userId: user.id, active: true },
        include: { role: true },
        orderBy: { createdAt: 'asc' },
      });
      if (!assignment || !ADMIN_APP_ROLES.has(assignment.role.name)) {
        return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid credentials', 401));
      }

      const roleGrant = await resolveRoleAndPermissions(assignment.role.name);

      // TOTP gate.
      if (user.totpEnabled) {
        if (isLocked(user.totpLockedUntil)) {
          return next(
            new AppError(
              ERROR_CODES.TOO_MANY_REQUESTS,
              'TOTP verification is temporarily locked',
              429,
            ),
          );
        }

        let totpOk = false;
        if (body.recoveryCode) {
          const idx = consumeRecoveryCode(user.totpRecoveryCodeHashes, body.recoveryCode);
          if (idx >= 0) {
            const newHashes = [...user.totpRecoveryCodeHashes];
            newHashes.splice(idx, 1);
            await deps.prisma.user.update({
              where: { id: user.id },
              data: {
                totpRecoveryCodeHashes: newHashes,
                totpFailedAttempts: 0,
                totpLockedUntil: null,
              },
            });
            totpOk = true;
          }
        } else if (body.totpCode && user.totpSecretEncrypted) {
          try {
            const { plain: secret, usedLegacyKey } = decryptUserSecret(user.totpSecretEncrypted);
            totpOk = verifyTotpCode(secret, body.totpCode);
            if (totpOk && usedLegacyKey) {
              await deps.prisma.user.update({
                where: { id: user.id },
                data: { totpSecretEncrypted: encryptSecret(secret, encKey) },
              });
            }
          } catch {
            totpOk = false;
          }
        }

        if (!totpOk) {
          const failed = user.totpFailedAttempts + 1;
          const lock =
            failed >= TOTP_LIMITS.MAX_FAILED_ATTEMPTS
              ? new Date(Date.now() + TOTP_LIMITS.LOCK_MINUTES * 60 * 1000)
              : null;
          await deps.prisma.user.update({
            where: { id: user.id },
            data: { totpFailedAttempts: failed, totpLockedUntil: lock },
          });
          return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid TOTP code', 401));
        }

        await deps.prisma.user.update({
          where: { id: user.id },
          data: { totpFailedAttempts: 0, totpLockedUntil: null },
        });
      }

      const credentials = await authService.issueCredentialsForPhone(
        {
          userId: user.id,
          phone: normalized!,
          code: body.code,
          requestId: req.requestId,
          companyId: assignment.companyId ?? undefined,
          officeId: assignment.officeId ?? undefined,
        },
        roleGrant,
        deps.authSecret,
        { isAdmin: true, accessTokenLifetime: '5m', totpVerifiedAt: user.totpEnabled ? new Date() : undefined },
      );

      return res.json({
        data: {
          accessToken: credentials.accessToken,
          refreshToken: credentials.refreshToken,
          sessionId: credentials.sessionId,
          expiresAt: credentials.expiresAt.toISOString(),
          user: {
            id: user.id,
            status: user.status,
            companyId: assignment.companyId ?? null,
            officeId: assignment.officeId ?? null,
          },
          role: roleGrant.role,
          permissions: roleGrant.permissions,
          companyId: assignment.companyId ?? null,
          officeId: assignment.officeId ?? null,
          totpEnabled: user.totpEnabled,
          totpSetupRequired: !user.totpEnabled,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  // TOTP setup (requires admin session). Returns QR code + recovery codes (shown once).
  router.post('/totp/setup', requireAdminSession, async (req, res, next) => {
    try {
      const userId = req.auth!.userId;
      const user = await deps.prisma.user.findUnique({ where: { id: userId } });
      if (!user) return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));

      const secret = generateTotpSecret();
      const encrypted = encryptSecret(secret, encKey);
      const recoveryCodes = generateRecoveryCodes();
      const recoveryHashes = recoveryCodes.map(hashRecoveryCode);
      const uri = buildTotpUri(secret, user.phone ?? userId);
      const qrDataUrl = await buildQrDataUrl(uri);

      await deps.prisma.user.update({
        where: { id: userId },
        data: {
          totpSecretEncrypted: encrypted,
          totpEnabled: false,
          totpRecoveryCodeHashes: recoveryHashes,
          totpFailedAttempts: 0,
          totpLockedUntil: null,
        },
      });

      return res.json({ data: { secret, qrDataUrl, recoveryCodes } });
    } catch (error) {
      next(error);
    }
  });

  // TOTP confirm: verify a code to enable TOTP.
  router.post(
    '/totp/confirm',
    requireAdminSession,
    validate({ body: totpConfirmSchema }),
    async (req, res, next) => {
      try {
        const userId = req.auth!.userId;
        const user = await deps.prisma.user.findUnique({ where: { id: userId } });
        if (!user || !user.totpSecretEncrypted) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'TOTP setup not started', 404));
        }
        let secret: string;
        let usedLegacyKey = false;
        try {
          const decrypted = decryptUserSecret(user.totpSecretEncrypted);
          secret = decrypted.plain;
          usedLegacyKey = decrypted.usedLegacyKey;
        } catch {
          return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid TOTP code', 401));
        }
        const code = (req.validated.body as { code: string }).code;
        if (!verifyTotpCode(secret, code)) {
          return next(new AppError(ERROR_CODES.UNAUTHORIZED, 'Invalid TOTP code', 401));
        }
        await deps.prisma.user.update({
          where: { id: userId },
          data: {
            totpEnabled: true,
            totpFailedAttempts: 0,
            totpLockedUntil: null,
            ...(usedLegacyKey ? { totpSecretEncrypted: encryptSecret(secret, encKey) } : {}),
          },
        });
        // S4: only the confirming session becomes TOTP-verified; revoke other admin sessions.
        const sessionId = req.auth!.sessionId;
        await deps.prisma.session.update({
          where: { id: sessionId },
          data: { totpVerifiedAt: new Date() } as unknown as { totpVerifiedAt: Date },
        });
        await deps.prisma.session.updateMany({
          where: { userId, isAdmin: true, id: { not: sessionId }, revoked: false },
          data: { revoked: true },
        });
        return res.json({ data: { enabled: true } });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}

