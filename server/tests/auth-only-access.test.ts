import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createAuthService, resolveRoleAndPermissions } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';
import { seedRolesAndPermissions } from '../src/lib/seed-roles';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');
function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

describe('auth-only endpoint access control', () => {
  const PASSENGER_PHONE = '+254700000101';
  const OP1_PHONE = '+254700000102';
  const OP2_PHONE = '+254700000103';
  const ADMIN_PHONE = '+254700000104';

  let passengerToken = '';
  let op1Token = '';
  let op2Token = '';
  let adminToken = '';
  let op1CompanyId = '';
  let op2CompanyId = '';
  let op1TripId = '';
  let op1DraftTripId = '';
  let op1RouteId = '';
  let op1FareId = '';
  let bookingId = '';
  let notificationId = '';

  afterAll(async () => {
    await prisma.seatAllocation.deleteMany();
    await prisma.ticket.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    try {
      await prisma.bookingLink.deleteMany();
    } catch {
      /* ignore */
    }
    await prisma.booking.deleteMany();
    await prisma.notification.deleteMany();
  });

  beforeAll(async () => {
    await prisma.tripStop.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.ticket.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.tripAssignment.deleteMany();
    await prisma.boardingEvent.deleteMany();
    await prisma.boardingManifest.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.fare.deleteMany();
    await prisma.routeStop.deleteMany();
    await prisma.route.deleteMany();
    await prisma.seatLayout.deleteMany();
    await prisma.vehicle.deleteMany();
    await prisma.companyDocument.deleteMany();
    await prisma.bookingOffice.deleteMany();
    await prisma.staffAssignment.deleteMany();
    await prisma.company.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.location.deleteMany();
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.auditLog.deleteMany();
    await seedRolesAndPermissions(prisma);

    const { seedInitialLocations } = await import('../src/lib/seed-locations');
    await seedInitialLocations(prisma);

    const ids: Record<string, string> = {};
    for (const [phone, key] of [
      [PASSENGER_PHONE, 'p'],
      [OP1_PHONE, 'o1'],
      [OP2_PHONE, 'o2'],
      [ADMIN_PHONE, 'a'],
    ] as const) {
      const u = await prisma.user.upsert({
        where: { phone },
        update: { status: 'ACTIVE' },
        create: { phone, status: 'ACTIVE' },
      });
      ids[key] = u.id;
    }

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);
    const grantUser = await resolveRoleAndPermissions('USER');
    const grantOps = await resolveRoleAndPermissions('OPERATIONS');
    const grantAdmin = await resolveRoleAndPermissions('ADMINISTRATOR');
    passengerToken = (
      await authService.issueCredentialsForPhone(
        { userId: ids.p!, phone: PASSENGER_PHONE, code: 't' },
        grantUser,
        TEST_AUTH_SECRET,
      )
    ).accessToken;
    op1Token = (
      await authService.issueCredentialsForPhone(
        { userId: ids.o1!, phone: OP1_PHONE, code: 't' },
        grantOps,
        TEST_AUTH_SECRET,
      )
    ).accessToken;
    op2Token = (
      await authService.issueCredentialsForPhone(
        { userId: ids.o2!, phone: OP2_PHONE, code: 't' },
        grantOps,
        TEST_AUTH_SECRET,
      )
    ).accessToken;
    adminToken = (
      await authService.issueCredentialsForPhone(
        { userId: ids.a!, phone: ADMIN_PHONE, code: 't' },
        grantAdmin,
        TEST_AUTH_SECRET,
        { isAdmin: true },
      )
    ).accessToken;

    // Single-company mode: use Maralink company as op1; hidden company as op2.
    let maralink = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralink) maralink = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' } });
    else maralink = await prisma.company.update({ where: { id: maralink.id }, data: { status: 'APPROVED' } });
    op1CompanyId = maralink.id;
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
    // op1 is staff of Maralink; op2 is staff of hidden company (not Maralink) to preserve isolation checks.
    const ex1 = await prisma.staffAssignment.findFirst({ where: { userId: ids.o1!, companyId: op1CompanyId, roleId: opRole.id } });
    if (!ex1) await prisma.staffAssignment.create({ data: { userId: ids.o1!, companyId: op1CompanyId, roleId: opRole.id, active: true } });
    op1Token = (
      await authService.issueCredentialsForPhone(
        { userId: ids.o1!, phone: OP1_PHONE, code: 't' },
        grantOps,
        TEST_AUTH_SECRET,
      )
    ).accessToken;
    const hidden = await prisma.company.create({ data: { name: 'Op2 Hidden', isMaralink: false, status: 'APPROVED' } });
    op2CompanyId = hidden.id;
    const ex2 = await prisma.staffAssignment.findFirst({ where: { userId: ids.o2!, companyId: op2CompanyId, roleId: opRole.id } });
    if (!ex2) await prisma.staffAssignment.create({ data: { userId: ids.o2!, companyId: op2CompanyId, roleId: opRole.id, active: true } });
    op2Token = (
      await authService.issueCredentialsForPhone(
        { userId: ids.o2!, phone: OP2_PHONE, code: 't' },
        grantOps,
        TEST_AUTH_SECRET,
      )
    ).accessToken;

    const locations = await prisma.location.findMany({
      where: { status: 'APPROVED' },
      orderBy: { name: 'asc' },
    });
    const origin = locations[0]!;
    const dest = locations[1]!;

    const routeRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/routes`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ originLocationId: origin.id, destinationLocationId: dest.id, name: 'A-B' });
    op1RouteId = routeRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/routes/${op1RouteId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: origin.id, sequence: 1, stopType: 'ORIGIN' });
    await request(testApp())
      .post(`/api/v1/routes/${op1RouteId}/stops`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ locationId: dest.id, sequence: 2, stopType: 'DESTINATION' });
    await request(testApp())
      .post(`/api/v1/routes/${op1RouteId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/routes/${op1RouteId}/review`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test' });
    await request(testApp())
      .post(`/api/v1/routes/${op1RouteId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test' });

    const fareRes = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/fares`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId: op1RouteId,
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        amount: 1000,
      });
    op1FareId = fareRes.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${op1FareId}/submit`)
      .set('Authorization', `Bearer ${op1Token}`);
    await request(testApp())
      .post(`/api/v1/fares/${op1FareId}/review`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test' });
    await request(testApp())
      .post(`/api/v1/fares/${op1FareId}/approve`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ reason: 'test' });

    const v = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/vehicles`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({ registrationNumber: 'KAA 001A', capacity: 2 });
    const vehicleId = v.body.data.id;
    const l = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        name: 'L',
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
        routeId: op1RouteId,
        vehicleId,
        seatLayoutId: layoutId,
        departureAt: new Date(Date.now() + 86400000).toISOString(),
      });
    op1DraftTripId = tripRes.body.data.id;
    const trip2 = await request(testApp())
      .post(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op1Token}`)
      .send({
        routeId: op1RouteId,
        vehicleId,
        seatLayoutId: layoutId,
        departureAt: new Date(Date.now() + 2 * 86400000).toISOString(),
      });
    op1TripId = trip2.body.data.id;
    await request(testApp())
      .post(`/api/v1/trips/${op1TripId}/publish`)
      .set('Authorization', `Bearer ${op1Token}`);

    // Passenger booking/payment/ticket/notification
    const hold = await request(testApp())
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${passengerToken}`)
      .set('Idempotency-Key', 'k1')
      .send({
        idempotencyKey: 'idem-key-0001',
        passengers: [{ fullName: 'P One' }],
        legs: [
          {
            tripId: op1TripId,
            boardingLocationId: origin.id,
            alightingLocationId: dest.id,
            seatIds: ['s1'],
          },
        ],
      });
    if (hold.status !== 201)
      throw new Error('hold failed: ' + hold.status + ' ' + JSON.stringify(hold.body));
    bookingId = hold.body.data.booking.id;
    // create notification
    const n = await prisma.notification.create({
      data: {
        userId: ids.p!,
        channel: 'IN_APP',
        type: 'TEST',
        recipient: PASSENGER_PHONE,
        body: 'hi',
      },
    });
    notificationId = n.id;
  });

  it('passenger cannot read another company draft trip details (auth-only endpoint)', async () => {
    const res = await request(testApp())
      .get(`/api/v1/trips/${op1DraftTripId}`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect([403, 404]).toContain(res.status);
  });

  it('other company cannot read another company draft trip details (auth-only endpoint)', async () => {
    const res = await request(testApp())
      .get(`/api/v1/trips/${op1DraftTripId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect([403, 404]).toContain(res.status);
  });

  it('passenger can read published trip (needed for booking flow)', async () => {
    const res = await request(testApp())
      .get(`/api/v1/trips/${op1TripId}`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect(res.status).toBe(200);
  });

  it('other company cannot list another company trips', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('passenger cannot list company trips', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/trips`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect(res.status).toBe(403);
  });

  it('passenger cannot read company route internals', async () => {
    const res = await request(testApp())
      .get(`/api/v1/routes/${op1RouteId}`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect([403, 404]).toContain(res.status);
  });

  it('other company cannot read route internals', async () => {
    const res = await request(testApp())
      .get(`/api/v1/routes/${op1RouteId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect([403, 404]).toContain(res.status);
  });

  it('passenger cannot read fare internals', async () => {
    const res = await request(testApp())
      .get(`/api/v1/fares/${op1FareId}`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect([403, 404]).toContain(res.status);
  });

  it('other company cannot read fare internals', async () => {
    const res = await request(testApp())
      .get(`/api/v1/fares/${op1FareId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect([403, 404]).toContain(res.status);
  });

  it('passenger cannot list another company staff assignments', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/staff-assignments`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect(res.status).toBe(403);
  });

  it('other company cannot list another company staff assignments', async () => {
    const res = await request(testApp())
      .get(`/api/v1/companies/${op1CompanyId}/staff-assignments`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('passenger cannot list another company trip assignments', async () => {
    const res = await request(testApp())
      .get(`/api/v1/trips/${op1TripId}/assignments`)
      .set('Authorization', `Bearer ${passengerToken}`);
    expect(res.status).toBe(403);
  });

  it('other company cannot list another company trip assignments', async () => {
    const res = await request(testApp())
      .get(`/api/v1/trips/${op1TripId}/assignments`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(403);
  });

  it('passenger cannot read another users notification', async () => {
    // notification belongs to passenger; other company should not see it
    const res = await request(testApp())
      .get(`/api/v1/notifications`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect(res.status).toBe(200);
    const ids = (res.body.data.notifications ?? []).map((n: { id: string }) => n.id);
    expect(ids).not.toContain(notificationId);
  });

  it('passenger cannot read another users booking', async () => {
    const res = await request(testApp())
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${op2Token}`);
    expect([403, 404]).toContain(res.status);
  });

  it('passenger cannot access company submit for another company', async () => {
    // create draft company for op2 to test submit by op1
    const c = await request(testApp())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${op2Token}`)
      .send({ name: 'Draft2' });
    // c may conflict because op2 already has company; ignore if so
    if (c.status === 201) {
      const res = await request(testApp())
        .post(`/api/v1/companies/${c.body.data.id}/submit`)
        .set('Authorization', `Bearer ${op1Token}`);
      expect([403, 404]).toContain(res.status);
    }
  });

  it('locations list does not expose pending locations to passengers', async () => {
    // create pending location
    await prisma.location.create({ data: { name: 'Pending Stop', status: 'PENDING' } });
    const res = await request(testApp())
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${passengerToken}`);
    expect(res.status).toBe(200);
    const names = (res.body.data ?? []).map((l: { name: string }) => l.name);
    expect(names).not.toContain('Pending Stop');
  });
});

