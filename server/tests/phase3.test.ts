import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { loginAsRole } from './helpers';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

describe('Phase 3 — locations, fleet, routes, trips, fares', () => {
  const OP1_PHONE = '+254711111111';
  const OP2_PHONE = '+254722222222';
  const ADMIN_PHONE = '+254733333333';

  let op1Token: string;
  let op2Token: string;
  let op1UserId: string;
  let op2UserId: string;
  let op1CompanyId: string;
  let op2CompanyId: string;

  beforeAll(async () => {
    await prisma.tripStop.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.fare.deleteMany();
    await prisma.routeStop.deleteMany();
    await prisma.route.deleteMany();
    await prisma.seatLayout.deleteMany();
    await prisma.vehicle.deleteMany();
    await prisma.companyDocument.deleteMany();
    await prisma.bookingOffice.deleteMany();
    await prisma.company.deleteMany();
    await prisma.location.deleteMany();
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.auditLog.deleteMany();

    // seed locations
    const { seedInitialLocations } = await import('../src/lib/seed-locations');
    await seedInitialLocations(prisma);

    for (const [phone, setter] of [
      [OP1_PHONE, (u: { id: string }) => (op1UserId = u.id)],
      [OP2_PHONE, (u: { id: string }) => (op2UserId = u.id)],
      [ADMIN_PHONE, (_u: { id: string }) => { void _u; }],
    ] as Array<[string, (u: { id: string }) => void]>) {
      const u = await prisma.user.upsert({
        where: { phone },
        update: { status: 'ACTIVE' },
        create: {
          phone,
          status: 'ACTIVE',
          otpVerifications: {
            create: { phone, codeHash: 'dummy', expiresAt: new Date(Date.now() + 10 * 60 * 1000) },
          },
        },
      });
      setter(u);
    }

    op1Token = (
      await loginAsRole({ userId: op1UserId, phone: OP1_PHONE, role: 'OPERATIONS', authSecret: TEST_AUTH_SECRET })
    ).accessToken;
    op2Token = (
      await loginAsRole({ userId: op2UserId, phone: OP2_PHONE, role: 'OPERATIONS', authSecret: TEST_AUTH_SECRET })
    ).accessToken;

    // Single-company mode: use Maralink company as op1; hidden company as op2.
    const { ensureMaralinkCompany, ensureStaffAssignment } = await import('./test-database');
    const maralink = await ensureMaralinkCompany(prisma, { status: 'APPROVED' });
    op1CompanyId = maralink.id;
    await ensureStaffAssignment(prisma, { userId: op1UserId, companyId: op1CompanyId, roleName: 'OPERATIONS' });
    op1Token = (
      await loginAsRole({ userId: op1UserId, phone: OP1_PHONE, role: 'OPERATIONS', authSecret: TEST_AUTH_SECRET, companyId: op1CompanyId })
    ).accessToken;

    // hidden second company for isolation checks (not bookable/searchable)
    const hidden = await prisma.company.create({ data: { name: 'Op2 Hidden', isMaralink: false, status: 'APPROVED' } });
    op2CompanyId = hidden.id;
    await ensureStaffAssignment(prisma, { userId: op2UserId, companyId: op2CompanyId, roleName: 'OPERATIONS' });
    op2Token = (
      await loginAsRole({ userId: op2UserId, phone: OP2_PHONE, role: 'OPERATIONS', authSecret: TEST_AUTH_SECRET, companyId: op2CompanyId })
    ).accessToken;
  });

  it('unauthenticated request to locations is 401', async () => {
    const res = await request(testApp()).get('/api/v1/locations');
    expect(res.status).toBe(401);
  });

  it('OPERATIONS can create location (S4 permission table)', async () => {
    // S4: OPERATIONS has location:manage (was admin-only in old model).
    const res = await request(testApp())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'X' });
    expect(res.status).toBe(201);
  });

  it('operations creates and approves a location', async () => {
    // S4 permission table: location:manage belongs to OPERATIONS (not ADMINISTRATOR).
    const create = await request(testApp())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'Testville' });
    expect(create.status).toBe(201);
    expect(create.body.data.status).toBe('APPROVED');

    // Pending requested location can be approved by OPERATIONS (location:manage).
    const requested = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'PendingVille', companyId: op1CompanyId });
    expect(requested.status).toBe(201);
    expect(requested.body.data.status).toBe('PENDING');
    const id = requested.body.data.id;
    const approve = await request(testApp())
      .post(`/api/v1/locations/${id}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    expect(approve.status).toBe(200);
    expect(approve.body.data.status).toBe('APPROVED');
  });

  it('operator can request a new location', async () => {
    const res = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'NewStop', companyId: op1CompanyId });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('PENDING');
  });

  it('vehicle creation requires approved company', async () => {
    // Single-company mode: use Maralink company and set it to DRAFT.
    await prisma.company.update({ where: { id: op1CompanyId }, data: { status: 'DRAFT' } });
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'KXX 1', capacity: 4 });
    // Deliberate change: unapproved/suspended/rejected company work endpoints are refused (403).
    expect(res.status).toBe(403);
    expect(String(res.body?.error?.message || '').toLowerCase()).toContain('approved');
    await prisma.company.update({ where: { id: op1CompanyId }, data: { status: 'APPROVED' } });
  });

  it('vehicle creation succeeds for approved company', async () => {
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'KAA 1', capacity: 4 });
    expect(res.status).toBe(201);
  });

  it('seat layout capacity must match seat count', async () => {
    const v = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'KBB 2', capacity: 4 });
    const vehicleId = v.body.data.id;
    const bad = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'Bad', capacity: 4, layout: { seats: [{ id: 's1', label: '1' }] }, vehicleId });
    expect(bad.status).toBe(400);
    const good = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        name: 'Good',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1' },
            { id: 's2', label: '2' },
          ],
        },
        vehicleId,
      });
    expect(good.status).toBe(201);
  });

  it('route requires stops and approval before publish', async () => {
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const origin = locs.body.data[0].id;
    const dest = locs.body.data[1].id;
    const route = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: origin, destinationLocationId: dest });
    expect(route.status).toBe(201);
    const routeId = route.body.data.id;
    // add stops
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: origin, sequence: 1 });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: dest, sequence: 2 });
    // submit + approve
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    const appr = await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    expect(appr.status).toBe(200);
    expect(appr.body.data.status).toBe('APPROVED');
  });

  it('fare requires approval before trip', async () => {
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const origin = locs.body.data[0].id;
    const dest = locs.body.data[1].id;
    const routes = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`);
    const routeId = routes.body.data[0].id;
    const fare = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: origin, destinationLocationId: dest, amount: 1000 });
    expect(fare.status).toBe(201);
    const fareId = fare.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    const appr = await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    expect(appr.status).toBe(200);
  });

  it('trip creation fails without approved fare (422)', async () => {
    // create a second route without fare
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const origin = locs.body.data[2].id;
    const dest = locs.body.data[3].id;
    const route = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: origin, destinationLocationId: dest });
    const routeId = route.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: origin, sequence: 1 });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: dest, sequence: 2 });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });

    const vehicles = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`);
    const layouts = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`);
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId,
        vehicleId: vehicles.body.data[0].id,
        seatLayoutId: layouts.body.data[0].id,
        departureAt: new Date(Date.now() + 86400000).toISOString(),
      });
    expect(res.status).toBe(422);
  });

  it('trip creation succeeds with approved route + fare', async () => {
    const fares = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`);
    const approvedFare = fares.body.data.find((f: { status: string }) => f.status === 'APPROVED');
    const vehicles = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`);
    const layouts = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`);
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId: approvedFare.routeId,
        vehicleId: vehicles.body.data[0].id,
        seatLayoutId: layouts.body.data[0].id,
        departureAt: new Date(Date.now() + 2 * 86400000).toISOString(),
      });
    expect(res.status).toBe(201);
  });

  it('vehicle double-booking returns 409', async () => {
    const fares = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`);
    const approvedFare = fares.body.data.find((f: { status: string }) => f.status === 'APPROVED');
    const vehicles = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`);
    const layouts = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`);
    const dep = new Date(Date.now() + 3 * 86400000);
    dep.setHours(8, 0, 0, 0);
    const first = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId: approvedFare.routeId,
        vehicleId: vehicles.body.data[0].id,
        seatLayoutId: layouts.body.data[0].id,
        departureAt: dep.toISOString(),
      });
    expect(first.status).toBe(201);
    const second = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId: approvedFare.routeId,
        vehicleId: vehicles.body.data[0].id,
        seatLayoutId: layouts.body.data[0].id,
        departureAt: dep.toISOString(),
      });
    expect(second.status).toBe(409);
  });

  it('company isolation: op2 cannot see op1 vehicles', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('company isolation: op2 cannot see op1 routes', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('company isolation: op2 cannot see op1 trips', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('company isolation: op2 cannot see op1 fares', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('route approval requires route:approve permission (USER gets 403)', async () => {
    // S4 permission table: route:approve belongs to OPERATIONS.
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const origin = locs.body.data[4].id;
    const dest = locs.body.data[5].id;
    const route = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: origin, destinationLocationId: dest });
    const routeId = route.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: origin, sequence: 1 });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: dest, sequence: 2 });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);

    const noPerm = await prisma.user.upsert({
      where: { phone: '+254700009999' },
      update: { status: 'ACTIVE' },
      create: { phone: '+254700009999', status: 'ACTIVE' },
    });
    const noPermLogin = await loginAsRole({
      userId: noPerm.id,
      phone: '+254700009999',
      role: 'USER',
      authSecret: TEST_AUTH_SECRET,
    });

    const res = await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(res.status).toBe(403);
  });

  it('fare rejection by admin', async () => {
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const origin = locs.body.data[6].id;
    const dest = locs.body.data[7].id;
    const routes = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`);
    const routeId = routes.body.data[0].id;
    const fare = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: origin, destinationLocationId: dest, amount: 500 });
    const fareId = fare.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    const rej = await request(testApp())
      .post(`/api/v1/fares/${fareId}/reject`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    expect(rej.status).toBe(200);
    expect(rej.body.data.status).toBe('REJECTED');
  });

  it('seat layout preserves seat labels', async () => {
    const v = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'KCC 9', capacity: 2 });
    const vehicleId = v.body.data.id;
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        name: 'Labelled',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1A' },
            { id: 's2', label: '1B' },
          ],
        },
        vehicleId,
      });
    expect(res.status).toBe(201);
    const layouts = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`);
    const created = layouts.body.data.find((l: { name: string }) => l.name === 'Labelled');
    expect(created).toBeDefined();
    expect(created.layout.seats[0].label).toBe('1A');
    expect(created.layout.seats[1].label).toBe('1B');
  });

  it('route creation rejects origin equal to destination (400)', async () => {
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const locId = locs.body.data[0].id;
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: locId, destinationLocationId: locId });
    expect(res.status).toBe(400);
  });

  it('fare creation rejects non-positive amount (400)', async () => {
    const locs = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const origin = locs.body.data[0].id;
    const dest = locs.body.data[1].id;
    const routes = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`);
    const routeId = routes.body.data[0].id;
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: origin, destinationLocationId: dest, amount: -100 });
    expect(res.status).toBe(400);
  });
});

