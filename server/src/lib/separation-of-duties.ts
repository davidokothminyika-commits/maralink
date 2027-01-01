import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

export type ApprovalGuardResult = {
  /** True when the actor is approving/reviewing their own change and policy allows it. */
  selfApproval: boolean;
};

function isTwoPersonApprovalEnabled(): boolean {
  // Default off. Controlled by env TWO_PERSON_APPROVAL=on|off.
  return (process.env.TWO_PERSON_APPROVAL ?? 'off').toLowerCase() === 'on';
}

/**
 * Separation-of-duties / self-approval guard (S4).
 *
 * Controls all self-approval, including routes, fares, refunds, documents and stops.
 *
 * - When TWO_PERSON_APPROVAL is on: a different person must approve; self-approval is blocked.
 * - When off (default): one authorised person may approve their own change, but a reason is
 *   required and the action must be recorded as self-approved in the audit log.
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
    /** Required when self-approval is allowed (two-person setting off). */
    reason?: string | null;
  },
): Promise<ApprovalGuardResult> {
  const actorId = ctx.userId;
  const forbidden = new Set<string>(
    [input.createdByUserId, input.submittedByUserId, ...(input.forbiddenActorIds ?? [])].filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    ),
  );

  if (!forbidden.has(actorId)) {
    return { selfApproval: false };
  }

  if (isTwoPersonApprovalEnabled()) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      `Separation of duties: a different person must ${input.actionLabel} this record (two-person approval is enabled)`,
      403,
    );
  }

  const reason = (input.reason ?? '').trim();
  if (!reason) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `A reason is required when you ${input.actionLabel} your own change`,
      400,
    );
  }

  return { selfApproval: true };
}

/**
 * Legacy guard removed for single-company model: admins may hold company roles.
 * Kept as a no-op; S4 removes dual-role semantics.
 */
export async function assertNotDualAdminAndOperatorStaff(
  _prisma: PrismaClient,
  _userId: string,
): Promise<void> {
  // intentionally no-op (single-company model)
}
