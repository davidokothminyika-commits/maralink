/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';
import { seedRolesAndPermissions } from '../src/lib/seed-roles';
import { seedInitialLocations } from '../src/lib/seed-locations';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('phase4-test-auth-secret-not-for-production-32b!', 'utf-8');

type Fixtures = Awaited<ReturnType<typeof createFixtures>>;

async function createFixtures() {
  await seedRolesAndPermissions(prisma);
  await seedInitialLocations(prisma);

  const locations = await prisma.location.findMany();
  const loc = (name: string) => {
    const found = locations.find((l) => l.name === name);
    if (!found) throw new Error(`Missing location ${name}`);
    return found;
  };
  const nairobi = loc('Nairobi');
  const eldoret = loc('Eldoret');
  const kisumu = loc('Kisumu');

  const makeUser = async (phone: string) =>
    prisma.user.upsert({
      where: { phone },
      update: { status: 'ACTIVE' },
      create: { phone, status: 'ACTIVE' },
    });
  const userA = await makeUser('+254799000001');
  const userB = await makeUser('+254799000002');
  const userC = await makeUser('+254799000003');
  const userD = await makeUser('+254799000004');
  const userE = await makeUser('+254799000005');
  const userReturn = await makeUser('+254799000011');
  const userChange = await makeUser('+254799000012');
  const userLimit = await makeUser('+254799000013');
  const userAllOrNothing = await makeUser('+254799000014');

  const sessionService = createSessionService(prisma);
  const authService = createAuthService(sessionService);
  const tokenFor = async (user: { id: string; phone: string | null }) => {
    const creds = await authService.issueCredentialsForPhone(
      { userId: user.id, phone: user.phone ?? '', code: 'test' },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    );
    return creds.accessToken;
  };
  const tokens = {
    A: await tokenFor(userA),
    B: await tokenFor(userB),
    C: await tokenFor(userC),
    D: await tokenFor(userD),
    E: await tokenFor(userE),
    returnUser: await tokenFor(userReturn),
    changeUser: await tokenFor(userChange),
    limitUser: await tokenFor(userLimit),
    allOrNothingUser: await tokenFor(userAllOrNothing),
  };

  const seats = [
    { id: 's1', label: '1A' },
    { id: 's2', label: '1B' },
    { id: 's3', label: '2A' },
    { id: 's4', label: '2B' },
    { id: 's5', label: '3A' },
    { id: 's6', label: '3B' },
    { id: 'driver', label: 'Driver', kind: 'DRIVER' },
    { id: 'crew', label: 'Crew', kind: 'CREW' },
  ];

  let company1 = await prisma.company.findFirst({ where: { isMaralink: true } });
  if (!company1) company1 = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  else company1 = await prisma.company.update({ where: { id: company1.id }, data: { status: 'APPROVED', isMaralink: true } });
  const company2 = company1; // single-company mode: return legs stay on Maralink (decision 5)
  const companyDraft = await prisma.company.create({
    data: { name: 'Phase4 Hidden Draft Operator', status: 'DRAFT', isMaralink: false },
  });

  const layout1 = await prisma.seatLayout.create({
    data: {
      companyId: company1.id,
      name: 'Phase4 6-seat coach',
      capacity: 6,
      layout: { seats },
    },
  });
  const layout2 = await prisma.seatLayout.create({
    data: {
      companyId: company2.id,
      name: 'Phase4 6-seat coach return',
      capacity: 6,
      layout: { seats },
    },
  });
  const layoutDraft = await prisma.seatLayout.create({
    data: {
      companyId: companyDraft.id,
      name: 'Phase4 6-seat coach draft',
      capacity: 6,
      layout: { seats },
    },
  });

  const makeVehicle = (companyId: string, reg: string) =>
    prisma.vehicle.create({
      data: { companyId, registrationNumber: reg, capacity: 6, status: 'ACTIVE' },
    });
  const v1 = await makeVehicle(company1.id, 'P4-001');
  const v2 = await makeVehicle(company1.id, 'P4-002');
  const v3 = await makeVehicle(company2.id, 'P4-003');
  const v4 = await makeVehicle(company1.id, 'P4-004');
  const vDraft = await makeVehicle(company1.id, 'P4-005');
  const vCompanyDraft = await makeVehicle(companyDraft.id, 'P4-006');

  const route1 = await prisma.route.create({
    data: {
      companyId: company1.id,
      originLocationId: nairobi.id,
      destinationLocationId: kisumu.id,
      name: 'Nairobi - Eldoret - Kisumu',
      status: 'APPROVED',
      segmentSalesEnabled: true,
    },
  });
  await prisma.routeStop.createMany({
    data: [
      { routeId: route1.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
      { routeId: route1.id, locationId: eldoret.id, sequence: 2, stopType: 'INTERMEDIATE' },
      { routeId: route1.id, locationId: kisumu.id, sequence: 3, stopType: 'DESTINATION' },
    ],
  });
  const routeReturn = await prisma.route.create({
    data: {
      companyId: company2.id,
      originLocationId: kisumu.id,
      destinationLocationId: nairobi.id,
      name: 'Kisumu - Eldoret - Nairobi',
      status: 'APPROVED',
      segmentSalesEnabled: true,
    },
  });
  await prisma.routeStop.createMany({
    data: [
      { routeId: routeReturn.id, locationId: kisumu.id, sequence: 1, stopType: 'ORIGIN' },
      { routeId: routeReturn.id, locationId: eldoret.id, sequence: 2, stopType: 'INTERMEDIATE' },
      { routeId: routeReturn.id, locationId: nairobi.id, sequence: 3, stopType: 'DESTINATION' },
    ],
  });
  const routeDisabled = await prisma.route.create({
    data: {
      companyId: company1.id,
      originLocationId: nairobi.id,
      destinationLocationId: kisumu.id,
      name: 'No segment sales route',
      status: 'APPROVED',
      segmentSalesEnabled: false,
    },
  });
  await prisma.routeStop.createMany({
    data: [
      { routeId: routeDisabled.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
      { routeId: routeDisabled.id, locationId: eldoret.id, sequence: 2, stopType: 'INTERMEDIATE' },
      { routeId: routeDisabled.id, locationId: kisumu.id, sequence: 3, stopType: 'DESTINATION' },
    ],
  });
  const routeCompanyDraft = await prisma.route.create({
    data: {
      companyId: companyDraft.id,
      originLocationId: nairobi.id,
      destinationLocationId: kisumu.id,
      name: 'Draft operator route',
      status: 'APPROVED',
      segmentSalesEnabled: true,
    },
  });
  await prisma.routeStop.createMany({
    data: [
      { routeId: routeCompanyDraft.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
      {
        routeId: routeCompanyDraft.id,
        locationId: kisumu.id,
        sequence: 2,
        stopType: 'DESTINATION',
      },
    ],
  });

  const makeFare = (companyId: string, routeId: string, from: string, to: string, amount: number) =>
    prisma.fare.create({
      data: {
        companyId,
        routeId,
        originLocationId: from,
        destinationLocationId: to,
        amount,
        currency: 'KES',
        status: 'APPROVED',
      },
    });
  const fareFull = await makeFare(company1.id, route1.id, nairobi.id, kisumu.id, 1500);
  const fareFirst = await makeFare(company1.id, route1.id, nairobi.id, eldoret.id, 600);
  const fareSecond = await makeFare(company1.id, route1.id, eldoret.id, kisumu.id, 700);
  await makeFare(company2.id, routeReturn.id, kisumu.id, nairobi.id, 1600);
  await makeFare(company1.id, routeDisabled.id, nairobi.id, kisumu.id, 1500);
  await makeFare(companyDraft.id, routeCompanyDraft.id, nairobi.id, kisumu.id, 900);

  const tripStops = async (tripId: string, routeId: string) => {
    const stops = await prisma.routeStop.findMany({
      where: { routeId },
      orderBy: { sequence: 'asc' },
    });
    await prisma.tripStop.createMany({
      data: stops.map((s) => ({ tripId, locationId: s.locationId, sequence: s.sequence })),
    });
  };
  const makeTrip = async (data: {
    companyId: string;
    routeId: string;
    vehicleId: string;
    seatLayoutId: string;
    departureAt: string;
    status?: 'DRAFT' | 'PUBLISHED';
  }) => {
    const trip = await prisma.trip.create({
      data: {
        companyId: data.companyId,
        routeId: data.routeId,
        vehicleId: data.vehicleId,
        seatLayoutId: data.seatLayoutId,
        departureAt: new Date(data.departureAt),
        status: data.status ?? 'PUBLISHED',
      },
    });
    await tripStops(trip.id, data.routeId);
    return trip;
  };

  const trip1 = await makeTrip({
    companyId: company1.id,
    routeId: route1.id,
    vehicleId: v1.id,
    seatLayoutId: layout1.id,
    departureAt: '2027-01-15T08:00:00.000Z',
  });
  const trip2 = await makeTrip({
    companyId: company1.id,
    routeId: route1.id,
    vehicleId: v2.id,
    seatLayoutId: layout1.id,
    departureAt: '2027-01-15T12:00:00.000Z',
  });
  const tripReturn = await makeTrip({
    companyId: company2.id,
    routeId: routeReturn.id,
    vehicleId: v3.id,
    seatLayoutId: layout2.id,
    departureAt: '2027-01-20T08:00:00.000Z',
  });
  const tripDisabled = await makeTrip({
    companyId: company1.id,
    routeId: routeDisabled.id,
    vehicleId: v4.id,
    seatLayoutId: layout1.id,
    departureAt: '2027-01-16T08:00:00.000Z',
  });
  const tripDraft = await makeTrip({
    companyId: company1.id,
    routeId: route1.id,
    vehicleId: vDraft.id,
    seatLayoutId: layout1.id,
    departureAt: '2027-01-15T09:00:00.000Z',
    status: 'DRAFT',
  });
  const tripCompanyDraft = await makeTrip({
    companyId: companyDraft.id,
    routeId: routeCompanyDraft.id,
    vehicleId: vCompanyDraft.id,
    seatLayoutId: layoutDraft.id,
    departureAt: '2027-01-15T10:00:00.000Z',
  });

  return {
    loc,
    users: { A: userA, B: userB, C: userC, D: userD, E: userE },
    tokens,
    company1,
    company2,
    layout1,
    layout2,
    route1,
    routeReturn,
    routeDisabled,
    trip1,
    trip2,
    tripReturn,
    tripDisabled,
    tripDraft,
    tripCompanyDraft,
    fareFull,
    fareFirst,
    fareSecond,
    locations: { nairobi, eldoret, kisumu },
  };
}

function oneLegPayload(
  f: Fixtures,
  overrides: Partial<{
    tripId: string;
    boardingLocationId: string;
    alightingLocationId: string;
    seatIds: string[];
    passengers: Array<{ fullName: string; phone?: string }>;
    idempotencyKey: string;
  }> = {},
) {
  return {
    idempotencyKey: overrides.idempotencyKey ?? crypto.randomUUID(),
    passengers: overrides.passengers ?? [{ fullName: 'Passenger One' }],
    legs: [
      {
        tripId: overrides.tripId ?? f.trip1.id,
        boardingLocationId: overrides.boardingLocationId ?? f.locations.nairobi.id,
        alightingLocationId: overrides.alightingLocationId ?? f.locations.kisumu.id,
        seatIds: overrides.seatIds ?? ['s1'],
      },
    ],
  };
}

describe('Phase 4 — booking and inventory engine', () => {
  let fixtures: Fixtures;
  let server: http.Server;
  let baseUrl: string;

  const api = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
  ): Promise<{ status: number; body: any }> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const parsed = await res.json().catch(() => ({}));
    return { status: res.status, body: parsed };
  };

  beforeAll(async () => {
    fixtures = await createFixtures();
    const app = createApp({
      logger: silentLogger,
      authSecret: TEST_AUTH_SECRET,
      otpProvider: new MockOtpProvider(),
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Server did not bind a TCP port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await prisma.bookingLink.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.booking.deleteMany();
  });

  beforeEach(async () => {
    await prisma.bookingLink.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.systemConfiguration.deleteMany({
      where: { key: { in: ['booking.holdDurationSeconds', 'booking.maxActiveHoldsPerUser'] } },
    });
  });

  it('searches approved published trips with server fare and available seats only', async () => {
    const res = await api(
      'GET',
      `/search?originLocationId=${fixtures.locations.nairobi.id}&destinationLocationId=${fixtures.locations.kisumu.id}&date=2027-01-15&passengers=1`,
    );
    expect(res.status).toBe(200);
    const ids = res.body.data.map((item: any) => item.tripId);
    expect(ids).toContain(fixtures.trip1.id);
    expect(ids).toContain(fixtures.trip2.id);
    expect(ids).not.toContain(fixtures.tripDraft.id);
    expect(ids).not.toContain(fixtures.tripCompanyDraft.id);
    const result = res.body.data.find((item: any) => item.tripId === fixtures.trip1.id);
    expect(result.fare.amount).toBe('1500');
    expect(result.fare.currency).toBe('KES');
    expect(result.availableSeats).toBe(6);
    expect(result.totalSeats).toBe(6);
  });

  it('uses server price, saves immutable snapshot, and ignores client price', async () => {
    const payload = { ...oneLegPayload(fixtures, { seatIds: ['s1'] }), price: 1, totalAmount: 1 };
    const created = await api('POST', '/bookings', fixtures.tokens.A, payload);
    expect(created.status).toBe(201);
    const booking = created.body.data.booking;
    expect(booking.status).toBe('PENDING_PAYMENT');
    expect(booking.totalAmount).toBe('1500');
    expect(booking.legs[0].operatorFare).toBe('1500');
    expect(booking.legs[0].fareSnapshot.operatorFare).toBe('1500');
    expect(booking.legs[0].fareSnapshot.fareId).toBe(fixtures.fareFull.id);
    expect(booking.legs[0].fareSnapshot.policyVersion).toBe('phase4-v1');
    expect(booking.legs[0].fareSnapshot.capturedAt).toBeTruthy();
    expect(booking.legs[0].status).toBe('PENDING_PAYMENT');
    expect(booking.confirmedAt).toBeUndefined();
    expect(booking.paid).toBeUndefined();

    // A later fare edit must not change the saved snapshot.
    await prisma.fare.update({ where: { id: fixtures.fareFull.id }, data: { amount: 9999 } });
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.tokens.A);
    expect(detail.status).toBe(200);
    expect(detail.body.data.totalAmount).toBe('1500');
    expect(detail.body.data.legs[0].fareSnapshot.operatorFare).toBe('1500');
    expect(detail.body.data.status).toBe('PENDING_PAYMENT');
    await prisma.fare.update({ where: { id: fixtures.fareFull.id }, data: { amount: 1500 } });
  });

  it('allows two parallel overlapping requests for the same seat: exactly one succeeds', async () => {
    const [a, b] = await Promise.all([
      api('POST', '/bookings', fixtures.tokens.A, oneLegPayload(fixtures, { seatIds: ['s1'] })),
      api('POST', '/bookings', fixtures.tokens.B, oneLegPayload(fixtures, { seatIds: ['s1'] })),
    ]);
    const statuses = [a.status, b.status].sort((x, y) => x - y);
    expect(statuses).toEqual([201, 409]);
    const failed = a.status === 409 ? a : b;
    expect(failed.body.error.message).toMatch(/no longer available/i);
    const active = await prisma.seatAllocation.count({
      where: { tripId: fixtures.trip1.id, seatId: 's1', status: 'HELD' },
    });
    expect(active).toBe(1);
    const bookingCount = await prisma.booking.count();
    expect(bookingCount).toBe(1);
  });

  it('allows same seat resale on adjacent non-overlapping segments when segment sales are enabled', async () => {
    const first = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, {
        boardingLocationId: fixtures.locations.nairobi.id,
        alightingLocationId: fixtures.locations.eldoret.id,
        seatIds: ['s1'],
      }),
    );
    expect(first.status).toBe(201);
    expect(first.body.data.booking.totalAmount).toBe('600');

    const second = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, {
        boardingLocationId: fixtures.locations.eldoret.id,
        alightingLocationId: fixtures.locations.kisumu.id,
        seatIds: ['s1'],
      }),
    );
    expect(second.status).toBe(201);
    expect(second.body.data.booking.totalAmount).toBe('700');

    const overlaps = await prisma.seatAllocation.findMany({
      where: { tripId: fixtures.trip1.id, seatId: 's1' },
      orderBy: { rangeStart: 'asc' },
    });
    expect(overlaps.map((a) => [a.rangeStart, a.rangeEnd])).toEqual([
      [1, 2],
      [2, 3],
    ]);

    const overlapAttempt = await api(
      'POST',
      '/bookings',
      fixtures.tokens.C,
      oneLegPayload(fixtures, {
        boardingLocationId: fixtures.locations.nairobi.id,
        alightingLocationId: fixtures.locations.kisumu.id,
        seatIds: ['s1'],
      }),
    );
    expect(overlapAttempt.status).toBe(409);
  });

  it('enforces segment sales disabled: only origin to destination, blocking the whole trip', async () => {
    const blockedSegment = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, {
        tripId: fixtures.tripDisabled.id,
        boardingLocationId: fixtures.locations.nairobi.id,
        alightingLocationId: fixtures.locations.eldoret.id,
        seatIds: ['s2'],
      }),
    );
    expect(blockedSegment.status).toBe(422);
    expect(blockedSegment.body.error.message).toMatch(/whole-trip/i);

    const first = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { tripId: fixtures.tripDisabled.id, seatIds: ['s2'] }),
    );
    expect(first.status).toBe(201);
    const alloc = await prisma.seatAllocation.findFirstOrThrow({
      where: { tripId: fixtures.tripDisabled.id, seatId: 's2' },
    });
    expect([alloc.rangeStart, alloc.rangeEnd]).toEqual([1, 3]);

    const second = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, { tripId: fixtures.tripDisabled.id, seatIds: ['s2'] }),
    );
    expect(second.status).toBe(409);
  });

  it('blocks checkout when no exact approved fare applies', async () => {
    const res = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, {
        boardingLocationId: fixtures.locations.eldoret.id,
        alightingLocationId: fixtures.locations.nairobi.id,
        seatIds: ['s3'],
      }),
    );
    expect([400, 422]).toContain(res.status);
    // Reverse stop order on this route is invalid.
    expect(res.body.error).toBeTruthy();

    // Remove all approved fares for a valid segment; search and availability block.
    const original = await prisma.fare.findUniqueOrThrow({ where: { id: fixtures.fareFull.id } });
    await prisma.fare.update({ where: { id: fixtures.fareFull.id }, data: { status: 'DRAFT' } });
    const search = await api(
      'GET',
      `/search?originLocationId=${fixtures.locations.nairobi.id}&destinationLocationId=${fixtures.locations.kisumu.id}&date=2027-01-15&passengers=1`,
    );
    expect(search.body.data.some((item: any) => item.tripId === fixtures.trip1.id)).toBe(false);
    const availability = await api(
      'GET',
      `/trips/${fixtures.trip1.id}/availability?boardingLocationId=${fixtures.locations.nairobi.id}&alightingLocationId=${fixtures.locations.kisumu.id}`,
    );
    expect(availability.status).toBe(422);
    expect(availability.body.error.message).toMatch(/no approved fare/i);
    await prisma.fare.update({
      where: { id: fixtures.fareFull.id },
      data: { status: original.status },
    });
  });

  it('expired holds release the seat and expire the booking', async () => {
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { seatIds: ['s3'] }),
    );
    expect(created.status).toBe(201);
    const bookingId = created.body.data.booking.id;
    const past = new Date(Date.now() - 1000);
    await prisma.booking.update({ where: { id: bookingId }, data: { holdExpiresAt: past } });
    await prisma.seatAllocation.updateMany({ where: { bookingId }, data: { expiresAt: past } });

    const availabilityBefore = await api(
      'GET',
      `/trips/${fixtures.trip1.id}/availability?boardingLocationId=${fixtures.locations.nairobi.id}&alightingLocationId=${fixtures.locations.kisumu.id}`,
    );
    expect(availabilityBefore.body.data.occupiedSeatIds).not.toContain('s3');

    const next = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, { seatIds: ['s3'] }),
    );
    expect(next.status).toBe(201);

    const oldBooking = await api('GET', `/bookings/${bookingId}`, fixtures.tokens.A);
    expect(oldBooking.body.data.status).toBe('EXPIRED');
    const oldAlloc = await prisma.seatAllocation.findFirstOrThrow({
      where: { bookingId, seatId: 's3' },
    });
    expect(oldAlloc.status).toBe('EXPIRED');
  });

  it('database exclusion constraint rejects overlapping active allocations directly', async () => {
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { seatIds: ['s4'] }),
    );
    expect(created.status).toBe(201);
    const booking = await prisma.booking.findUniqueOrThrow({
      where: { id: created.body.data.booking.id },
      include: { legs: true },
    });
    const leg = booking.legs[0]!;
    // Bypass application checks and insert an overlapping HELD row directly.
    await expect(
      prisma.seatAllocation.create({
        data: {
          bookingId: booking.id,
          bookingLegId: leg.id,
          tripId: fixtures.trip1.id,
          seatLayoutId: fixtures.layout1.id,
          seatId: 's4',
          seatLabel: '2B',
          boardingSequence: 1,
          alightingSequence: 3,
          rangeStart: 1,
          rangeEnd: 3,
          status: 'HELD',
          expiresAt: new Date(Date.now() + 600_000),
        },
      }),
    ).rejects.toThrow(/seat_allocations_no_active_overlap|exclusion|23P01/i);
  });

  it('double-click and retry with the same idempotency key create one booking and do not extend the hold', async () => {
    const payload = oneLegPayload(fixtures, { seatIds: ['s5'] });
    const [first, second] = await Promise.all([
      api('POST', '/bookings', fixtures.tokens.A, payload),
      api('POST', '/bookings', fixtures.tokens.A, payload),
    ]);
    expect([first.status, second.status].sort((a, b) => a - b)).toEqual([200, 201]);
    expect(first.body.data.booking.id).toBe(second.body.data.booking.id);
    expect(await prisma.booking.count()).toBe(1);
    const holdExpiresAt = first.body.data.booking.holdExpiresAt;

    const third = await api('POST', '/bookings', fixtures.tokens.A, payload);
    expect(third.status).toBe(200);
    expect(third.body.data.booking.holdExpiresAt).toBe(holdExpiresAt);
    expect(await prisma.booking.count()).toBe(1);
    expect(await prisma.seatAllocation.count({ where: { status: 'HELD' } })).toBe(1);
  });

  it('limits active holds per user (configurable, default 2 bookings)', async () => {
    const one = await api(
      'POST',
      '/bookings',
      fixtures.tokens.limitUser,
      oneLegPayload(fixtures, { seatIds: ['s1'] }),
    );
    const two = await api(
      'POST',
      '/bookings',
      fixtures.tokens.limitUser,
      oneLegPayload(fixtures, { seatIds: ['s2'] }),
    );
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    const three = await api(
      'POST',
      '/bookings',
      fixtures.tokens.limitUser,
      oneLegPayload(fixtures, { seatIds: ['s3'] }),
    );
    expect(three.status).toBe(429);
    expect(three.body.error.message).toMatch(/at most 2 active bookings/i);

    await prisma.systemConfiguration.upsert({
      where: { key: 'booking.maxActiveHoldsPerUser' },
      update: { value: { value: 3 } },
      create: { key: 'booking.maxActiveHoldsPerUser', value: { value: 3 } },
    });
    const four = await api(
      'POST',
      '/bookings',
      fixtures.tokens.limitUser,
      oneLegPayload(fixtures, { seatIds: ['s3'] }),
    );
    expect(four.status).toBe(201);
  });

  it('makes hold duration configurable and defaults to 10 minutes', async () => {
    const before = Date.now();
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { seatIds: ['s1'] }),
    );
    const expires = new Date(created.body.data.booking.holdExpiresAt).getTime();
    expect(expires - before).toBeGreaterThan(590_000);
    expect(expires - before).toBeLessThan(620_000);

    await prisma.systemConfiguration.upsert({
      where: { key: 'booking.holdDurationSeconds' },
      update: { value: { value: 120 } },
      create: { key: 'booking.holdDurationSeconds', value: { value: 120 } },
    });
    const shortRes = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, { seatIds: ['s2'] }),
    );
    const shortExpires = new Date(shortRes.body.data.booking.holdExpiresAt).getTime();
    expect(shortExpires - Date.now()).toBeLessThanOrEqual(121_000);
    expect(shortExpires - Date.now()).toBeGreaterThan(100_000);
  });

  it('changing seats keeps the original hold expiry, releases the old seat, and rolls back on conflict', async () => {
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.changeUser,
      oneLegPayload(fixtures, { seatIds: ['s1'] }),
    );
    expect(created.status).toBe(201);
    const booking = created.body.data.booking;
    const originalExpiry = booking.holdExpiresAt;
    const allocation = booking.legs[0].allocations[0];
    expect(allocation.seatId).toBe('s1');

    const changed = await api(
      'PATCH',
      `/bookings/${booking.id}/seats`,
      fixtures.tokens.changeUser,
      {
        changes: [{ allocationId: allocation.id, seatId: 's2' }],
      },
    );
    expect(changed.status).toBe(200);
    expect(changed.body.data.holdExpiresAt).toBe(originalExpiry);
    expect(changed.body.data.legs[0].allocations[0].seatId).toBe('s2');
    expect(changed.body.data.legs[0].allocations[0].expiresAt).toBe(originalExpiry);

    // Old seat is now available to another user.
    const oldSeat = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, { seatIds: ['s1'] }),
    );
    expect(oldSeat.status).toBe(201);

    // Try to change to an occupied seat: it must fail and keep s2 held.
    const conflict = await api(
      'PATCH',
      `/bookings/${booking.id}/seats`,
      fixtures.tokens.changeUser,
      {
        changes: [{ allocationId: changed.body.data.legs[0].allocations[0].id, seatId: 's1' }],
      },
    );
    expect(conflict.status).toBe(409);
    const still = await api('GET', `/bookings/${booking.id}`, fixtures.tokens.changeUser);
    expect(still.body.data.legs[0].allocations[0].seatId).toBe('s2');
    expect(still.body.data.holdExpiresAt).toBe(originalExpiry);
  });

  it('changing seats twice releases each old seat and keeps the same hold', async () => {
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.changeUser,
      oneLegPayload(fixtures, { seatIds: ['s1'] }),
    );
    expect(created.status).toBe(201);
    const booking = created.body.data.booking;
    const originalExpiry = booking.holdExpiresAt;
    const firstAllocation = booking.legs[0].allocations[0];
    expect(firstAllocation.seatId).toBe('s1');

    const firstChange = await api(
      'PATCH',
      `/bookings/${booking.id}/seats`,
      fixtures.tokens.changeUser,
      {
        changes: [{ allocationId: firstAllocation.id, seatId: 's2' }],
      },
    );
    expect(firstChange.status).toBe(200);
    expect(firstChange.body.data.holdExpiresAt).toBe(originalExpiry);
    const secondAllocation = firstChange.body.data.legs[0].allocations[0];
    expect(secondAllocation.seatId).toBe('s2');

    const secondChange = await api(
      'PATCH',
      `/bookings/${booking.id}/seats`,
      fixtures.tokens.changeUser,
      {
        changes: [{ allocationId: secondAllocation.id, seatId: 's3' }],
      },
    );
    expect(secondChange.status).toBe(200);
    expect(secondChange.body.data.holdExpiresAt).toBe(originalExpiry);
    expect(secondChange.body.data.legs[0].allocations[0].seatId).toBe('s3');

    const still = await api('GET', `/bookings/${booking.id}`, fixtures.tokens.changeUser);
    expect(still.body.data.legs[0].allocations[0].seatId).toBe('s3');
    expect(still.body.data.holdExpiresAt).toBe(originalExpiry);

    const releasedSeat1 = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, { seatIds: ['s1'] }),
    );
    expect(releasedSeat1.status).toBe(201);
    const releasedSeat2 = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, { seatIds: ['s2'] }),
    );
    expect(releasedSeat2.status).toBe(201);
  });

  it('multiple seats are all-or-nothing: if one seat fails, nothing stays held', async () => {
    const holder = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { seatIds: ['s2'] }),
    );
    expect(holder.status).toBe(201);
    const before = await prisma.booking.count();
    const failed = await api(
      'POST',
      '/bookings',
      fixtures.tokens.allOrNothingUser,
      oneLegPayload(fixtures, {
        seatIds: ['s3', 's2'],
        passengers: [{ fullName: 'One' }, { fullName: 'Two' }],
      }),
    );
    expect(failed.status).toBe(409);
    expect(await prisma.booking.count()).toBe(before);
    const s3 = await prisma.seatAllocation.count({
      where: { tripId: fixtures.trip1.id, seatId: 's3', status: 'HELD' },
    });
    expect(s3).toBe(0);
  });

  it('connections are one booking with multiple legs, and all-or-nothing across legs', async () => {
    const holder = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { seatIds: ['s2'] }),
    );
    expect(holder.status).toBe(201);
    const holderSecondTrip = await api(
      'POST',
      '/bookings',
      fixtures.tokens.B,
      oneLegPayload(fixtures, {
        tripId: fixtures.trip2.id,
        boardingLocationId: fixtures.locations.eldoret.id,
        alightingLocationId: fixtures.locations.kisumu.id,
        seatIds: ['s2'],
      }),
    );
    expect(holderSecondTrip.status).toBe(201);
    const before = await prisma.booking.count();

    const blocked = await api('POST', '/bookings', fixtures.tokens.allOrNothingUser, {
      idempotencyKey: crypto.randomUUID(),
      passengers: [{ fullName: 'Connecting Passenger' }],
      legs: [
        {
          tripId: fixtures.trip1.id,
          boardingLocationId: fixtures.locations.nairobi.id,
          alightingLocationId: fixtures.locations.eldoret.id,
          seatIds: ['s1'],
        },
        {
          tripId: fixtures.trip2.id,
          boardingLocationId: fixtures.locations.eldoret.id,
          alightingLocationId: fixtures.locations.kisumu.id,
          seatIds: ['s2'],
        },
      ],
    });
    expect(blocked.status).toBe(409);
    expect(await prisma.booking.count()).toBe(before);
    const s1 = await prisma.seatAllocation.count({
      where: { tripId: fixtures.trip1.id, seatId: 's1', status: 'HELD' },
    });
    expect(s1).toBe(0);

    const success = await api('POST', '/bookings', fixtures.tokens.allOrNothingUser, {
      idempotencyKey: crypto.randomUUID(),
      passengers: [{ fullName: 'Connecting Passenger' }],
      legs: [
        {
          tripId: fixtures.trip1.id,
          boardingLocationId: fixtures.locations.nairobi.id,
          alightingLocationId: fixtures.locations.eldoret.id,
          seatIds: ['s1'],
        },
        {
          tripId: fixtures.trip2.id,
          boardingLocationId: fixtures.locations.eldoret.id,
          alightingLocationId: fixtures.locations.kisumu.id,
          seatIds: ['s3'],
        },
      ],
    });
    expect(success.status).toBe(201);
    expect(success.body.data.booking.legs).toHaveLength(2);
    expect(success.body.data.booking.status).toBe('PENDING_PAYMENT');
    expect(success.body.data.booking.legs[0].fareSnapshot.operatorFare).toBe('600');
    expect(success.body.data.booking.legs[1].fareSnapshot.operatorFare).toBe('700');
    expect(success.body.data.booking.totalAmount).toBe('1300');
  });

  it('return journeys are two linked bookings on the same (Maralink) company, all-or-nothing', async () => {
    const holder = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, {
        tripId: fixtures.tripReturn.id,
        boardingLocationId: fixtures.locations.kisumu.id,
        alightingLocationId: fixtures.locations.nairobi.id,
        seatIds: ['s2'],
      }),
    );
    expect(holder.status).toBe(201);
    const before = await prisma.booking.count();

    const blocked = await api('POST', '/bookings', fixtures.tokens.returnUser, {
      ...oneLegPayload(fixtures, { tripId: fixtures.trip1.id, seatIds: ['s1'] }),
      returnLegs: [
        {
          tripId: fixtures.tripReturn.id,
          boardingLocationId: fixtures.locations.kisumu.id,
          alightingLocationId: fixtures.locations.nairobi.id,
          seatIds: ['s2'],
        },
      ],
    });
    expect(blocked.status).toBe(409);
    expect(await prisma.booking.count()).toBe(before);
    const outboundHeld = await prisma.seatAllocation.count({
      where: { tripId: fixtures.trip1.id, seatId: 's1', status: 'HELD' },
    });
    expect(outboundHeld).toBe(0);

    const success = await api('POST', '/bookings', fixtures.tokens.returnUser, {
      ...oneLegPayload(fixtures, { tripId: fixtures.trip1.id, seatIds: ['s1'] }),
      returnLegs: [
        {
          tripId: fixtures.tripReturn.id,
          boardingLocationId: fixtures.locations.kisumu.id,
          alightingLocationId: fixtures.locations.nairobi.id,
          seatIds: ['s3'],
        },
      ],
    });
    expect(success.status).toBe(201);
    const primary = success.body.data.booking;
    expect(primary.status).toBe('PENDING_PAYMENT');
    expect(primary.legs).toHaveLength(1);
    expect(primary.legs[0].companyId).toBe(fixtures.company1.id);
    expect(primary.legs[0].fareSnapshot.operatorFare).toBe('1500');
    expect(primary.linkedBookings).toHaveLength(1);
    expect(primary.linkedBookings[0].status).toBe('PENDING_PAYMENT');
    expect(primary.linkedBookings[0].legs[0].companyId).toBe(fixtures.company2.id);
    expect(primary.linkedBookings[0].legs[0].fareSnapshot.operatorFare).toBe('1600');
    expect(await prisma.bookingLink.count()).toBe(1);
    const confirmed = await prisma.booking.count({ where: { status: 'CONFIRMED' } });
    expect(confirmed).toBe(0);
  });

  it('users cannot see or change other users bookings', async () => {
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { seatIds: ['s4'] }),
    );
    expect(created.status).toBe(201);
    const bookingId = created.body.data.booking.id;
    const allocationId = created.body.data.booking.legs[0].allocations[0].id;

    const otherGet = await api('GET', `/bookings/${bookingId}`, fixtures.tokens.B);
    expect(otherGet.status).toBe(404);
    const listB = await api('GET', '/bookings', fixtures.tokens.B);
    expect(listB.body.data.some((b: any) => b.id === bookingId)).toBe(false);
    const listA = await api('GET', '/bookings', fixtures.tokens.A);
    expect(listA.body.data.some((b: any) => b.id === bookingId)).toBe(true);
    const otherChange = await api('PATCH', `/bookings/${bookingId}/seats`, fixtures.tokens.B, {
      changes: [{ allocationId, seatId: 's5' }],
    });
    expect(otherChange.status).toBe(404);

    const unauth = await api('GET', `/bookings/${bookingId}`);
    expect(unauth.status).toBe(401);
  });

  it('rejects booking on unpublished trip or hidden/non-Maralink company trip', async () => {
    const draft = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, { tripId: fixtures.tripDraft.id, seatIds: ['s5'] }),
    );
    expect(draft.status).toBe(422);
    const hiddenCompanyTrip = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, {
        tripId: fixtures.tripCompanyDraft.id,
        boardingLocationId: fixtures.locations.nairobi.id,
        alightingLocationId: fixtures.locations.kisumu.id,
        seatIds: ['s5'],
      }),
    );
    // Single-company mode: non-Maralink company trip is hidden/not found.
    expect(hiddenCompanyTrip.status).toBe(404);
  });

  it('availability endpoint returns occupied seats for chosen segment and rejects invalid stops', async () => {
    const created = await api(
      'POST',
      '/bookings',
      fixtures.tokens.A,
      oneLegPayload(fixtures, {
        boardingLocationId: fixtures.locations.nairobi.id,
        alightingLocationId: fixtures.locations.eldoret.id,
        seatIds: ['s1'],
      }),
    );
    expect(created.status).toBe(201);
    const avail = await api(
      'GET',
      `/trips/${fixtures.trip1.id}/availability?boardingLocationId=${fixtures.locations.nairobi.id}&alightingLocationId=${fixtures.locations.kisumu.id}`,
    );
    expect(avail.status).toBe(200);
    expect(avail.body.data.occupiedSeatIds).toContain('s1');
    expect(avail.body.data.fare.amount).toBe('1500');
    expect(avail.body.data.holdDurationSeconds).toBe(600);

    const invalid = await api(
      'GET',
      `/trips/${fixtures.trip1.id}/availability?boardingLocationId=${fixtures.locations.kisumu.id}&alightingLocationId=${fixtures.locations.nairobi.id}`,
    );
    expect(invalid.status).toBe(400);
  });
});
