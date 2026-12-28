import type { PrismaClient } from '@prisma/client';

/**
 * Audit service for recording sensitive administrative actions.
 *
 * All audit entries are append-only. Corrections use compensating entries.
 */

export interface AuditService {
  record(input: {
    action: string;
    category: string;
    actorUserId?: string;
    actorRole?: string;
    resourceType?: string;
    resourceId?: string;
    companyId?: string;
    officeId?: string;
    summary?: string;
    requestId?: string;
  }): Promise<void>;
}

export function createAuditService(prisma: PrismaClient): AuditService {
  return {
    async record(input) {
      await prisma.auditLog.create({
        data: {
          action: input.action,
          category: input.category,
          actorUserId: input.actorUserId,
          actorRole: input.actorRole,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          companyId: input.companyId,
          officeId: input.officeId,
          summary: input.summary,
          requestId: input.requestId,
        },
      });
    },
  };
}
