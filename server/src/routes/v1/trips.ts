/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createTripService } from '../../lib/trip-service';
import type { PrismaClient } from '@prisma/client';

export interface TripsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

export function createTripsRouter(deps: TripsRouterDeps) {
  const router = Router();
  const svc = createTripService({ prisma: deps.prisma });
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.post(
    '/companies/:companyId/trips',
    auth,
    requirePermission('trip:manage'),
    validate({
      body: z.object({
        routeId: z.string().min(1),
        vehicleId: z.string().min(1),
        seatLayoutId: z.string().min(1),
        departureAt: z.string().min(1),
      }),
    }),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const body = req.validated.body as any;
        const data = await svc.createTrip(req.auth!, { companyId, ...body });
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get(
    '/companies/:companyId/trips',
    auth,
    requirePermission('trip:manage'),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const data = await svc.listTrips(req.auth!, companyId);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get('/trips/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404));
      const data = await svc.getTrip(req.auth!, id);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/trips/:id/publish',
    auth,
    requirePermission('trip:manage'),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404));
        const data = await svc.publishTrip(req.auth!, id);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
