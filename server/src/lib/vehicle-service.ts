/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertCompanyApprovedForWork } from './company-access';

export function createVehicleService(deps: { prisma: PrismaClient }) {
  async function assertApprovedCompany(ctx: SessionContext, companyId: string) {
    const company = await deps.prisma.company.findUnique({ where: { id: companyId } });
    if (!company) throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
    if (
      ctx.role === 'OPERATOR_ADMIN' ||
      ctx.role === 'OPERATOR_STAFF' ||
      ctx.role === 'BOARDING_STAFF'
    ) {
      const owns = await deps.prisma.staffAssignment.findFirst({
        where: { userId: ctx.userId, companyId, active: true },
      });
      if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    }
    await assertCompanyApprovedForWork(deps.prisma, companyId);
    return company;
  }

  return {
    async createVehicle(ctx: SessionContext, companyId: string, input: any) {
      await assertApprovedCompany(ctx, companyId);
      return deps.prisma.vehicle.create({
        data: {
          companyId,
          registrationNumber: input.registrationNumber,
          capacity: input.capacity,
          make: input.make,
          model: input.model,
          year: input.year,
        },
      });
    },
    async listVehicles(ctx: SessionContext, companyId: string) {
      await assertApprovedCompany(ctx, companyId);
      return deps.prisma.vehicle.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' } });
    },
    async createSeatLayout(ctx: SessionContext, companyId: string, input: any) {
      await assertApprovedCompany(ctx, companyId);
      const seats = (input.layout as any)?.seats;
      if (Array.isArray(seats)) {
        const passengerSeats = seats.filter((s: any) => s?.kind !== 'DRIVER' && s?.kind !== 'CREW');
        if (passengerSeats.length !== input.capacity) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            'Capacity must match bookable passenger seat count',
            400,
          );
        }
      }
      const cfg = (input.layout as any)?.config;
      if (cfg && typeof cfg === 'object') {
        const left = Number(cfg.leftCount);
        const right = Number(cfg.rightCount);
        const rows = Number(cfg.rowCount);
        const back = Number(cfg.backRowCount);
        if (!Number.isFinite(left) || left < 1 || !Number.isFinite(right) || right < 1) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            'Seats per side must be at least 1',
            400,
          );
        }
        const perRow = left + right;
        if (back !== 0 && (back < perRow || back > perRow + 2)) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            `Back row must be ${perRow}, ${perRow + 1}, or ${perRow + 2} seats`,
            400,
          );
        }
        const passengerCount = input.capacity; // bookable passenger seats
        if (passengerCount < back) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            'Total seats must be at least the back row count',
            400,
          );
        }
        const remaining = passengerCount - back;
        if (remaining % perRow !== 0) {
          const k = Math.floor(remaining / perRow);
          const lower = back + k * perRow;
          const upper = back + (k + 1) * perRow;
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            `Total does not divide into full rows. Try ${lower} or ${upper} total seats.`,
            400,
          );
        }
        if (rows !== remaining / perRow) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            'Row count does not match the inputs',
            400,
          );
        }
      }
      const existing = await deps.prisma.seatLayout.findMany({
        where: { companyId },
        select: { version: true },
      });
      const nextVersion = existing.reduce((max, l) => Math.max(max, l.version), 0) + 1;
      return deps.prisma.seatLayout.create({
        data: {
          companyId,
          vehicleId: input.vehicleId,
          name: input.name,
          capacity: input.capacity,
          layout: input.layout as any,
          version: nextVersion,
        },
      });
    },
    async listSeatLayouts(ctx: SessionContext, companyId: string) {
      await assertApprovedCompany(ctx, companyId);
      return deps.prisma.seatLayout.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
      });
    },
  };
}
