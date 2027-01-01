import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission, requireAnyPermission } from '../../middleware/authorization';
import { createLocationService } from '../../lib/location-service';
import type { PrismaClient } from '@prisma/client';

export interface LocationsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const createSchema = z.object({
  name: z.string().min(1).max(256),
  code: z.string().max(32).optional(),
  region: z.string().max(128).optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

const requestSchema = z.object({
  name: z.string().min(1).max(256),
  region: z.string().max(128).optional(),
  companyId: z.string().min(1),
});

const decisionSchema = z.object({ reason: z.string().max(1024).optional() }).optional();

export function createLocationsRouter(deps: LocationsRouterDeps) {
  const router = Router();
  const svc = createLocationService({ prisma: deps.prisma });
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.get('/', auth, async (req, res, next) => {
    try {
      const status = req.query.status as string | undefined;
      const data = await svc.list(req.auth!, status);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.get('/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404));
      const data = await svc.get(req.auth!, id);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/',
    auth,
    requirePermission('location:manage'),
    validate({ body: createSchema }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as z.infer<typeof createSchema>;
        const data = await svc.create(req.auth!, body);
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/request',
    auth,
    requireAnyPermission('location:manage','stop:manage'),
    validate({ body: requestSchema }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as z.infer<typeof requestSchema>;
        const data = await svc.requestNew(req.auth!, body.companyId, {
          name: body.name,
          region: body.region,
        });
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/:id/approve',
    auth,
    requirePermission('location:manage'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404));
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const data = await svc.approve(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/:id/reject',
    auth,
    requirePermission('location:manage'),
    validate({ body: decisionSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Location not found', 404));
        const body = (req.validated?.body ?? {}) as { reason?: string } | undefined;
        const data = await svc.reject(req.auth!, id, body?.reason);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
