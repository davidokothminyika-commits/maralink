/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

export function createLocationService(deps: { prisma: PrismaClient }) {
  return {
    async list(ctx: SessionContext, status?: string) {
      const where: any = {};
      if (status) where.status = status;
      // Operators see approved locations; admins see all.
      if (ctx.role === 'OPERATOR_ADMIN') {
        where.status = 'APPROVED';
      }
      return deps.prisma.location.findMany({ where, orderBy: { name: 'asc' } });
    },
    async get(ctx: SessionContext, id: string) {
      const loc = await deps.prisma.location.findUnique({ where: { id } });
      if (!loc) throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      if (ctx.role === 'OPERATOR_ADMIN' && loc.status !== 'APPROVED') {
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      }
      return loc;
    },
    async requestNew(ctx: SessionContext, companyId: string, input: { name: string; region?: string }) {
      if (ctx.role !== 'OPERATOR_ADMIN' && ctx.role !== 'MARALINK_ADMIN') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      return deps.prisma.location.create({
        data: {
          name: input.name,
          region: input.region,
          status: 'PENDING',
          requestedByCompanyId: companyId,
        },
      });
    },
    async approve(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const loc = await deps.prisma.location.findUnique({ where: { id } });
      if (!loc) throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      if (loc.status !== 'PENDING') {
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only pending locations can be approved', 422);
      }
      return deps.prisma.location.update({
        where: { id },
        data: { status: 'APPROVED', approvedBy: ctx.userId, approvedAt: new Date() },
      });
    },
    async reject(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const loc = await deps.prisma.location.findUnique({ where: { id } });
      if (!loc) throw new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404);
      if (loc.status !== 'PENDING') {
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only pending locations can be rejected', 422);
      }
      return deps.prisma.location.update({ where: { id }, data: { status: 'REJECTED' } });
    },
    async create(ctx: SessionContext, input: { name: string; code?: string; region?: string; latitude?: number; longitude?: number }) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      return deps.prisma.location.create({
        data: { ...input, status: 'APPROVED', approvedBy: ctx.userId, approvedAt: new Date() },
      });
    },
  };
}
