/* eslint-disable @typescript-eslint/no-explicit-any */
import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import type { SessionContext } from './auth.service';
import { assertNotSelfOrCompanyStaff } from './separation-of-duties';

export function createRouteService(deps: { prisma: PrismaClient }) {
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

  async function assertCanReadCompany(ctx: SessionContext, companyId: string) {
    if (ctx.role === 'ADMINISTRATOR') return;
    if (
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
      if (company.status !== 'APPROVED') {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          'Company must be approved before performing this action',
          403,
        );
      }
      return;
    }
    throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
  }

  return {
    async createRoute(ctx: SessionContext, companyId: string, input: any) {
      await assertOperatorOwner(ctx, companyId);
      if (input.originLocationId === input.destinationLocationId) {
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Origin and destination must differ', 400);
      }
      return deps.prisma.route.create({
        data: {
          companyId,
          originLocationId: input.originLocationId,
          destinationLocationId: input.destinationLocationId,
          name: input.name,
          segmentSalesEnabled: input.segmentSalesEnabled ?? false,
          status: 'DRAFT',
          createdByUserId: ctx.userId,
        },
      });
    },
    async addStop(ctx: SessionContext, routeId: string, input: any) {
      const route = await deps.prisma.route.findUnique({ where: { id: routeId } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertOperatorOwner(ctx, route.companyId);
      if (route.status !== 'DRAFT' && route.status !== 'SUBMITTED') {
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Stops can only be edited while draft/submitted',
          422,
        );
      }
      return deps.prisma.routeStop.create({
        data: {
          routeId,
          locationId: input.locationId,
          sequence: input.sequence,
          stopType: input.stopType ?? 'INTERMEDIATE',
        },
      });
    },
    async listStops(ctx: SessionContext, routeId: string) {
      const route = await deps.prisma.route.findUnique({ where: { id: routeId } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertCanReadCompany(ctx, route.companyId);
      return deps.prisma.routeStop.findMany({
        where: { routeId },
        orderBy: { sequence: 'asc' },
        include: { location: true },
      });
    },
    async submitRoute(ctx: SessionContext, routeId: string) {
      const route = await deps.prisma.route.findUnique({
        where: { id: routeId },
        include: { stops: true },
      });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertOperatorOwner(ctx, route.companyId);
      if (route.status !== 'DRAFT')
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only draft routes can be submitted', 422);
      if (route.stops.length < 2)
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          'Route needs at least origin and destination stops',
          400,
        );
      return deps.prisma.route.update({
        where: { id: routeId },
        data: { status: 'SUBMITTED', submittedByUserId: ctx.userId, submittedAt: new Date() },
      });
    },
    async listRoutes(ctx: SessionContext, companyId?: string) {
      if (companyId) await assertCanReadCompany(ctx, companyId);
      const where: any = companyId ? { companyId } : {};
      return deps.prisma.route.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        include: {
          originLocation: true,
          destinationLocation: true,
          company: true,
          stops: { include: { location: true }, orderBy: { sequence: 'asc' } },
        },
      });
    },
    async getRoute(ctx: SessionContext, id: string) {
      const route = await deps.prisma.route.findUnique({
        where: { id },
        include: {
          originLocation: true,
          destinationLocation: true,
          stops: { include: { location: true }, orderBy: { sequence: 'asc' } },
        },
      });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertCanReadCompany(ctx, route.companyId);
      return route;
    },
    async reviewRoute(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'SUBMITTED')
        throw new AppError(ERROR_CODES.INVALID_STATE, 'Only submitted routes can be reviewed', 422);
      const guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: route.companyId,
        createdByUserId: route.createdByUserId,
        submittedByUserId: route.submittedByUserId,
        actionLabel: 'review',
        reason,
      });
      const updated = await deps.prisma.route.update({
        where: { id },
        data: { status: 'UNDER_REVIEW', reviewedByUserId: ctx.userId, reviewedAt: new Date() },
      });
      await deps.prisma.auditLog.create({
        data: {
          actorUserId: ctx.userId,
          actorRole: ctx.role,
          action: 'route_review_start',
          category: 'route',
          resourceType: 'Route',
          resourceId: id,
          companyId: route.companyId,
          summary: `Started review of route ${id}${guard.selfApproval ? ' (self-approval; reason recorded)' : ''}`,
        },
      });
      return updated;
    },
    async approveRoute(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'UNDER_REVIEW')
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only routes under review can be approved',
          422,
        );
      const guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: route.companyId,
        createdByUserId: route.createdByUserId,
        submittedByUserId: route.submittedByUserId,
        actionLabel: 'approve',
        reason,
      });
      const updated = await deps.prisma.route.update({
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
          action: 'route_approve',
          category: 'route',
          resourceType: 'Route',
          resourceId: id,
          companyId: route.companyId,
          summary: `Approved route ${id}${guard.selfApproval ? ' (self-approval; reason recorded)' : ''}`,
        },
      });
      return updated;
    },
    async rejectRoute(ctx: SessionContext, id: string, reason?: string) {
      if (ctx.role !== 'OPERATIONS' && ctx.role !== 'ADMINISTRATOR')
        throw new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403);
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      if (route.status !== 'UNDER_REVIEW')
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Only routes under review can be rejected',
          422,
        );
      const _guard = await assertNotSelfOrCompanyStaff(deps.prisma, ctx, {
        companyId: route.companyId,
        createdByUserId: route.createdByUserId,
        submittedByUserId: route.submittedByUserId,
        actionLabel: 'reject',
        reason,
      });
      const updated = await deps.prisma.route.update({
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
          action: 'route_reject',
          category: 'route',
          resourceType: 'Route',
          resourceId: id,
          companyId: route.companyId,
          summary: `Rejected route ${id}`,
        },
      });
      return updated;
    },
    async publishRoute(ctx: SessionContext, id: string) {
      const route = await deps.prisma.route.findUnique({ where: { id } });
      if (!route) throw new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404);
      await assertOperatorOwner(ctx, route.companyId);
      if (route.status !== 'APPROVED')
        throw new AppError(
          ERROR_CODES.INVALID_STATE,
          'Route must be approved before publishing',
          422,
        );
      return deps.prisma.route.update({ where: { id }, data: { status: 'PUBLISHED' } });
    },
  };
}


