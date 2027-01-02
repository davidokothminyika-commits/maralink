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

describe('Phase 3 — tenant isolation', () => {
  const OP1_PHONE = '+254744444444';
  const OP2_PHONE = '+254755555555';
  const ADMIN_PHONE = '+254766666666';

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

    const hidden = await prisma.company.create({ data: { name: 'Iso Op2 Hidden', isMaralink: false, status: 'APPROVED' } });
    op2CompanyId = hidden.id;
    await ensureStaffAssignment(prisma, { userId: op2UserId, companyId: op2CompanyId, roleName: 'OPERATIONS' });
    op2Token = (
      await loginAsRole({ userId: op2UserId, phone: OP2_PHONE, role: 'OPERATIONS', authSecret: TEST_AUTH_SECRET, companyId: op2CompanyId })
    ).accessToken;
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
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });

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
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });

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
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });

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
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test self-approval reason' });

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

  it('user cannot create a location directly (location:manage required, S4)', async () => {
    const noPerm = await prisma.user.upsert({
      where: { phone: '+254700009901' },
      update: { status: 'ACTIVE' },
      create: { phone: '+254700009901', status: 'ACTIVE' },
    });
    const noPermLogin = await loginAsRole({
      userId: noPerm.id,
      phone: '+254700009901',
      role: 'USER',
      authSecret: TEST_AUTH_SECRET,
    });
    const res = await request(testApp())
      .post('/api/v1/locations')
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`)
      .send({ name: 'IsoDirect' });
    expect(res.status).toBe(403);
  });

  it('user cannot approve a location (location:manage required, S4)', async () => {
    const created = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ name: 'IsoPending', companyId: op1CompanyId });
    const locId = created.body.data.id;
    const noPerm = await prisma.user.upsert({
      where: { phone: '+254700009902' },
      update: { status: 'ACTIVE' },
      create: { phone: '+254700009902', status: 'ACTIVE' },
    });
    const noPermLogin = await loginAsRole({
      userId: noPerm.id,
      phone: '+254700009902',
      role: 'USER',
      authSecret: TEST_AUTH_SECRET,
    });
    const res = await request(testApp())
      .post(`/api/v1/locations/${locId}/approve`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(res.status).toBe(403);
  });

  it('user cannot approve/reject a route (route:approve required, S4)', async () => {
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

    const noPerm = await prisma.user.upsert({ where: { phone: '+254700009903' }, update: { status: 'ACTIVE' }, create: { phone: '+254700009903', status: 'ACTIVE' } });
    const noPermLogin = await loginAsRole({ userId: noPerm.id, phone: '+254700009903', role: 'USER', authSecret: TEST_AUTH_SECRET });

    const reviewRes = await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(reviewRes.status).toBe(403);
    const approveRes = await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(approveRes.status).toBe(403);
    const rejectRes = await request(testApp())
      .post(`/api/v1/routes/${routeId}/reject`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(rejectRes.status).toBe(403);
  });

  it('user cannot approve/reject a fare (fare:approve required, S4)', async () => {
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

    const noPerm = await prisma.user.upsert({ where: { phone: '+254700009904' }, update: { status: 'ACTIVE' }, create: { phone: '+254700009904', status: 'ACTIVE' } });
    const noPermLogin = await loginAsRole({ userId: noPerm.id, phone: '+254700009904', role: 'USER', authSecret: TEST_AUTH_SECRET });

    const reviewRes = await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(reviewRes.status).toBe(403);
    const approveRes = await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(approveRes.status).toBe(403);
    const rejectRes = await request(testApp())
      .post(`/api/v1/fares/${fareId}/reject`)
      .set('Authorization', `Bearer ${noPermLogin.accessToken}`);
    expect(rejectRes.status).toBe(403);
  });
});

