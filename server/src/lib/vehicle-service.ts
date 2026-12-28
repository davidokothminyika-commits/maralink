/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

export function createVehicleService(deps: { prisma: PrismaClient }) {
  async function assertApprovedCompany(ctx: SessionContext, companyId: string) {
    const company = await deps.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
    if (ctx.role === 'OPERATOR_ADMIN') {
      const owns = await deps.prisma.staffAssignment.findFirst({
        where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' }, active: true },
      });
      if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    }
    if (company.status !== 'APPROVED') {
      throw new AppError(ERROR_CODES.INVALID_STATE, 'Company must be approved first', 422);
    }
    return company;
  }

  return {
    async createVehicle(ctx: SessionContext, companyId: string, input: any) {
      await assertApprovedCompany(ctx, companyId);
      return deps.prisma.vehicle.create({
        data: { companyId, registrationNumber: input.registrationNumber, capacity: input.capacity, make: input.make, model: input.model, year: input.year },
      });
    },
    async listVehicles(ctx: SessionContext, companyId: string) {
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' } } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      return deps.prisma.vehicle.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' } });
    },
    async createSeatLayout(ctx: SessionContext, companyId: string, input: any) {
      await assertApprovedCompany(ctx, companyId);
      const seats = (input.layout as any)?.seats;
      if (Array.isArray(seats) && seats.length !== input.capacity) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Capacity must match seat count', 400);
      }
      return deps.prisma.seatLayout.create({
        data: { companyId, vehicleId: input.vehicleId, name: input.name, capacity: input.capacity, layout: input.layout as any, version: 1 },
      });
    },
    async listSeatLayouts(ctx: SessionContext, companyId: string) {
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' } } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      return deps.prisma.seatLayout.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' } });
    },
  };
}