/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertNotSelfOrCompanyStaff } from './separation-of-duties';

export function createFareService(deps: { prisma: PrismaClient }) {
  async function assertOperatorOwner(ctx: SessionContext, companyId: string) {
    if (ctx.role !== 'OPERATIONS') {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        'Only the operator side can perform this action',
        403,
      );
    }
    const owns = await deps.prisma.staffAssignment.findFirst({
      where: { userId: ctx.userId, companyId, role: { name: 'OPERATIONS' }, active: true },
    });
    if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    const company = await deps.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
    if (company.status !== 'APPROVED') {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        'Company must be approved before performing this action',
        403,
      );
    }
    return company;
  }

  return {
    async createFare(ctx: SessionContext, companyId: string, input: any) {
      await assertOperatorOwner(ctx, companyId);
      const route = await deps.prisma.route.findUnique({ where: { id: input.routeId } });
      if (!route || route.companyId !== companyId)
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      return deps.prisma.fare.create({
        data: {
          companyId,
          routeId: input.routeId,
          originLocationId: input.originLocationId,
          destinationLocationId: input.destinationLocationId,
          amount: input.amount,
          currency: input.currency ?? 'KES',
          status: 'DRAFT',
          effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : undefined,
          effectiveTo: input.effectiveTo ? new Date(input.effectiveTo) : undefined,
          createdByUserId: ctx.userId,
        },
      });
    },
    async submitFare(ctx: SessionContext, id: string) {
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      await assertOperatorOwner(ctx, fare.companyId);
      if (fare.status !== 'DRAFT')
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only draft fares can be submitted', 422);
      return deps.prisma.fare.update({
        where: { id },
        data: { status: 'SUBMITTED', submittedByUserId: ctx.userId, submittedAt: new Date() },
      });
    },
    async listFares(ctx: SessionContext, companyId: string) {
      if (ctx.role === 'ADMINISTRATOR') {
        // admin ok
      } else if (
        ctx.role === 'OPERATIONS' ||
        ctx.role === 'BOARDING' ||
        ctx.role === 'BOARDING'
      ) {
        const owns = await deps.prisma.staffAssignment.findFirst({
          where: { userId: ctx.userId, companyId, active: true },
        });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
        const company = await deps.prisma.company.findUnique({
          where: { id: companyId },
          select: { status: true },
        });
        if (!company) throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
        if (company.status !== 'APPROVED')
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            'Company must be approved before performing this action',
            403,
          );
      } else {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      const where: any = companyId ? { companyId } : {};
      return deps.prisma.fare.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: { originLocation: true, destinationLocation: true, route: true, company: true },
      });
    },
    async listAllFares(ctx: SessionContext) {
      // S4: OPERATIONS owns fare approval/review queue; ADMINISTRATOR may view.
      if (ctx.role !== 'ADMINISTRATOR' && ctx.role !== 'OPERATIONS')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      return deps.prisma.fare.findMany({
        orderBy: { createdAt: 'desc' },
        include: { originLocation: true, destinationLocation: true, route: true, company: true },
      });
    },
    async getFare(ctx: SessionContext, id: string) {
      const fare = await deps.prisma.fare.findUnique({
        where: { id },
        include: { originLocation: true, destinationLocation: true, route: true },
      });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (ctx.role === 'ADMINISTRATOR') {
        return fare;
      }
      if (
        ctx.role === 'OPERATIONS' ||
        ctx.role === 'BOARDING' ||
        ctx.role === 'BOARDING'
      ) {
        const owns = await deps.prisma.staffAssignment.findFirst({
          where: { userId: ctx.userId, companyId: fare.companyId, active: true },
        });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
        const company = await deps.prisma.company.findUnique({
          where: { id: fare.companyId },
          select: { status: true },
        });
        if (!company) throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
        if (company.status !== 'APPROVED')
          throw new AppError(
            ERROR_CODES.FORBIDDEN,
            'Company must be approved before performing this action',
            403,
          );
        return fare;
      }
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    },
    async reviewFare(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (fare.status !== 'SUBMITTED')
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only submitted fares can be reviewed', 422);
      const guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: fare.companyId,
        createdByUserId: fare.createdByUserId,
        submittedByUserId: fare.submittedByUserId,
        actionLabel: 'review',
        reason,
      });
      const updated = await deps.prisma.fare.update({
        where: { id },
        data: { status: 'UNDER_REVIEW', reviewedByUserId: ctx.userId, reviewedAt: new Date(), decisionReason: reason ?? null },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'fare_review_start',
          category: 'fare',
          resourceType: 'Fare',
          resourceId: id,
          companyId: fare.companyId,
          summary: `Started review of fare ${id}${guard.selfApproval ? ' (self-approval; reason recorded)' : ''}`,
        },
      });
      return updated;
    },
    async approveFare(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (fare.status !== 'UNDER_REVIEW')
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only fares under review can be approved',
          422,
        );
      const guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: fare.companyId,
        createdByUserId: fare.createdByUserId,
        submittedByUserId: fare.submittedByUserId,
        actionLabel: 'approve',
        reason,
      });
      const updated = await deps.prisma.fare.update({
        where: { id },
        data: {
          status: 'APPROVED',
          reviewedByUserId: ctx.userId,
          reviewedAt: new Date(),
          decisionReason: reason ?? null,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'fare_approve',
          category: 'fare',
          resourceType: 'Fare',
          resourceId: id,
          companyId: fare.companyId,
          summary: `Approved fare ${id}${guard.selfApproval ? ' (self-approval; reason recorded)' : ''}`,
        },
      });
      return updated;
    },
    async rejectFare(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (fare.status !== 'UNDER_REVIEW')
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only fares under review can be rejected',
          422,
        );
      const _guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: fare.companyId,
        createdByUserId: fare.createdByUserId,
        submittedByUserId: fare.submittedByUserId,
        actionLabel: 'reject',
        reason,
      });
      const updated = await deps.prisma.fare.update({
        where: { id },
        data: {
          status: 'REJECTED',
          reviewedByUserId: ctx.userId,
          reviewedAt: new Date(),
          decisionReason: reason ?? null,
        },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'fare_reject',
          category: 'fare',
          resourceType: 'Fare',
          resourceId: id,
          companyId: fare.companyId,
          summary: `Rejected fare ${id}`,
        },
      });
      return updated;
    },
    async resolveFare(routeId: string, originLocationId: string, destinationLocationId: string) {
      return deps.prisma.fare.findFirst({
        where: { routeId, originLocationId, destinationLocationId, status: 'APPROVED' },
        orderBy: { createdAt: 'desc' },
      });
    },
  };
}


