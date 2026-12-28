/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

export function createFareService(deps: { prisma: PrismaClient }) {
  async function assertOwner(ctx: SessionContext, companyId: string) {
    if (ctx.role === 'OPERATOR_ADMIN') {
      const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
      if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    } else if (ctx.role !== 'MARALINK_ADMIN') {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    }
    const company = await deps.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
    if (ctx.role === 'OPERATOR_ADMIN' && company.status !== 'APPROVED') {
      throw new AppError(ERROR_CODES.INVALID_STATE, 'Company must be approved', 422);
    }
    return company;
  }

  return {
    async createFare(ctx: SessionContext, companyId: string, input: any) {
      await assertOwner(ctx, companyId);
      const route = await deps.prisma.route.findUnique({ where: { id: input.routeId } });
      if (!route || route.companyId !== companyId) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      return deps.prisma.fare.create({
        data: {
          companyId, routeId: input.routeId,
          originLocationId: input.originLocationId,
          destinationLocationId: input.destinationLocationId,
          amount: input.amount, currency: input.currency ?? 'KES',
          status: 'DRAFT',
          effectiveFrom: input.effectiveFrom ? new Date(input.effectiveFrom) : undefined,
          effectiveTo: input.effectiveTo ? new Date(input.effectiveTo) : undefined,
        },
      });
    },
    async submitFare(ctx: SessionContext, id: string) {
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      await assertOwner(ctx, fare.companyId);
      if (fare.status !== 'DRAFT') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only draft fares can be submitted', 422);
      return deps.prisma.fare.update({ where: { id }, data: { status: 'SUBMITTED' } });
    },
    async listFares(ctx: SessionContext, companyId: string) {
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      const where: any = companyId ? { companyId } : {};
      return deps.prisma.fare.findMany({ where, orderBy: { createdAt: 'desc' }, include: { originLocation: true, destinationLocation: true, route: true } });
    },
    async getFare(ctx: SessionContext, id: string) {
      const fare = await deps.prisma.fare.findUnique({ where: { id }, include: { originLocation: true, destinationLocation: true, route: true } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId: fare.companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      return fare;
    },
    async reviewFare(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (fare.status !== 'SUBMITTED') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only submitted fares can be reviewed', 422);
      return deps.prisma.fare.update({ where: { id }, data: { status: 'UNDER_REVIEW' } });
    },
    async approveFare(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (fare.status !== 'UNDER_REVIEW') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only fares under review can be approved', 422);
      return deps.prisma.fare.update({ where: { id }, data: { status: 'APPROVED' } });
    },
    async rejectFare(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const fare = await deps.prisma.fare.findUnique({ where: { id } });
      if (!fare) throw new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404);
      if (fare.status !== 'UNDER_REVIEW') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only fares under review can be rejected', 422);
      return deps.prisma.fare.update({ where: { id }, data: { status: 'REJECTED' } });
    },
    // Resolve direct fare for origin-destination on a route. Returns null if none.
    async resolveFare(routeId: string, originLocationId: string, destinationLocationId: string) {
      return deps.prisma.fare.findFirst({
        where: { routeId, originLocationId, destinationLocationId, status: 'APPROVED' },
        orderBy: { createdAt: 'desc' },
      });
    },
  };
}