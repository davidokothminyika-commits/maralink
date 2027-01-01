/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission, requireAnyPermission } from '../../middleware/authorization';
import { validate } from '../../middleware/validate';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { assertCompanyApprovedForWork } from '../../lib/company-access';
import { lookupPhone } from '../../lib/user.service';

export interface StaffAssignmentsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

async function assertMaralinkCompany(prisma: PrismaClient, companyId: string) {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { isMaralink: true },
  });
  if (!company || !company.isMaralink) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
  }
}

export function createStaffAssignmentsRouter(deps: StaffAssignmentsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  // List staff assignments for a company (operator admin or maralink admin view)
  router.get('/companies/:companyId/staff-assignments', auth, async (req, res, next) => {
    try {
      const companyId = String(req.params.companyId);
      if (req.auth!.role === 'OPERATIONS' && req.auth!.companyId !== companyId) {
        return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
      }
      if (req.auth!.role !== 'OPERATIONS' && req.auth!.role !== 'ADMINISTRATOR') {
        return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
      }
      await assertMaralinkCompany(deps.prisma, companyId);
      await assertCompanyApprovedForWork(deps.prisma, companyId);
      const assignments = await deps.prisma.staffAssignment.findMany({
        where: { companyId },
        include: {
          user: { select: { id: true, phone: true, email: true, status: true } },
          role: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ data: { assignments } });
    } catch (e) {
      next(e);
    }
  });

  // Create/add staff assignment
  router.post(
    '/companies/:companyId/staff-assignments',
    auth,
    requirePermission('staff:write'),
    validate({
      body: z.object({
        phone: z.string().min(1),
        role: z.enum(['BOARDING', 'BOARDING', 'OPERATIONS']),
      }),
    }),
    async (req, res, next) => {
      try {
        const companyId = String(req.params.companyId);
        if (req.auth!.role === 'OPERATIONS' && req.auth!.companyId !== companyId) {
          return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
        }
        await assertMaralinkCompany(deps.prisma, companyId);
        await assertCompanyApprovedForWork(deps.prisma, companyId);
        const body = req.validated.body as { phone: string; role: string };
        const { usable, normalized } = lookupPhone(body.phone);
        if (!usable || !normalized) {
          return next(
            new AppError(ERROR_CODES.VALIDATION_ERROR, 'Enter a valid Kenyan phone number', 400),
          );
        }
        const user = await deps.prisma.user.findUnique({ where: { phone: normalized } });
        if (!user)
          return next(
            new AppError(
              ERROR_CODES.NOT_FOUND,
              'User not found. The staff member must have an account first.',
              404,
            ),
          );
        // Separation of duties: a platform admin account cannot also be operator staff.
        const adminAssignment = await deps.prisma.staffAssignment.findFirst({
          where: { userId: user.id, active: true, role: { name: 'ADMINISTRATOR' } },
          select: { id: true },
        });
        if (adminAssignment) {
          return next(
            new AppError(
              ERROR_CODES.FORBIDDEN,
              'A platform admin account cannot also be operator staff',
              403,
            ),
          );
        }
        const role = await deps.prisma.role.findUnique({ where: { name: body.role } });
        if (!role) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Role not found', 404));
        const assignment = await deps.prisma.staffAssignment.create({
          data: { userId: user.id, companyId, roleId: role.id, active: true },
          include: {
            user: { select: { id: true, phone: true, email: true, status: true } },
            role: true,
          },
        });
        res.status(201).json({ data: { assignment } });
      } catch (e: any) {
        if (e?.code === 'P2002')
          return next(new AppError(ERROR_CODES.CONFLICT, 'Staff assignment already exists', 409));
        next(e);
      }
    },
  );

  // Disable staff assignment
  router.patch(
    '/companies/:companyId/staff-assignments/:assignmentId',
    auth,
    requirePermission('staff:write'),
    validate({ body: z.object({ active: z.boolean() }) }),
    async (req, res, next) => {
      try {
        const companyId = String(req.params.companyId);
        const assignmentId = String(req.params.assignmentId);
        if (req.auth!.role === 'OPERATIONS' && req.auth!.companyId !== companyId) {
          return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
        }
        await assertMaralinkCompany(deps.prisma, companyId);
        await assertCompanyApprovedForWork(deps.prisma, companyId);
        const existing = await deps.prisma.staffAssignment.findUnique({
          where: { id: assignmentId },
          include: { role: { select: { name: true } } },
        });
        if (!existing || existing.companyId !== companyId)
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Assignment not found', 404));
        const body = req.validated.body as { active: boolean };

        if (body.active === false && existing.role.name === 'ADMINISTRATOR') {
          const target = await deps.prisma.user.findUnique({
            where: { id: existing.userId },
            select: {
              status: true,
              totpEnabled: true,
              staffAssignments: {
                where: { active: true, role: { name: 'ADMINISTRATOR' } },
                select: { id: true },
              },
            },
          });
          const isActiveAdminWithTotp =
            !!target &&
            target.status === 'ACTIVE' &&
            target.totpEnabled &&
            target.staffAssignments.length > 0;
          if (isActiveAdminWithTotp) {
            const otherActiveAdminsWithTotp = await deps.prisma.user.count({
              where: {
                id: { not: existing.userId },
                status: 'ACTIVE',
                totpEnabled: true,
                staffAssignments: { some: { active: true, role: { name: 'ADMINISTRATOR' } } },
              },
            });
            if (otherActiveAdminsWithTotp === 0) {
              return next(
                new AppError(
                  ERROR_CODES.CONFLICT,
                  'Cannot disable the last active Administrator with TOTP enabled',
                  409,
                ),
              );
            }
          }
        }

        const assignment = await deps.prisma.staffAssignment.update({
          where: { id: assignmentId },
          data: { active: body.active },
        });
        res.json({ data: { assignment } });
      } catch (e) {
        next(e);
      }
    },
  );

  // Trip assignments (Operations)
  router.get('/trips/:tripId/assignments', auth, requireAnyPermission('trip:assign','trip:read','staff:read'), async (req, res, next) => {
    try {
      const tripId = String(req.params.tripId);
      const trip = await deps.prisma.trip.findUnique({ where: { id: tripId } });
      if (!trip) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404));
      if (req.auth!.role === 'OPERATIONS' && req.auth!.companyId !== trip.companyId) {
        return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
      }
      await assertCompanyApprovedForWork(deps.prisma, trip.companyId);
      const assignments = await (deps.prisma as any).tripAssignment.findMany({
        where: { tripId },
        include: { user: { select: { id: true, phone: true, email: true } } },
        orderBy: { createdAt: 'desc' },
      });
      res.json({ data: { assignments } });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/trips/:tripId/assignments',
    auth,
    requirePermission('trip:assign'),
    validate({ body: z.object({ userId: z.string().min(1), role: z.enum(['BOARDING']) }) }),
    async (req, res, next) => {
      try {
        const tripId = String(req.params.tripId);
        const trip = await deps.prisma.trip.findUnique({ where: { id: tripId } });
        if (!trip) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404));
        if (req.auth!.role === 'OPERATIONS' && req.auth!.companyId !== trip.companyId)
          return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
        await assertCompanyApprovedForWork(deps.prisma, trip.companyId);
        const body = req.validated.body as { userId: string; role: string };
        const staff = await deps.prisma.staffAssignment.findFirst({
          where: { userId: body.userId, companyId: trip.companyId, active: true },
        });
        if (!staff)
          return next(
            new AppError(
              ERROR_CODES.VALIDATION_ERROR,
              'User is not an active staff member for this company',
              400,
            ),
          );
        const assignment = await (deps.prisma as any).tripAssignment.create({
          data: {
            companyId: trip.companyId,
            tripId,
            userId: body.userId,
            role: body.role,
            active: true,
            assignedByUserId: req.auth!.userId,
          },
          include: { user: { select: { id: true, phone: true, email: true } } },
        });
        res.status(201).json({ data: { assignment } });
      } catch (e: any) {
        if (e?.code === 'P2002')
          return next(new AppError(ERROR_CODES.CONFLICT, 'Trip assignment already exists', 409));
        next(e);
      }
    },
  );

  router.patch(
    '/trips/:tripId/assignments/:assignmentId',
    auth,
    requirePermission('trip:assign'),
    validate({ body: z.object({ active: z.boolean() }) }),
    async (req, res, next) => {
      try {
        const tripId = String(req.params.tripId);
        const assignmentId = String(req.params.assignmentId);
        const trip = await deps.prisma.trip.findUnique({ where: { id: tripId } });
        if (!trip) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404));
        if (req.auth!.role === 'OPERATIONS' && req.auth!.companyId !== trip.companyId)
          return next(new AppError(ERROR_CODES.FORBIDDEN, 'Forbidden', 403));
        await assertCompanyApprovedForWork(deps.prisma, trip.companyId);
        const existing = await (deps.prisma as any).tripAssignment.findUnique({
          where: { id: assignmentId },
        });
        if (!existing || existing.tripId !== tripId)
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'Assignment not found', 404));
        const body = req.validated.body as { active: boolean };
        const assignment = await (deps.prisma as any).tripAssignment.update({
          where: { id: assignmentId },
          data: { active: body.active, disabledAt: body.active ? null : new Date() },
        });
        res.json({ data: { assignment } });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}


