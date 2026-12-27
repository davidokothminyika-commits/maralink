import { Router } from 'express';
import { healthQuerySchema, ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { AppError } from '../../lib/errors';
import type { DatabaseCheck } from '../../lib/prisma';

export interface HealthRouterDeps {
  version: string;
  checkDatabase: DatabaseCheck;
}

export function createHealthRouter(deps: HealthRouterDeps): Router {
  const router = Router();

  // Liveness: the API process is running. Does not touch the database.
  router.get('/health', validate({ query: healthQuerySchema }), (_req, res) => {
    res.json({
      data: {
        status: 'ok',
        service: 'maralink-api',
        version: deps.version,
        timestamp: new Date().toISOString(),
      },
    });
  });

  // Readiness: the API can reach its database dependency.
  router.get('/ready', async (req, res, next) => {
    try {
      await deps.checkDatabase();
      res.json({
        data: {
          status: 'ready',
          database: 'ok',
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      req.log.warn({ err: error }, 'readiness check failed');
      next(new AppError(ERROR_CODES.SERVICE_NOT_READY, 'Service is not ready', 503));
    }
  });

  return router;
}
