import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

/**
 * Separation-of-duties guard.
 *
 * Single-company model (S1-S3): the old blanket blocks ("admin cannot be
 * company staff" / "any company staff cannot review") no longer apply.
 * We keep the no-self-review rule: nobody may review/approve/reject a record
 * they created or submitted.
 *
 * S4 will add the two-person-approval setting (off by default). When off,
 * self-approval is allowed with a reason and audited; when on, the server
 * requires a different approver. Until S4, we only block self-review.
 */
export async function assertNotSelfOrCompanyStaff(
  _prisma: PrismaClient,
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
}

/**
 * Legacy guard removed for single-company model: admins may hold company roles.
 * Kept as a no-op to avoid touching callers during S1-S3; S4 will remove/replace.
 */
export async function assertNotDualAdminAndOperatorStaff(
  _prisma: PrismaClient,
  _userId: string,
): Promise<void> {
  // intentionally no-op (single-company model)
}
