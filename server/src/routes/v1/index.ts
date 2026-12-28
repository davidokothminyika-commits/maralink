import { Router } from 'express';
import { createHealthRouter, type HealthRouterDeps } from './health';
import { createAuthRouter, type AuthRouterDeps } from './auth';
import { createCompaniesRouter, type CompaniesRouterDeps } from './companies';
import { createCompanyDocumentsRouter, type CompanyDocumentsRouterDeps } from './company-documents';
import { createAdminUsersRouter, type AdminUsersRouterDeps } from './admin-users';

export type V1RouterDeps = HealthRouterDeps & AuthRouterDeps & CompaniesRouterDeps & CompanyDocumentsRouterDeps & AdminUsersRouterDeps;

/** All versioned API routes for /api/v1. Feature modules plug in here in later phases. */
export function createV1Router(deps: V1RouterDeps): Router {
  const router = Router();
  router.use(createHealthRouter(deps));
  router.use('/auth', createAuthRouter(deps));
  router.use('/companies', createCompaniesRouter(deps));
  router.use('/companies', createCompanyDocumentsRouter(deps));
  router.use('/admin', createAdminUsersRouter(deps));
  return router;
}
