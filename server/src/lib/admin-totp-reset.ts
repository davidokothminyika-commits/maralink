import type { PrismaClient } from '@prisma/client';
import { createAuditService } from './audit-service';
import { lookupPhone } from './user.service';

export class AdminTotpResetError extends Error {}

/**
 * Reset an admin's TOTP authenticator, recovery codes and lockout state.
 * Records an audit entry so the reset can be traced. The admin must re-enrol
 * on next login.
 */
export async function resetAdminTotp(
  prisma: PrismaClient,
  phoneArg: string,
): Promise<{ userId: string; phone: string }> {
  const { usable, normalized } = lookupPhone(phoneArg);
  const nPhone = usable && normalized ? normalized : phoneArg;

  const user = await prisma.user.findUnique({ where: { phone: nPhone } });
  if (!user) {
    throw new AdminTotpResetError(`No user found for ${nPhone}`);
  }

  const assignment = await prisma.staffAssignment.findFirst({
    where: { userId: user.id, active: true },
    include: { role: true },
  });
  if (!assignment || assignment.role.name !== 'ADMINISTRATOR') {
    throw new AdminTotpResetError(`User ${nPhone} is not an active Maralink admin`);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      totpSecretEncrypted: null,
      totpEnabled: false,
      totpRecoveryCodeHashes: [],
      totpFailedAttempts: 0,
      totpLockedUntil: null,
    },
  });

  const audit = createAuditService(prisma);
  await audit.record({
    action: 'admin_totp_reset',
    category: 'admin',
    actorRole: 'SYSTEM',
    resourceType: 'User',
    resourceId: user.id,
    companyId: assignment.companyId,
    summary: `TOTP authenticator reset for admin ${nPhone} via server CLI`,
  });

  return { userId: user.id, phone: nPhone };
}

