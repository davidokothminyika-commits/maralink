import { Router } from 'express';
import { createHealthRouter, type HealthRouterDeps } from './health';

export type V1RouterDeps = HealthRouterDeps;

/** All versioned API routes for /api/v1. Feature modules plug in here in later phases. */
export function createV1Router(deps: V1RouterDeps): Router {
  const router = Router();
  router.use(createHealthRouter(deps));
  return router;
}
