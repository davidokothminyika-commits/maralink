import { Router } from 'express';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { createAuthMiddleware } from '../../middleware/auth';
import type { PrismaClient } from '@prisma/client';

export interface NotificationsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

export function createNotificationsRouter(deps: NotificationsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.get('/notifications', auth, async (req, res, next) => {
    try {
      const items = await deps.prisma.notification.findMany({
        where: { userId: req.auth!.userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      res.json({ data: { notifications: items } });
    } catch (e) {
      next(e);
    }
  });

  router.post('/notifications/:id/read', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Notification not found', 404));
      const n = await deps.prisma.notification.findFirst({
        where: { id, userId: req.auth!.userId },
      });
      if (!n) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Notification not found', 404));
      res.json({ data: { notification: n } });
    } catch (e) {
      next(e);
    }
  });

  return router;
}
