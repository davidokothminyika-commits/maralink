/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertNotSelfOrCompanyStaff } from './separation-of-duties';

export function createLocationService(deps: { prisma: PrismaClient }) {
  return {
    async list(ctx: SessionContext, status?: string) {
      const where: any = {};
      if (status) where.status = status;
      // S4: OPERATIONS manages/approves locations (and ADMINISTRATOR may view). Others see approved only.
      if (ctx.role !== 'ADMINISTRATOR' && ctx.role !== 'OPERATIONS') {
        where.status = 'APPROVED';
      }
      return deps.prisma.location.findMany({ where, orderBy: { name: 'asc' } });
    },
    async get(ctx: SessionContext, id: string) {
      const loc = await deps.prisma.location.findUnique({ where: { id } });
      if (!loc) throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      if (ctx.role !== 'ADMINISTRATOR' && ctx.role !== 'OPERATIONS' && loc.status !== 'APPROVED') {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      }
      return loc;
    },
    async requestNew(
      ctx: SessionContext,
      companyId: string,
      input: { name: string; region?: string },
    ) {
      // Stop requests (location requests) are operator-side records.
      if (ctx.role !== 'OPERATIONS') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the operator side can request stops', 403);
      }
      const owns = await deps.prisma.staffAssignment.findFirst({
        where: { userId: ctx.userId, companyId, role: { name: 'OPERATIONS' }, active: true },
      });
      if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      return deps.prisma.location.create({
        data: {
          name: input.name,
          region: input.region,
          status: 'PENDING',
          requestedByCompanyId: companyId,
          requestedByUserId: ctx.userId,
        },
      });
    },
    async approve(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const loc = await deps.prisma.location.findUnique({ where: { id } });
      if (!loc) throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      if (loc.status !== 'PENDING') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only pending locations can be approved',
          422,
        );
      }
      let guard: { selfApproval: boolean } = { selfApproval: false };
      if (loc.requestedByCompanyId) {
        guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
          companyId: loc.requestedByCompanyId,
          forbiddenActorIds: [loc.requestedByUserId],
          actionLabel: 'approve',
          reason,
        });
      }
      const updated = await deps.prisma.location.update({
        where: { id },
        data: {
          status: 'APPROVED',
          approvedBy: ctx.userId,
          approvedAt: new Date(),
          decisionReason: reason ?? null,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'location_approve',
          category: 'location',
          resourceType: 'Location',
          resourceId: id,
          companyId: loc.requestedByCompanyId ?? undefined,
          summary: `Approved stop request ${id}${guard.selfApproval ? ' (self-approval; reason recorded)' : ''}`,
        },
      });
      return updated;
    },
    async reject(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const loc = await deps.prisma.location.findUnique({ where: { id } });
      if (!loc) throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      if (loc.status !== 'PENDING') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only pending locations can be rejected',
          422,
        );
      }
      let _guard: { selfApproval: boolean } = { selfApproval: false };
      if (loc.requestedByCompanyId) {
        _guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
          companyId: loc.requestedByCompanyId,
          forbiddenActorIds: [loc.requestedByUserId],
          actionLabel: 'reject',
          reason,
        });
      }
      const updated = await deps.prisma.location.update({
        where: { id },
        data: {
          status: 'REJECTED',
          rejectedByUserId: ctx.userId,
          rejectedAt: new Date(),
          decisionReason: reason ?? null,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'location_reject',
          category: 'location',
          resourceType: 'Location',
          resourceId: id,
          companyId: loc.requestedByCompanyId ?? undefined,
          summary: `Rejected stop request ${id}`,
        },
      });
      return updated;
    },
    async create(
      ctx: SessionContext,
      input: {
        name: string;
        code?: string;
        region?: string;
        latitude?: number;
        longitude?: number;
      },
    ) {
      if (ctx.role !== 'ADMINISTRATOR' && ctx.role !== 'OPERATIONS')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const created = await deps.prisma.location.create({
        data: {
          ...input,
          status: 'APPROVED',
          approvedBy: ctx.userId,
          approvedAt: new Date(),
          createdByUserId: ctx.userId,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'location_create',
          category: 'location',
          resourceType: 'Location',
          resourceId: created.id,
          summary: `Admin created location ${created.name}`,
        },
      });
      return created;
    },
  };
}


