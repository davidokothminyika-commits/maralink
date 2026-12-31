import { beforeAll, describe, expect, it } from 'vitest';
import { createTestPrisma } from './test-database';
import { createCompanyService } from '../src/lib/company-service';
import { createCompanyDocumentService } from '../src/lib/company-document-service';
import { createRouteService } from '../src/lib/route-service';
import { createFareService } from '../src/lib/fare-service';
import { createLocationService } from '../src/lib/location-service';
import { createTripService } from '../src/lib/trip-service';
import type { SessionContext } from '../src/lib/auth.service';

const admin: SessionContext = { userId: 'admin-u', role: 'MARALINK_ADMIN', companyId: null, sessionId: 's-admin' };

describe('invalid status transitions are rejected (server)', () => {
  const prisma = createTestPrisma();
  const companies = createCompanyService({ prisma });
  const docs = createCompanyDocumentService({ prisma });
  const routes = createRouteService({ prisma });
  const fares = createFareService({ prisma });
  const locations = createLocationService({ prisma });
  const trips = createTripService({ prisma });

  let opCtx: SessionContext;
  let companyId: string;
  let routeId: string;
  let originId: string;
  let destId: string;
  let vehicleId: string;
  let layoutId: string;

  beforeAll(async () => {
    await prisma.company.deleteMany({ where: { name: { startsWith: 'STT ' } } });
    await prisma.location.deleteMany({ where: { name: { startsWith: 'STT Loc' } } });
    const user = await prisma.user.upsert({ where: { phone: '+254700009991' }, update: {}, create: { phone: '+254700009991', status: 'ACTIVE' } });
    const company = await prisma.company.create({ data: { name: 'STT Company', status: 'DRAFT', isMaralink: false } });
    companyId = company.id;
    const role = await prisma.role.findUnique({ where: { name: 'OPERATOR_ADMIN' } });
    if (!role) throw new Error('OPERATOR_ADMIN role missing');
    await prisma.staffAssignment.create({ data: { userId: user.id, companyId, roleId: role.id, active: true } });
    opCtx = { userId: user.id, role: 'OPERATOR_ADMIN', companyId, sessionId: 's-op' };

    const origin = await prisma.location.create({ data: { name: 'STT Loc A', status: 'APPROVED' } });
    const dest = await prisma.location.create({ data: { name: 'STT Loc B', status: 'APPROVED' } });
    originId = origin.id; destId = dest.id;
    const layout = await prisma.seatLayout.create({ data: { companyId, name: 'STT L', capacity: 2, layout: { seats: [{id:'s1',label:'1A'},{id:'s2',label:'1B'}] } } });
    layoutId = layout.id;
    const vehicle = await prisma.vehicle.create({ data: { companyId, registrationNumber: 'STT-001', capacity: 2, status: 'ACTIVE' } });
    vehicleId = vehicle.id;
    const route = await prisma.route.create({ data: { companyId, originLocationId: originId, destinationLocationId: destId, status: 'DRAFT' } });
    routeId = route.id;
    await prisma.routeStop.createMany({ data: [
      { routeId, locationId: originId, sequence: 1, stopType: 'ORIGIN' },
      { routeId, locationId: destId, sequence: 2, stopType: 'DESTINATION' },
    ]});
  });

  it('company: rejects invalid transitions', async () => {
    // DRAFT cannot be reviewed/approved/rejected
    await expect(companies.startReview(admin, companyId)).rejects.toMatchObject({ status: 422 });
    await expect(companies.approveCompany(admin, companyId)).rejects.toMatchObject({ status: 422 });
    await expect(companies.rejectCompany(admin, companyId)).rejects.toMatchObject({ status: 422 });
    // submit DRAFT -> SUBMITTED
    await companies.submitCompany(opCtx, companyId);
    await expect(companies.submitCompany(opCtx, companyId)).rejects.toMatchObject({ status: 422 });
    await expect(companies.approveCompany(admin, companyId)).rejects.toMatchObject({ status: 422 });
    // review -> UNDER_REVIEW
    await companies.startReview(admin, companyId);
    await expect(companies.startReview(admin, companyId)).rejects.toMatchObject({ status: 422 });
    await expect(companies.submitCompany(opCtx, companyId)).rejects.toMatchObject({ status: 422 });
    // approve -> APPROVED
    await companies.approveCompany(admin, companyId);
    await expect(companies.approveCompany(admin, companyId)).rejects.toMatchObject({ status: 422 });
    await expect(companies.rejectCompany(admin, companyId)).rejects.toMatchObject({ status: 422 });
    await expect(companies.startReview(admin, companyId)).rejects.toMatchObject({ status: 422 });
  });

  it('document: rejects invalid transitions', async () => {
    const doc = await prisma.companyDocument.create({ data: { companyId, type: 'registration_certificate', reference: 'STT-DOC-1', status: 'PENDING' } });
    await expect(docs.verifyDocument(admin, companyId, doc.id)).rejects.toMatchObject({ status: 422 });
    await expect(docs.rejectDocument(admin, companyId, doc.id)).rejects.toMatchObject({ status: 422 });
    await docs.startDocumentReview(admin, companyId, doc.id); // PENDING -> UNDER_REVIEW
    await expect(docs.startDocumentReview(admin, companyId, doc.id)).rejects.toMatchObject({ status: 422 });
    await docs.verifyDocument(admin, companyId, doc.id); // UNDER_REVIEW -> VERIFIED
    await expect(docs.verifyDocument(admin, companyId, doc.id)).rejects.toMatchObject({ status: 422 });
    await expect(docs.rejectDocument(admin, companyId, doc.id)).rejects.toMatchObject({ status: 422 });

    const doc2 = await prisma.companyDocument.create({ data: { companyId, type: 'insurance_certificate', reference: 'STT-DOC-2', status: 'PENDING' } });
    await docs.startDocumentReview(admin, companyId, doc2.id);
    await docs.rejectDocument(admin, companyId, doc2.id); // UNDER_REVIEW -> REJECTED
    await expect(docs.verifyDocument(admin, companyId, doc2.id)).rejects.toMatchObject({ status: 422 });
  });

  it('route: rejects invalid transitions', async () => {
    await expect(routes.reviewRoute(admin, routeId)).rejects.toMatchObject({ status: 422 });
    await expect(routes.approveRoute(admin, routeId)).rejects.toMatchObject({ status: 422 });
    await expect(routes.publishRoute(opCtx, routeId)).rejects.toMatchObject({ status: 422 });
    await routes.submitRoute(opCtx, routeId);
    await expect(routes.submitRoute(opCtx, routeId)).rejects.toMatchObject({ status: 422 });
    await expect(routes.approveRoute(admin, routeId)).rejects.toMatchObject({ status: 422 });
    await routes.reviewRoute(admin, routeId);
    await expect(routes.reviewRoute(admin, routeId)).rejects.toMatchObject({ status: 422 });
    await routes.approveRoute(admin, routeId);
    await expect(routes.rejectRoute(admin, routeId)).rejects.toMatchObject({ status: 422 });
    await expect(routes.approveRoute(admin, routeId)).rejects.toMatchObject({ status: 422 });
  });

  it('fare: rejects invalid transitions', async () => {
    const fare = await prisma.fare.create({ data: { companyId, routeId, originLocationId: originId, destinationLocationId: destId, amount: 500, currency: 'KES', status: 'DRAFT' } });
    await expect(fares.reviewFare(admin, fare.id)).rejects.toMatchObject({ status: 422 });
    await expect(fares.approveFare(admin, fare.id)).rejects.toMatchObject({ status: 422 });
    await fares.submitFare(opCtx, fare.id);
    await expect(fares.submitFare(opCtx, fare.id)).rejects.toMatchObject({ status: 422 });
    await fares.reviewFare(admin, fare.id);
    await expect(fares.reviewFare(admin, fare.id)).rejects.toMatchObject({ status: 422 });
    await fares.approveFare(admin, fare.id);
    await expect(fares.rejectFare(admin, fare.id)).rejects.toMatchObject({ status: 422 });
  });

  it('location: rejects invalid transitions', async () => {
    const loc = await prisma.location.create({ data: { name: 'STT Loc Pending', status: 'PENDING' } });
    await locations.approve(admin, loc.id);
    await expect(locations.approve(admin, loc.id)).rejects.toMatchObject({ status: 422 });
    await expect(locations.reject(admin, loc.id)).rejects.toMatchObject({ status: 422 });
    const loc2 = await prisma.location.create({ data: { name: 'STT Loc Pending2', status: 'PENDING' } });
    await locations.reject(admin, loc2.id);
    await expect(locations.approve(admin, loc2.id)).rejects.toMatchObject({ status: 422 });
    await expect(locations.reject(admin, loc2.id)).rejects.toMatchObject({ status: 422 });
  });

  it('trip: rejects invalid transitions', async () => {
    // ensure route/fare approved for trip publish
    const fare = await prisma.fare.findFirst({ where: { companyId, routeId, status: 'APPROVED' } });
    if (!fare) await prisma.fare.create({ data: { companyId, routeId, originLocationId: originId, destinationLocationId: destId, amount: 700, currency: 'KES', status: 'APPROVED' } });
    // route is already APPROVED from route test
    const trip = await prisma.trip.create({ data: { companyId, routeId, vehicleId, seatLayoutId: layoutId, departureAt: new Date('2027-05-01T08:00:00.000Z'), status: 'DRAFT' } });
    await trips.publishTrip(opCtx, trip.id);
    await expect(trips.publishTrip(opCtx, trip.id)).rejects.toMatchObject({ status: 422 }); // already published
  });
});

