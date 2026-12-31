import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

describe('Phase 3 — tenant isolation', () => {
  const OP1_PHONE = '+254744444444';
  const OP2_PHONE = '+254755555555';
  const ADMIN_PHONE = '+254766666666';

  let op1Token: string;
  let op2Token: string;
  let adminToken: string;
  let op1UserId: string;
  let op2UserId: string;
  let adminUserId: string;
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

    const { seedInitialLocations } = await import('../src/lib/seed-locations');
    await seedInitialLocations(prisma);

    for (const [phone, setter] of [
      [OP1_PHONE, (u: { id: string }) => (op1UserId = u.id)],
      [OP2_PHONE, (u: { id: string }) => (op2UserId = u.id)],
      [ADMIN_PHONE, (u: { id: string }) => (adminUserId = u.id)],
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

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);

    const c1 = await authService.issueCredentialsForPhone(
      { userId: op1UserId, phone: OP1_PHONE, code: 'test', requestId: undefined },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );
    op1Token = c1.accessToken;
    const c2 = await authService.issueCredentialsForPhone(
      { userId: op2UserId, phone: OP2_PHONE, code: 'test', requestId: undefined },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );
    op2Token = c2.accessToken;
    const ca = await authService.issueCredentialsForPhone(
      { userId: adminUserId, phone: ADMIN_PHONE, code: 'test', requestId: undefined },
      { role: 'MARALINK_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );
    adminToken = ca.accessToken;

    // create approved companies
    const r1 = await request(testApp())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'Iso Op1 Co' });
    op1CompanyId = r1.body.data.id;
    await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const r2 = await request(testApp())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ name: 'Iso Op2 Co' });
    op2CompanyId = r2.body.data.id;
    await request(testApp())
      .post(`/api/v1/companies/${op2CompanyId}/submit`)
      .set('Authorization', `Bearer ${op2Token}`);
    await request(testApp())
      .post(`/api/v1/companies/${op2CompanyId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(testApp())
      .post(`/api/v1/companies/${op2CompanyId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
  });

  // ---- vehicles / seat layouts ----

  it('op2 cannot list vehicles for op1 company', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot create a vehicle in op1 company', async () => {
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ registrationNumber: 'ISO 1', capacity: 4 });
    expect(res.status).toBe(403);
  });

  it('op2 cannot list seat layouts for op1 company', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot create a seat layout in op1 company', async () => {
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op2Token}`)
      .send({
        name: 'Iso',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1' },
            { id: 's2', label: '2' },
          ],
        },
      });
    expect(res.status).toBe(403);
  });

  // ---- routes ----

  it('op2 cannot create a route in op1 company', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const origin = ids[0];
    const dest = ids[1];
    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ originLocationId: origin, destinationLocationId: dest });
    expect(res.status).toBe(403);
  });

  it('op2 cannot list routes for op1 company', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot read an op1 route by id', async () => {
    // op1 creates a route
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;

    const res = await request(testApp())
      .get(`/api/v1/routes/${routeId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot add stops to an op1 route', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;

    const res = await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ locationId: ids[0], sequence: 1, stopType: 'ORIGIN' });
    expect(res.status).toBe(403);
  });

  it('op2 cannot list stops of an op1 route', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;

    const res = await request(testApp())
      .get(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot submit an op1 route', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[0], sequence: 1, stopType: 'ORIGIN' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[1], sequence: 2, stopType: 'DESTINATION' });

    const res = await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot publish an op1 route', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;

    const res = await request(testApp())
      .post(`/api/v1/routes/${routeId}/publish`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  // ---- fares ----

  it('op2 cannot list fares for op1 company', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot create a fare in op1 company', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;

    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ routeId, originLocationId: ids[0], destinationLocationId: ids[1], amount: 1000 });
    expect(res.status).toBe(403);
  });

  it('op2 cannot read an op1 fare by id', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    const fareRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: ids[0], destinationLocationId: ids[1], amount: 1000 });
    const fareId = fareRes.body.data.id;

    const res = await request(testApp())
      .get(`/api/v1/fares/${fareId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot submit an op1 fare', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    const fareRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: ids[0], destinationLocationId: ids[1], amount: 1000 });
    const fareId = fareRes.body.data.id;

    const res = await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  // ---- trips ----

  it('op2 cannot list trips for op1 company', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot read an op1 trip by id', async () => {
    // op1 builds a published trip via helper flow
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[0], sequence: 1, stopType: 'ORIGIN' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[1], sequence: 2, stopType: 'DESTINATION' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const fareRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: ids[0], destinationLocationId: ids[1], amount: 1000 });
    const fareId = fareRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const v = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'ISO V', capacity: 2 });
    const vehicleId = v.body.data.id;
    const l = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        name: 'Iso L',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1' },
            { id: 's2', label: '2' },
          ],
        },
        vehicleId,
      });
    const layoutId = l.body.data.id;

    const tripRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId,
        vehicleId,
        seatLayoutId: layoutId,
        departureAt: new Date(Date.now() + 5 * 86400000).toISOString(),
      });
    const tripId = tripRes.body.data.id;

    const res = await request(testApp())
      .get(`/api/v1/trips/${tripId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('op2 cannot create a trip in op1 company', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    const v = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'ISO V2', capacity: 2 });
    const vehicleId = v.body.data.id;
    const l = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        name: 'Iso L2',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1' },
            { id: 's2', label: '2' },
          ],
        },
        vehicleId,
      });
    const layoutId = l.body.data.id;

    const res = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op2Token}`)
      .send({
        routeId,
        vehicleId,
        seatLayoutId: layoutId,
        departureAt: new Date(Date.now() + 6 * 86400000).toISOString(),
      });
    expect(res.status).toBe(403);
  });

  it('op2 cannot publish an op1 trip', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[0], sequence: 1, stopType: 'ORIGIN' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[1], sequence: 2, stopType: 'DESTINATION' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const fareRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: ids[0], destinationLocationId: ids[1], amount: 1000 });
    const fareId = fareRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const v = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'ISO V3', capacity: 2 });
    const vehicleId = v.body.data.id;
    const l = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        name: 'Iso L3',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1' },
            { id: 's2', label: '2' },
          ],
        },
        vehicleId,
      });
    const layoutId = l.body.data.id;

    const tripRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId,
        vehicleId,
        seatLayoutId: layoutId,
        departureAt: new Date(Date.now() + 7 * 86400000).toISOString(),
      });
    const tripId = tripRes.body.data.id;

    const res = await request(testApp())
      .post(`/api/v1/trips/${tripId}/publish`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  // ---- location requests ----

  it('op2 cannot request a location for op1 company', async () => {
    const res = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ name: 'IsoStop', companyId: op1CompanyId });
    expect(res.status).toBe(403);
  });

  it('operator cannot create a location directly (admin only)', async () => {
    const res = await request(testApp())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'IsoDirect' });
    expect(res.status).toBe(403);
  });

  it('operator cannot approve a location (admin only)', async () => {
    // admin creates a pending location via request? Use admin create then operator tries approve on a pending one.
    const created = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'IsoPending', companyId: op1CompanyId });
    const locId = created.body.data.id;
    const res = await request(testApp())
      .post(`/api/v1/locations/${locId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(res.status).toBe(403);
  });

  it('operator cannot approve/reject a route (admin only)', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[0], sequence: 1, stopType: 'ORIGIN' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: ids[1], sequence: 2, stopType: 'DESTINATION' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);

    const reviewRes = await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(reviewRes.status).toBe(403);
    const approveRes = await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(approveRes.status).toBe(403);
    const rejectRes = await request(testApp())
      .post(`/api/v1/routes/${routeId}/reject`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(rejectRes.status).toBe(403);
  });

  it('operator cannot approve/reject a fare (admin only)', async () => {
    const locations = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${op1Token}`);
    const ids = (locations.body.data as Array<{ id: string }>).map((l) => l.id);
    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: ids[0], destinationLocationId: ids[1] });
    const routeId = routeRes.body.data.id;
    const fareRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ routeId, originLocationId: ids[0], destinationLocationId: ids[1], amount: 1000 });
    const fareId = fareRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);

    const reviewRes = await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(reviewRes.status).toBe(403);
    const approveRes = await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(approveRes.status).toBe(403);
    const rejectRes = await request(testApp())
      .post(`/api/v1/fares/${fareId}/reject`)
      .set('Authorization', `Bearer ${op1Token}`);
    expect(rejectRes.status).toBe(403);
  });
});
