import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createAuditService } from '../../lib/audit-service';
import type { PrismaClient } from '@prisma/client';

/**
 * Administrative user management routes.
 *
 * These endpoints allow authorized Maralink administrators to manage user accounts.
 * All actions are audited.
 *
 * Endpoints:
 * - GET    /admin/users              List users (admin only)
 * - GET    /admin/users/:id          Get a user by ID (admin only)
 * - PATCH  /admin/users/:id          Update a user (admin only)
 * - POST   /admin/users/:id/suspend  Suspend a user (admin only)
 * - POST   /admin/users/:id/activate Activate a suspended user (admin only)
 */

export interface AdminUsersRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const updateUserSchema = z.object({
  displayName: z.string().max(256).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']).optional(),
});

export function createAdminUsersRouter(deps: AdminUsersRouterDeps): Router {
  const router = Router();
  const authMiddleware = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });
  const auditService = createAuditService(deps.prisma);

  // All routes require ADMINISTRATOR permission
  const adminOnly = requirePermission('system:write');

  async function assertNotLastActiveAdministratorWithTotp(userId: string) {
    const target = await deps.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        status: true,
        totpEnabled: true,
        staffAssignments: {
          where: { active: true, role: { name: 'ADMINISTRATOR' } },
          select: { id: true },
        },
      },
    });
    if (!target) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404);
    }
    const isActiveAdminWithTotp =
      target.status === 'ACTIVE' && target.totpEnabled && target.staffAssignments.length > 0;
    if (!isActiveAdminWithTotp) return;

    const otherActiveAdminsWithTotp = await deps.prisma.user.count({
      where: {
        id: { not: userId },
        status: 'ACTIVE',
        totpEnabled: true,
        staffAssignments: { some: { active: true, role: { name: 'ADMINISTRATOR' } } },
      },
    });
    if (otherActiveAdminsWithTotp === 0) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'Cannot suspend the last active Administrator with TOTP enabled',
        409,
      );
    }
  }

  /**
   * List users.
   */
  router.get('/users', authMiddleware, adminOnly, async (req, res, next) => {
    try {
      const users = await deps.prisma.user.findMany({
        select: {
          id: true,
          phone: true,
          email: true,
          status: true,
          displayName: true,
          createdAt: true,
          lastSignedInAt: true,
          staffAssignments: {
            include: {
              role: true,
              company: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });

      // Transform to remove sensitive data and add role/company info
      const transformed = users.map((user) => ({
        id: user.id,
        phone: user.phone,
        email: user.email,
        status: user.status,
        displayName: user.displayName,
        createdAt: user.createdAt,
        lastSignedInAt: user.lastSignedInAt,
        roles: user.staffAssignments
          .filter((sa) => sa.active)
          .map((sa) => ({
            role: sa.role.name,
            companyId: sa.companyId,
            companyName: sa.company?.name,
          })),
      }));

      await auditService.record({
        action: 'user_list',
        category: 'admin',
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        summary: `Listed all users`,
      });

      return res.json({ data: transformed });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Get a user by ID.
   */
  router.get('/users/:id', authMiddleware, adminOnly, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }

      const user = await deps.prisma.user.findUnique({
        where: { id },
        include: {
          otpVerifications: {
            orderBy: { issuedAt: 'desc' },
            take: 1,
          },
          sessions: {
            where: { revoked: false },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          staffAssignments: {
            include: {
              role: true,
              company: true,
            },
          },
        },
      });

      if (!user) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }

      await auditService.record({
        action: 'user_view',
        category: 'admin',
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        resourceType: 'User',
        resourceId: id,
        summary: `Viewed user ${id}`,
      });

      return res.json({
        data: {
          id: user.id,
          phone: user.phone,
          email: user.email,
          status: user.status,
          displayName: user.displayName,
          createdAt: user.createdAt,
          lastSignedInAt: user.lastSignedInAt,
          hasPendingOtp: user.otpVerifications.some((ov) => !ov.used && ov.expiresAt > new Date()),
          hasActiveSession: user.sessions.length > 0,
          roles: user.staffAssignments
            .filter((sa) => sa.active)
            .map((sa) => ({
              role: sa.role.name,
              companyId: sa.companyId,
              companyName: sa.company?.name,
            })),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Update a user.
   */
  router.patch(
    '/users/:id',
    authMiddleware,
    adminOnly,
    validate({ body: updateUserSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
        }

        const body = req.validated.body as z.infer<typeof updateUserSchema>;

        // Cannot update own account via admin endpoint (use profile endpoint instead)
        if (id === req.auth!.userId) {
          return next(
            new AppError(
              ERROR_CODES.FORBIDDEN,
              'Use the profile endpoint to update your own account',
              403,
            ),
          );
        }

        const user = await deps.prisma.user.findUnique({ where: { id } });
        if (!user) {
          return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
        }

        const updateData: Record<string, unknown> = {};
        if (body.displayName !== undefined) {
          updateData.displayName = body.displayName;
        }
        if (body.status !== undefined) {
          updateData.status = body.status;
        }

        if (body.status === 'SUSPENDED' || body.status === 'DEACTIVATED') {
          await assertNotLastActiveAdministratorWithTotp(id);
        }

        const updated = await deps.prisma.user.update({
          where: { id },
          data: updateData,
          select: {
            id: true,
            phone: true,
            email: true,
            status: true,
            displayName: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        await auditService.record({
          action: 'user_update',
          category: 'admin',
          actorUserId: req.auth!.userId,
          actorRole: req.auth!.role,
          resourceType: 'User',
          resourceId: id,
          summary: `Updated user ${id}: ${Object.keys(updateData).join(', ')}`,
        });

        return res.json({ data: updated });
      } catch (error) {
        next(error);
      }
    },
  );

  /**
   * Suspend a user.
   */
  router.post('/users/:id/suspend', authMiddleware, adminOnly, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }

      if (id === req.auth!.userId) {
        return next(
          new AppError(
            ERROR_CODES.FORBIDDEN,
            'Cannot suspend your own account via admin endpoint',
            403,
          ),
        );
      }

      const user = await deps.prisma.user.findUnique({ where: { id } });
      if (!user) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }

      if (user.status === 'SUSPENDED') {
        return next(new AppError(ERROR_CODES.CONFLICT, 'User is already suspended', 409));
      }

      await assertNotLastActiveAdministratorWithTotp(id);

      const updated = await deps.prisma.user.update({
        where: { id },
        data: { status: 'SUSPENDED' },
        select: {
          id: true,
          status: true,
          updatedAt: true,
        },
      });

      // Revoke all sessions and refresh tokens for the suspended user
      await deps.prisma.session.updateMany({
        where: { userId: id },
        data: { revoked: true },
      });
      await deps.prisma.refreshToken.updateMany({
        where: { userId: id },
        data: { revoked: true },
      });

      await auditService.record({
        action: 'user_suspend',
        category: 'admin',
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        resourceType: 'User',
        resourceId: id,
        summary: `Suspended user ${id}`,
      });

      return res.json({ data: updated });
    } catch (error) {
      next(error);
    }
  });

  /**
   * Activate a suspended user.
   */
  router.post('/users/:id/activate', authMiddleware, adminOnly, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }

      const user = await deps.prisma.user.findUnique({ where: { id } });
      if (!user) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }

      if (user.status !== 'SUSPENDED') {
        return next(new AppError(ERROR_CODES.CONFLICT, 'User is not suspended', 409));
      }

      const updated = await deps.prisma.user.update({
        where: { id },
        data: { status: 'ACTIVE' },
        select: {
          id: true,
          status: true,
          updatedAt: true,
        },
      });

      await auditService.record({
        action: 'user_activate',
        category: 'admin',
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        resourceType: 'User',
        resourceId: id,
        summary: `Activated user ${id}`,
      });

      return res.json({ data: updated });
    } catch (error) {
      next(error);
    }
  });

  // Promote an existing user to Maralink admin (admin only, audited).
  router.post('/users/:id/make-admin', authMiddleware, adminOnly, async (req, res, next) => {
    try {
      const id = req.params.id;
      const user = await deps.prisma.user.findUnique({ where: { id } });
      if (!user) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'User not found', 404));
      }
      // Separation of duties: a platform admin account cannot also be operator staff.
      const operatorStaff = await deps.prisma.staffAssignment.findFirst({
        where: { userId: user.id, active: true, role: { name: { not: 'ADMINISTRATOR' } } },
        select: { id: true, role: { select: { name: true } }, companyId: true },
      });
      if (operatorStaff) {
        return next(
          new AppError(
            ERROR_CODES.FORBIDDEN,
            'A platform admin account cannot also be operator staff',
            403,
          ),
        );
      }
      let company = await deps.prisma.company.findFirst({ where: { isMaralink: true } });
      if (!company) {
        company = await deps.prisma.company.create({
          data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
        });
      }
      const role = await deps.prisma.role.findUniqueOrThrow({ where: { name: 'ADMINISTRATOR' } });
      let assignment = await deps.prisma.staffAssignment.findFirst({
        where: { userId: user.id, roleId: role.id },
      });
      if (!assignment) {
        assignment = await deps.prisma.staffAssignment.create({
          data: { userId: user.id, companyId: company.id, roleId: role.id, active: true },
        });
      } else {
        await deps.prisma.staffAssignment.update({
          where: { id: assignment.id },
          data: { active: true },
        });
      }
      await auditService.record({
        action: 'admin_created',
        category: 'admin',
        actorUserId: req.auth!.userId,
        actorRole: req.auth!.role,
        resourceType: 'User',
        resourceId: user.id,
        companyId: company.id,
        summary: 'Promoted user ' + id + ' to ADMINISTRATOR',
      });
      return res.json({ data: { userId: user.id, role: 'ADMINISTRATOR' } });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

