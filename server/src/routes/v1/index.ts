import { Router } from 'express';
import { createHealthRouter, type HealthRouterDeps } from './health';
import { createAuthRouter, type AuthRouterDeps } from './auth';
import { createAdminSessionMiddleware, createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { createCompaniesRouter, type CompaniesRouterDeps } from './companies';
import { createCompanyDocumentsRouter, type CompanyDocumentsRouterDeps } from './company-documents';
import { createCompanyDocumentService } from '../../lib/company-document-service';
import { createAdminUsersRouter, type AdminUsersRouterDeps } from './admin-users';
import { createAdminAuthRouter, type AdminAuthRouterDeps } from './admin-auth';
import { createLocationsRouter, type LocationsRouterDeps } from './locations';
import { createVehiclesRouter, type VehiclesRouterDeps } from './vehicles';
import { createRoutesRoutesRouter, type RoutesRoutesRouterDeps } from './routes-routes';
import { createTripsRouter, type TripsRouterDeps } from './trips';
import { createFaresRouter, type FaresRouterDeps } from './fares';
import { createBookingsRouter, type BookingsRouterDeps } from './bookings';
import { createPaymentsRouter, type PaymentsRouterDeps } from './payments';
import { createTicketsRouter, type TicketsRouterDeps } from './tickets';
import { createNotificationsRouter, type NotificationsRouterDeps } from './notifications';
import { createAdminPaymentsRouter } from './admin-payments';
import { createBoardingRouter } from './boarding';
import { createStaffAssignmentsRouter } from './staff-assignments';
import { createPublicConfigRouter } from './public-config';

export type V1RouterDeps = HealthRouterDeps &
  AuthRouterDeps &
  CompaniesRouterDeps &
  CompanyDocumentsRouterDeps &
  AdminUsersRouterDeps &
  LocationsRouterDeps &
  VehiclesRouterDeps &
  RoutesRoutesRouterDeps &
  TripsRouterDeps &
  FaresRouterDeps &
  BookingsRouterDeps &
  PaymentsRouterDeps &
  TicketsRouterDeps &
  NotificationsRouterDeps & {
    totpEncryptionKey: Buffer;
    ticketSigningKey: Buffer;
    paymentProvider: import('../../lib/payment-provider').PaymentProviderAdapter;
    manifestSigningPrivateKey: import('node:crypto').KeyObject;
    manifestPublicKey: string;
    offlineBoardingEnabled?: boolean;
    getBoardingRealtime?: () => import('../../lib/boarding-realtime').BoardingRealtime | undefined;
  };

/** All versioned API routes for /api/v1. Feature modules plug in here in later phases. */
export function createV1Router(deps: V1RouterDeps): Router {
  const router = Router();
  router.use(createHealthRouter(deps));
  router.use(createPublicConfigRouter());
  router.use('/auth', createAuthRouter(deps));
  router.use('/companies', createCompaniesRouter(deps));
  router.use('/companies', createCompanyDocumentsRouter(deps));
  router.use(
    '/admin/auth',
    createAdminAuthRouter({
      ...(deps as AdminAuthRouterDeps),
      totpEncryptionKey: deps.totpEncryptionKey,
    }),
  );
  router.use('/admin', createAdminSessionMiddleware(deps), createAdminUsersRouter(deps));
  router.use(
    '/admin',
    createAdminSessionMiddleware(deps),
    createAdminPaymentsRouter({ prisma: deps.prisma, authSecret: deps.authSecret }),
  );
  // Admin: list all documents across companies (review queue)
  router.get(
    '/documents',
    createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret }),
    requirePermission('company_document:read'),
    async (req, res, next) => {
      try {
        const svc = createCompanyDocumentService({ prisma: deps.prisma });
        const data = await svc.listAllDocuments(req.auth!);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );
  router.use('/locations', createLocationsRouter(deps));
  router.use('', createVehiclesRouter(deps));
  router.use('', createRoutesRoutesRouter(deps));
  router.use('', createTripsRouter(deps));
  router.use('', createFaresRouter(deps));
  router.use('', createBookingsRouter(deps));
  router.use('', createPaymentsRouter(deps as PaymentsRouterDeps));
  router.use(
    '',
    createTicketsRouter({
      prisma: deps.prisma,
      authSecret: deps.authSecret,
      ticketSigningKey: deps.ticketSigningKey,
    }),
  );
  router.use('', createNotificationsRouter({ prisma: deps.prisma, authSecret: deps.authSecret }));
  router.use(
    '',
    createBoardingRouter({
      prisma: deps.prisma,
      authSecret: deps.authSecret,
      ticketSigningKey: deps.ticketSigningKey,
      manifestSigningPrivateKey: deps.manifestSigningPrivateKey,
      manifestPublicKey: deps.manifestPublicKey,
      offlineBoardingEnabled: deps.offlineBoardingEnabled === true,
      getRealtime: deps.getBoardingRealtime,
    }),
  );
  router.use(
    '',
    createStaffAssignmentsRouter({ prisma: deps.prisma, authSecret: deps.authSecret }),
  );
  return router;
}
