import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

/**
 * Separation-of-duties guard (operator governance).
 *
 * Nobody may review, approve or reject anything they created or submitted,
 * or anything belonging to a company where they're staff.
 */
export async function assertNotSelfOrCompanyStaff(
  prisma: PrismaClient,
  ctx: SessionContext,
  input: {
    companyId: string;
    createdByUserId?: string | null;
    submittedByUserId?: string | null;
    /** Extra user ids that must not decide (e.g. uploader). */
    forbiddenActorIds?: Array<string | null | undefined>;
    actionLabel: string;
  },
): Promise<void> {
  const actorId = ctx.userId;
  const forbidden = new Set<string>(
    [input.createdByUserId, input.submittedByUserId, ...(input.forbiddenActorIds ?? [])].filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    ),
  );

  if (forbidden.has(actorId)) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      `Separation of duties: you cannot ${input.actionLabel} a record you created or submitted`,
      403,
    );
  }

  // Any staff assignment in the owning company blocks review/decision.
  const staff = await prisma.staffAssignment.findFirst({
    where: { userId: actorId, companyId: input.companyId, active: true },
    select: { id: true },
  });
  if (staff) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      `Separation of duties: you cannot ${input.actionLabel} records belonging to a company where you are staff`,
      403,
    );
  }
}

/**
 * A platform admin account must not also be operator staff.
 * Used as a server-side invariant guard.
 */
export async function assertNotDualAdminAndOperatorStaff(
  prisma: PrismaClient,
  userId: string,
): Promise<void> {
  const assignments = await prisma.staffAssignment.findMany({
    where: { userId, active: true },
    include: { role: true },
  });
  const isAdmin = assignments.some((a) => a.role?.name === 'MARALINK_ADMIN');
  const isOperatorStaff = assignments.some((a) => a.role?.name !== 'MARALINK_ADMIN');
  if (isAdmin && isOperatorStaff) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      'Separation of duties: a platform admin account cannot also be operator staff',
      403,
    );
  }
}
