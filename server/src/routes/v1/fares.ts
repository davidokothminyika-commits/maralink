/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createFareService } from '../../lib/fare-service';
import type { PrismaClient } from '@prisma/client';

export interface FaresRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const decisionSchema = z.object({ reason: z.string().max(1024).optional() }).optional();

export function createFaresRouter(deps: FaresRouterDeps) {
  const router = Router();
  const svc = createFareService({ prisma: deps.prisma });
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.post(
    '/companies/:companyId/fares',
    auth,
    requirePermission('fare:propose'),
    validate({
      body: z.object({
        routeId: z.string().min(1),
        originLocationId: z.string().min(1),
        destinationLocationId: z.string().min(1),
        amount: z.number().positive(),
        currency: z.string().optional(),
        effectiveFrom: z.string().optional(),
        effectiveTo: z.string().optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const body = req.validated.body as any;
        const data = await svc.createFare(req.auth!, companyId, body);
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get(
    '/companies/:companyId/fares',
    auth,
    requirePermission('fare:propose'),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const data = await svc.listFares(req.auth!, companyId);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  // Admin: list all fares across companies (review queue)
  router.get('/fares', auth, requirePermission('fare:approve'), async (req, res, next) => {
    try {
      const data = await svc.listAllFares(req.auth!);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.get('/fares/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404));
      const data = await svc.getFare(req.auth!, id);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/fares/:id/submit',
    auth,
    requirePermission('fare:propose'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404));
        const data = await svc.submitFare(req.auth!, id);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/fares/:id/review',
    auth,
    requirePermission('fare:approve'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404));
        const body = (req.validated?.body ?? req.body ?? {}) as { reason?: string }; const data = await svc.reviewFare(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/fares/:id/approve',
    auth,
    requirePermission('fare:approve'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404));
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const data = await svc.approveFare(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/fares/:id/reject',
    auth,
    requirePermission('fare:approve'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Fare not found', 404));
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const data = await svc.rejectFare(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
