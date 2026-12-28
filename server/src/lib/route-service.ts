/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';

export function createRouteService(deps: { prisma: PrismaClient }) {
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
    async createRoute(ctx: SessionContext, companyId: string, input: any) {
      await assertOwner(ctx, companyId);
      if (input.originLocationId === input.destinationLocationId) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Origin and destination must differ', 400);
      }
      return deps.prisma.route.create({
        data: { companyId, originLocationId: input.originLocationId, destinationLocationId: input.destinationLocationId, name: input.name, segmentSalesEnabled: input.segmentSalesEnabled ?? false, status: 'DRAFT' },
      });
    },
    async addStop(ctx: SessionContext, routeId: string, input: any) {
      const route = await deps.prisma.route.findUnique({ where: { id: routeId } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertOwner(ctx, route.companyId);
      if (route.status !== 'DRAFT' && route.status !== 'SUBMITTED') {
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Stops can only be edited while draft/submitted', 422);
      }
      // validate sequence uniqueness handled by DB
      return deps.prisma.routeStop.create({
        data: { routeId, locationId: input.locationId, sequence: input.sequence, stopType: input.stopType ?? 'INTERMEDIATE' },
      });
    },
    async listStops(ctx: SessionContext, routeId: string) {
      const route = await deps.prisma.route.findUnique({ where: { id: routeId } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId: route.companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      return deps.prisma.routeStop.findMany({ where: { routeId }, orderBy: { sequence: 'asc' }, include: { location: true } });
    },
    async submitRoute(ctx: SessionContext, routeId: string) {
      const route = await deps.prisma.route.findUnique({ where: { id: routeId }, include: { stops: true } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertOwner(ctx, route.companyId);
      if (route.status !== 'DRAFT') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only draft routes can be submitted', 422);
      if (route.stops.length < 2) throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Route needs at least origin and destination stops', 400);
      return deps.prisma.route.update({ where: { id: routeId }, data: { status: 'SUBMITTED' } });
    },
    async listRoutes(ctx: SessionContext, companyId?: string) {
      if (companyId && ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      const where: any = companyId ? { companyId } : {};
      return deps.prisma.route.findMany({ where, orderBy: { createdAt: 'desc' }, include: { originLocation: true, destinationLocation: true, stops: { include: { location: true }, orderBy: { sequence: 'asc' } } } });
    },
    async getRoute(ctx: SessionContext, id: string) {
      const route = await deps.prisma.route.findUnique({ where: { id }, include: { originLocation: true, destinationLocation: true, stops: { include: { location: true }, orderBy: { sequence: 'asc' } } } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (ctx.role === 'OPERATOR_ADMIN') {
        const owns = await deps.prisma.staffAssignment.findFirst({ where: { userId: ctx.userId, companyId: route.companyId, role: { name: 'OPERATOR_ADMIN' }, active: true } });
        if (!owns) throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      }
      return route;
    },
    async reviewRoute(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'SUBMITTED') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only submitted routes can be reviewed', 422);
      return deps.prisma.route.update({ where: { id }, data: { status: 'UNDER_REVIEW' } });
    },
    async approveRoute(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'UNDER_REVIEW') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only routes under review can be approved', 422);
      return deps.prisma.route.update({ where: { id }, data: { status: 'APPROVED' } });
    },
    async rejectRoute(ctx: SessionContext, id: string) {
      if (ctx.role !== 'MARALINK_ADMIN') throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'UNDER_REVIEW') throw new AppError(ERROR_CODES.INVALID_STATE, 'Only routes under review can be rejected', 422);
      return deps.prisma.route.update({ where: { id }, data: { status: 'REJECTED' } });
    },
    async publishRoute(ctx: SessionContext, id: string) {
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertOwner(ctx, route.companyId);
      if (route.status !== 'APPROVED') throw new AppError(ERROR_CODES.INVALID_STATE, 'Route must be approved before publishing', 422);
      return deps.prisma.route.update({ where: { id }, data: { status: 'PUBLISHED' } });
    },
  };
}