/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createRouteService } from '../../lib/route-service';
import type { PrismaClient } from '@prisma/client';

export interface RoutesRoutesRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const decisionSchema = z.object({ reason: z.string().max(1024).optional() }).optional();

export function createRoutesRoutesRouter(deps: RoutesRoutesRouterDeps) {
  const router = Router();
  const svc = createRouteService({ prisma: deps.prisma });
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.post(
    '/companies/:companyId/routes',
    auth,
    requirePermission('route:propose'),
    validate({
      body: z.object({
        originLocationId: z.string().min(1),
        destinationLocationId: z.string().min(1),
        name: z.string().optional(),
        segmentSalesEnabled: z.boolean().optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const body = req.validated.body as any;
        const data = await svc.createRoute(req.auth!, companyId, body);
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get(
    '/companies/:companyId/routes',
    auth,
    requirePermission('route:propose'),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const data = await svc.listRoutes(req.auth!, companyId);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get('/routes/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
      const data = await svc.getRoute(req.auth!, id);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/routes/:id/stops',
    auth,
    requirePermission('route:propose'),
    validate({
      body: z.object({
        locationId: z.string().min(1),
        sequence: z.number().int().positive(),
        stopType: z.enum(['ORIGIN', 'INTERMEDIATE', 'DESTINATION']).optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
        const body = req.validated.body as any;
        const data = await svc.addStop(req.auth!, id, body);
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get('/routes/:id/stops', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
      const data = await svc.listStops(req.auth!, id);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/routes/:id/submit',
    auth,
    requirePermission('route:propose'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
        const data = await svc.submitRoute(req.auth!, id);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/routes/:id/review',
    auth,
    requirePermission('route:approve'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
        const body = (req.validated?.body ?? req.body ?? {}) as { reason?: string }; const data = await svc.reviewRoute(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/routes/:id/approve',
    auth,
    requirePermission('route:approve'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const data = await svc.approveRoute(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/routes/:id/reject',
    auth,
    requirePermission('route:approve'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const data = await svc.rejectRoute(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/routes/:id/publish',
    auth,
    requirePermission('route:propose'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Route not found', 404));
        const data = await svc.publishRoute(req.auth!, id);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  // admin list all routes
  router.get('/routes', auth, requirePermission('route:approve'), async (req, res, next) => {
    try {
      const data = (await deps.prisma) ? await svc.listRoutes(req.auth!, undefined as any) : [];
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  return router;
}
