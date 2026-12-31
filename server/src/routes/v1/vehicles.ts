/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createVehicleService } from '../../lib/vehicle-service';
import type { PrismaClient } from '@prisma/client';

export interface VehiclesRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

export function createVehiclesRouter(deps: VehiclesRouterDeps) {
  const router = Router();
  const svc = createVehicleService({ prisma: deps.prisma });
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.post(
    '/companies/:companyId/vehicles',
    auth,
    requirePermission('fleet:write'),
    validate({
      body: z.object({
        registrationNumber: z.string().min(1),
        capacity: z.number().int().positive(),
        make: z.string().optional(),
        model: z.string().optional(),
        year: z.number().int().optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const body = req.validated.body as any;
        const data = await svc.createVehicle(req.auth!, companyId, body);
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get(
    '/companies/:companyId/vehicles',
    auth,
    requirePermission('fleet:read'),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const data = await svc.listVehicles(req.auth!, companyId);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/companies/:companyId/seat-layouts',
    auth,
    requirePermission('fleet:write'),
    validate({
      body: z.object({
        name: z.string().min(1),
        capacity: z.number().int().positive(),
        vehicleId: z.string().optional(),
        layout: z.any(),
      }),
    }),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const body = req.validated.body as any;
        const data = await svc.createSeatLayout(req.auth!, companyId, body);
        res.status(201).json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get(
    '/companies/:companyId/seat-layouts',
    auth,
    requirePermission('fleet:read'),
    async (req, res, next) => {
      try {
        const companyId = req.params.companyId;
        if (!companyId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404));
        const data = await svc.listSeatLayouts(req.auth!, companyId);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
