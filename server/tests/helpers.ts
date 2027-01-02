import { prisma } from '../src/lib/prisma';
import { createAuthService, resolveRoleAndPermissions } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';

const TOTP_REQUIRED_ROLES = new Set(['ADMINISTRATOR', 'OPERATIONS', 'FINANCE']);

/**
 * Issues test credentials for a role with the correct login shape.
 * Admin-app roles (ADMINISTRATOR/OPERATIONS/FINANCE) are marked totpEnabled so
 * the TOTP middleware gate allows access to non-TOTP-setup endpoints.
 */
export async function loginAsRole(options: {
  userId: string;
  phone: string;
  role: string;
  authSecret: Buffer;
  isAdmin?: boolean;
  companyId?: string;
  officeId?: string;
  totpEnabled?: boolean;
}) {
  const totpEnabled = options.totpEnabled ?? TOTP_REQUIRED_ROLES.has(options.role);
  await prisma.user.update({ where: { id: options.userId }, data: { totpEnabled } });

  const sessionService = createSessionService(prisma);
  const authService = createAuthService(sessionService);
  const grant = await resolveRoleAndPermissions(options.role);
  const isAdmin = options.isAdmin ?? false;
  const totpVerifiedAt = totpEnabled && TOTP_REQUIRED_ROLES.has(options.role) ? new Date() : undefined;
  const credentials = await authService.issueCredentialsForPhone(
    {
      userId: options.userId,
      phone: options.phone,
      code: 'test',
      companyId: options.companyId,
      officeId: options.officeId,
    },
    grant,
    options.authSecret,
    { isAdmin, totpVerifiedAt },
  );

  return { ...credentials, grant };
}
