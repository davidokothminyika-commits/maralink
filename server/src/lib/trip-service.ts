/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertCompanyApprovedForWork } from './company-access';

export function createTripService(deps: { prisma: PrismaClient }) {
  return {
    async createTrip(ctx: SessionContext, input: any) {
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({
          where: {
            userId: ctx.userId,
            companyId: input.companyId,
            role: { name: 'OPERATOR_ADMIN' },
            active: true,
          },
        });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      } else if (ctx.role !== 'MARALINK_ADMIN') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      await assertCompanyApprovedForWork(deps.prisma, input.companyId);
      // require approved route
      const route = await deps.prisma.route.findUnique({ where: { id: input.routeId } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.companyId !== input.companyId)
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'APPROVED' && route.status !== 'PUBLISHED') {
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Route must be approved before trips', 422);
      }
      // require approved fare exists
      const fare = await deps.prisma.fare.findFirst({
        where: { routeId: input.routeId, status: 'APPROVED' },
      });
      if (!fare)
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'An approved fare is required before publishing trips',
          422,
        );
      // vehicle ownership
      const vehicle = await deps.prisma.vehicle.findUnique({ where: { id: input.vehicleId } });
      if (!vehicle || vehicle.companyId !== input.companyId)
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Vehicle not found', 404);
      // seat layout ownership and capacity match
      const layout = await deps.prisma.seatLayout.findUnique({ where: { id: input.seatLayoutId } });
      if (!layout || layout.companyId !== input.companyId)
        throw new AppError(ERROR_CODES.NOT_FOUND, 'Seat layout not found', 404);
      if (layout.capacity !== vehicle.capacity) {
        // allow if layout capacity provided; check seats count
      }
      // prevent double-booking vehicle at same departure
      const conflict = await deps.prisma.trip.findFirst({
        where: { vehicleId: input.vehicleId, departureAt: new Date(input.departureAt) },
      });
      if (conflict)
        throw new AppError(ERROR_CODES.CONFLICT, 'Vehicle already booked for that time', 409);

      const trip = await deps.prisma.trip.create({
        data: {
          companyId: input.companyId,
          routeId: input.routeId,
          vehicleId: input.vehicleId,
          seatLayoutId: input.seatLayoutId,
          departureAt: new Date(input.departureAt),
          status: 'DRAFT',
        },
      });

      // create trip stops from route stops
      const routeStops = await deps.prisma.routeStop.findMany({
        where: { routeId: input.routeId },
        orderBy: { sequence: 'asc' },
      });
      for (const rs of routeStops) {
        await deps.prisma.tripStop.create({
          data: { tripId: trip.id, locationId: rs.locationId, sequence: rs.sequence },
        });
      }

      // lock seat layout
      await deps.prisma.seatLayout
        .update({ where: { id: input.seatLayoutId }, data: { locked: true } })
        .catch(() => {});

      return trip;
    },
    async publishTrip(ctx: SessionContext, id: string) {
      const trip = await deps.prisma.trip.findUnique({ where: { id } });
      if (!trip) throw new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404);
      await assertCompanyApprovedForWork(deps.prisma, trip.companyId);
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({
          where: {
            userId: ctx.userId,
            companyId: trip.companyId,
            role: { name: 'OPERATOR_ADMIN' },
            active: true,
          },
        });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      } else if (ctx.role !== 'MARALINK_ADMIN') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      if (trip.status !== 'DRAFT')
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only draft trips can be published', 422);
      return deps.prisma.trip.update({ where: { id }, data: { status: 'PUBLISHED' } });
    },
    async listTrips(ctx: SessionContext, companyId: string) {
      await assertCompanyApprovedForWork(deps.prisma, companyId);
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({
          where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' }, active: true },
        });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      } else if (ctx.role !== 'MARALINK_ADMIN') {
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      const where: any = companyId ? { companyId } : {};
      return deps.prisma.trip.findMany({
        where,
        orderBy: { departureAt: 'desc' },
        include: {
          route: { include: { originLocation: true, destinationLocation: true } },
          vehicle: true,
          seatLayout: true,
          stops: { include: { location: true }, orderBy: { sequence: 'asc' } },
        },
      });
    },
    async getTrip(ctx: SessionContext, id: string) {
      const trip = await deps.prisma.trip.findUnique({
        where: { id },
        include: {
          route: {
            include: {
              originLocation: true,
              destinationLocation: true,
              stops: { include: { location: true }, orderBy: { sequence: 'asc' } },
            },
          },
          vehicle: true,
          seatLayout: true,
          stops: { include: { location: true }, orderBy: { sequence: 'asc' } },
        },
      });
      if (!trip) throw new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404);
      // Company users/staff from unapproved/suspended/rejected companies cannot use trip work endpoints.
      if (ctx.companyId && ctx.companyId === trip.companyId && ctx.role !== 'MARALINK_ADMIN') {
        await assertCompanyApprovedForWork(deps.prisma, trip.companyId);
      }
      // Published trips are viewable by any authenticated user (needed for booking).
      if (trip.status === 'PUBLISHED') return trip;
      // Unpublished trips are only visible to the owning operator admin or Maralink admin.
      if (ctx.role === 'MARALINK_ADMIN') return trip;
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({
          where: {
            userId: ctx.userId,
            companyId: trip.companyId,
            role: { name: 'OPERATOR_ADMIN' },
            active: true,
          },
        });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
        return trip;
      }
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
    },
  };
}
