import { Router } from 'express';
import { createAuthMiddleware } from '../../middleware/auth';
import type { PrismaClient } from '@prisma/client';

export interface AdminPaymentsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

export function createAdminPaymentsRouter(deps: AdminPaymentsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.get('/payments/reconciliation', auth, async (_req, res) => {
    const payments = await deps.prisma.payment.findMany({
      where: { OR: [{ latePayment: true }, { reconciliationRequired: true }] },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { booking: { select: { reference: true, userId: true } } },
    });
    res.json({ data: { payments } });
  });

  return router;
}
