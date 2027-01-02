/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createTestPrisma } from '../../server/tests/test-database';

const OUTBOUND_PHONE = '+254788000001';
const RETURN_PHONE = '+254788000002';
const CONNECTION_PHONE = '+254788000003';
const CONFLICT_PHONE = '+254788000004';
const OTHER_PHONE = '+254788000005';
const EXPIRY_PHONE = '+254788000006';
const PRIVACY_OWNER_PHONE = '+254788000007';
const PRIVACY_OTHER_PHONE = '+254788000008';
const DESIGN_PHONE = '+254788000009';
const SEGMENT_PHONE = '+254788000010';
const MARKER_PHONE = '+254788000099';
const ORIENTATION_PHONE = '+254788000011';
const base = new Date();
base.setUTCDate(base.getUTCDate() + 5);
base.setUTCHours(0, 0, 0, 0);
const SEARCH_DATE = base.toISOString().slice(0, 10);
const ret = new Date(base);
ret.setUTCDate(ret.getUTCDate() + 2);
const RETURN_DATE = ret.toISOString().slice(0, 10);
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');

async function devCode(request: APIRequestContext, phone: string): Promise<string> {
  let code: string | null = null;
  await expect
    .poll(
      async () => {
        const res = await request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
        const body = await res.json();
        code = body?.data?.code ?? null;
        return code;
      },
      { timeout: 10000 },
    )
    .toBeTruthy();
  return code as unknown as string;
}

async function apiLogin(
  request: APIRequestContext,
  phone: string,
): Promise<{ token: string; userId: string }> {
  const req = await request.post('/api/v1/auth/otp/request', { data: { phone } });
  expect(req.ok()).toBeTruthy();
  const code = await devCode(request, phone);
  const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  expect(login.ok()).toBeTruthy();
  const body = await login.json();
  return { token: body.data.accessToken, userId: body.data.user.id };
}

async function loginWithPhone(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  await page.getByRole('button', { name: 'Request OTP' }).click();
  await expect(page.getByText('Enter the code sent to')).toBeVisible();
  const code = await devCode(page.request, phone);
  await page.getByPlaceholder('OTP code').fill(code);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).not.toHaveURL(/\/login\$/);
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

async function bookFromApi(
  request: APIRequestContext,
  token: string,
  payload: any,
): Promise<{ status: number; body: any }> {
  const res = await request.post('/api/v1/bookings', {
    headers: { Authorization: `Bearer ${token}` },
    data: payload,
  });
  return { status: res.status(), body: await res.json().catch(() => ({})) };
}

function oneLeg(
  fixtures: any,
  overrides: Partial<{
    tripId: string;
    boardingLocationId: string;
    alightingLocationId: string;
    seatIds: string[];
    passengers: Array<{ fullName: string }>;
    returnLegs: any[];
  }> = {},
) {
  const payload: any = {
    idempotencyKey: crypto.randomUUID(),
    passengers: overrides.passengers ?? [{ fullName: 'Browser Passenger' }],
    legs: [
      {
        tripId: overrides.tripId ?? fixtures.tripOutbound.id,
        boardingLocationId: overrides.boardingLocationId ?? fixtures.nairobi.id,
        alightingLocationId: overrides.alightingLocationId ?? fixtures.kisumu.id,
        seatIds: overrides.seatIds ?? ['s2'],
      },
    ],
  };
  if (overrides.returnLegs) payload.returnLegs = overrides.returnLegs;
  return payload;
}

test.describe('Phase 4 passenger booking and seat map', () => {
  let fixtures: any;
  let markerToken = '';
  let prisma: ReturnType<typeof createTestPrisma>;

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    prisma = createTestPrisma();
    await prisma.bookingLink.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.booking.deleteMany();
    // Remove fixtures from earlier runs so repeated runs cannot duplicate search results.
    await prisma.company.deleteMany({ where: { name: { startsWith: 'Phase4 E2E ' } } });

    const locations = await prisma.location.findMany();
    const loc = (name: string) => {
      const found = locations.find((l) => l.name === name);
      if (!found) throw new Error(`Missing location ${name}`);
      return found;
    };
    const nairobi = loc('Nairobi');
    const eldoret = loc('Eldoret');
    const kisumu = loc('Kisumu');

    let outboundCompany = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!outboundCompany) outboundCompany = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
    else outboundCompany = await prisma.company.update({ where: { id: outboundCompany.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
    const returnCompany = outboundCompany; // single-company mode

    const seats = [
      { id: 's1', label: '1A' },
      { id: 's2', label: '1B' },
      { id: 's3', label: '2A' },
      { id: 's4', label: '2B' },
      { id: 's5', label: '3A' },
      { id: 's6', label: '3B' },
      { id: 's7', label: '4A' },
      { id: 's8', label: '4B' },
      { id: 'driver', label: 'Driver', kind: 'DRIVER' },
      { id: 'crew', label: 'Crew', kind: 'CREW' },
    ];
    let outboundLayout = await prisma.seatLayout.findFirst({ where: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach' } });
    if (!outboundLayout) outboundLayout = await prisma.seatLayout.create({ data: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach', capacity: 8, layout: { seats } } });
    let returnLayout = await prisma.seatLayout.findFirst({ where: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach' } });
    if (!returnLayout) returnLayout = await prisma.seatLayout.create({ data: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach', capacity: 8, layout: { seats } } });
    let outboundVehicle = await prisma.vehicle.findFirst({ where: { companyId: outboundCompany.id, registrationNumber: 'P4E-001' } });
    if (!outboundVehicle) outboundVehicle = await prisma.vehicle.create({ data: { companyId: outboundCompany.id, registrationNumber: 'P4E-001', capacity: 8, status: 'ACTIVE' } });
    let returnVehicle = await prisma.vehicle.findFirst({ where: { companyId: returnCompany.id, registrationNumber: 'P4E-002' } });
    if (!returnVehicle) returnVehicle = await prisma.vehicle.create({ data: { companyId: returnCompany.id, registrationNumber: 'P4E-002', capacity: 8, status: 'ACTIVE' } });

    const outboundRoute = await prisma.route.create({
      data: {
        companyId: outboundCompany.id,
        originLocationId: nairobi.id,
        destinationLocationId: kisumu.id,
        name: 'Phase4 E2E Nairobi - Eldoret - Kisumu',
        status: 'APPROVED',
        segmentSalesEnabled: true,
      },
    });
    await prisma.routeStop.createMany({
      data: [
        { routeId: outboundRoute.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
        {
          routeId: outboundRoute.id,
          locationId: eldoret.id,
          sequence: 2,
          stopType: 'INTERMEDIATE',
        },
        { routeId: outboundRoute.id, locationId: kisumu.id, sequence: 3, stopType: 'DESTINATION' },
      ],
    });
    const returnRoute = await prisma.route.create({
      data: {
        companyId: returnCompany.id,
        originLocationId: kisumu.id,
        destinationLocationId: nairobi.id,
        name: 'Phase4 E2E Kisumu - Eldoret - Nairobi',
        status: 'APPROVED',
        segmentSalesEnabled: true,
      },
    });
    await prisma.routeStop.createMany({
      data: [
        { routeId: returnRoute.id, locationId: kisumu.id, sequence: 1, stopType: 'ORIGIN' },
        { routeId: returnRoute.id, locationId: eldoret.id, sequence: 2, stopType: 'INTERMEDIATE' },
        { routeId: returnRoute.id, locationId: nairobi.id, sequence: 3, stopType: 'DESTINATION' },
      ],
    });

    const makeFare = (
      companyId: string,
      routeId: string,
      from: string,
      to: string,
      amount: number,
    ) =>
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
    await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, kisumu.id, 1500);
    await makeFare(outboundCompany.id, outboundRoute.id, nairobi.id, eldoret.id, 600);
    await makeFare(outboundCompany.id, outboundRoute.id, eldoret.id, kisumu.id, 700);
    await makeFare(returnCompany.id, returnRoute.id, kisumu.id, nairobi.id, 1600);

    const tripOutbound = await prisma.trip.create({
      data: {
        companyId: outboundCompany.id,
        routeId: outboundRoute.id,
        vehicleId: outboundVehicle.id,
        seatLayoutId: outboundLayout.id,
        departureAt: new Date(`${SEARCH_DATE}T08:00:00.000Z`),
        status: 'PUBLISHED',
      },
    });
    await prisma.tripStop.createMany({
      data: [
        { tripId: tripOutbound.id, locationId: nairobi.id, sequence: 1 },
        { tripId: tripOutbound.id, locationId: eldoret.id, sequence: 2 },
        { tripId: tripOutbound.id, locationId: kisumu.id, sequence: 3 },
      ],
    });
    const tripReturn = await prisma.trip.create({
      data: {
        companyId: returnCompany.id,
        routeId: returnRoute.id,
        vehicleId: returnVehicle.id,
        seatLayoutId: returnLayout.id,
        departureAt: new Date(`${RETURN_DATE}T08:00:00.000Z`),
        status: 'PUBLISHED',
      },
    });
    await prisma.tripStop.createMany({
      data: [
        { tripId: tripReturn.id, locationId: kisumu.id, sequence: 1 },
        { tripId: tripReturn.id, locationId: eldoret.id, sequence: 2 },
        { tripId: tripReturn.id, locationId: nairobi.id, sequence: 3 },
      ],
    });

    fixtures = {
      nairobi,
      eldoret,
      kisumu,
      outboundCompany,
      returnCompany,
      tripOutbound,
      tripReturn,
    };

    const marker = await apiLogin(request, MARKER_PHONE);
    markerToken = marker.token;
  });

  test.afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  test.beforeEach(async ({ request }) => {
    await prisma.bookingLink.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.otpRequestLog.deleteMany();
    await prisma.otpCooldown.deleteMany();

    // Marker hold: seat 1A is held on Nairobi -> Eldoret.
    const marker = await bookFromApi(
      request,
      markerToken,
      oneLeg(fixtures, {
        boardingLocationId: fixtures.nairobi.id,
        alightingLocationId: fixtures.eldoret.id,
        seatIds: ['s1'],
        passengers: [{ fullName: 'Marker Passenger' }],
      }),
    );
    expect(marker.status).toBe(201);
  });

  function bookUrl(extra = '') {
    const q = new URLSearchParams({
      tripId: fixtures.tripOutbound.id,
      from: fixtures.nairobi.id,
      to: fixtures.kisumu.id,
      passengers: '1',
      date: SEARCH_DATE,
    });
    return `/book?${q.toString()}${extra}`;
  }

  test('seat map design at desktop and phone sizes with saved screenshots', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await loginWithPhone(page, DESIGN_PHONE);
    await page.goto(bookUrl());
    await expect(page.getByRole('group', { name: 'Bus top view seat map' })).toBeVisible();
    await expect(page.getByText('Available', { exact: true })).toBeVisible();
    await expect(page.getByText('Selected', { exact: true })).toBeVisible();
    await expect(page.getByText('Unavailable (held or taken)', { exact: true })).toBeVisible();
    await expect(page.getByText('Driver or crew (not selectable)', { exact: true })).toBeVisible();

    // Seat 1A is held for an overlapping segment; 1B is free.
    await expect(page.getByRole('button', { name: 'Seat 1A, unavailable' })).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Driver, driver seat, not selectable' }),
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Crew, crew seat, not selectable' }),
    ).toBeDisabled();

    await page.getByRole('button', { name: 'Seat 1B, available' }).click();
    await expect(page.getByRole('button', { name: 'Seat 1B, selected' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByTestId('selected-seats-outbound')).toContainText('1B');
    await expect(page.getByText('KES 1,500.00').first()).toBeVisible();

    const desktopDirection = await page
      .locator('.bus-shell')
      .evaluate((el) => getComputedStyle(el).flexDirection);
    expect(desktopDirection).toBe('row');
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase4-seatmap-desktop.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const phoneDirection = await page
      .locator('.bus-shell')
      .evaluate((el) => getComputedStyle(el).flexDirection);
    expect(phoneDirection).toBe('column');
    const seatBox = await page.getByRole('button', { name: 'Seat 1B, selected' }).boundingBox();
    expect(seatBox?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(seatBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase4-seatmap-phone.png'),
      fullPage: true,
    });
  });

  test('seat map rotates between phone and desktop with driver and seats on the correct sides', async ({
    page,
  }) => {
    async function box(locator: any) {
      const b = await locator.boundingBox();
      expect(b).not.toBeNull();
      return b as { x: number; y: number; width: number; height: number };
    }
    const center = (b: { x: number; y: number; width: number; height: number }) => ({
      x: b.x + b.width / 2,
      y: b.y + b.height / 2,
    });

    await loginWithPhone(page, ORIENTATION_PHONE);

    // Desktop: the phone drawing is rotated counter-clockwise, front on the left.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(bookUrl());
    await expect(page.getByRole('group', { name: 'Bus top view seat map' })).toBeVisible();

    const dShell = await box(page.locator('.bus-shell'));
    const dFront = await box(page.locator('.bus-front'));
    const dDriver = await box(
      page.getByRole('button', { name: 'Driver, driver seat, not selectable' }),
    );
    const dDoor = await box(page.locator('.bus-front-door'));
    const d1A = await box(page.locator('[data-seat-label="1A"]'));
    const d1B = await box(page.locator('[data-seat-label="1B"]'));
    const d2A = await box(page.locator('[data-seat-label="2A"]'));
    const d2B = await box(page.locator('[data-seat-label="2B"]'));
    const d3A = await box(page.locator('[data-seat-label="3A"]'));

    // Front on the left; driver at the top left (bus right side); door below at the left.
    expect(center(dFront).x).toBeLessThan(center(dShell).x);
    expect(center(dDriver).x).toBeLessThan(center(dShell).x);
    expect(center(dDriver).y).toBeLessThan(center(dShell).y);
    expect(center(dDriver).y).toBeLessThan(center(dDoor).y);
    expect(center(dDoor).x).toBeLessThan(center(dShell).x);
    expect(center(dDoor).y).toBeGreaterThan(center(dShell).y);
    // Bus right side (seats 2A/2B) is on top; bus left side (1A/1B) is at the bottom.
    expect(center(d2B).y).toBeLessThan(center(d2A).y);
    expect(center(d2A).y).toBeLessThan(center(dShell).y);
    expect(center(d1A).y).toBeGreaterThan(center(dShell).y);
    expect(center(d1B).y).toBeLessThan(center(d1A).y);
    // Rows run from the front (left) towards the back (right).
    expect(center(d1A).x).toBeLessThan(center(d3A).x);

    // Phone: front at the top, driver at the top right, door on the left.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);

    const pShell = await box(page.locator('.bus-shell'));
    const pFront = await box(page.locator('.bus-front'));
    const pDriver = await box(
      page.getByRole('button', { name: 'Driver, driver seat, not selectable' }),
    );
    const pDoor = await box(page.locator('.bus-front-door'));
    const p1A = await box(page.locator('[data-seat-label="1A"]'));
    const p1B = await box(page.locator('[data-seat-label="1B"]'));
    const p2A = await box(page.locator('[data-seat-label="2A"]'));
    const p2B = await box(page.locator('[data-seat-label="2B"]'));
    const p3A = await box(page.locator('[data-seat-label="3A"]'));

    expect(center(pFront).y).toBeLessThan(center(pShell).y);
    expect(center(pDriver).x).toBeGreaterThan(center(pShell).x);
    expect(center(pDriver).y).toBeLessThan(center(pShell).y);
    expect(center(pDoor).x).toBeLessThan(center(pDriver).x);
    expect(center(pDoor).x).toBeLessThan(center(pShell).x);
    // Left side (1A/1B) is left of the aisle; right side (2A/2B) is right of it.
    expect(center(p1A).x).toBeLessThan(center(p1B).x);
    expect(center(p1B).x).toBeLessThan(center(pShell).x);
    expect(center(p2A).x).toBeGreaterThan(center(pShell).x);
    expect(center(p2A).x).toBeLessThan(center(p2B).x);
    // Rows run from the front (top) towards the back (bottom).
    expect(center(p1A).y).toBeLessThan(center(p3A).y);

    // Rotation, not mirroring: seat 2A is right of 1A on phone and above it on desktop.
    expect(center(p2A).x).toBeGreaterThan(center(p1A).x);
    expect(center(d2A).y).toBeLessThan(center(d1A).y);
  });

  test('availability follows the chosen boarding and alighting stops', async ({ page }) => {
    await loginWithPhone(page, SEGMENT_PHONE);
    await page.goto(bookUrl());
    await expect(page.getByRole('button', { name: 'Seat 1A, unavailable' })).toBeVisible();

    // Switch to the adjacent segment Eldoret -> Kisumu; 1A is free again.
    await page.getByLabel('Outbound boarding stop').selectOption({ label: 'Eldoret' });
    await expect(page.getByRole('button', { name: 'Seat 1A, available' })).toBeEnabled();

    // Switch to Nairobi -> Eldoret; 1A is unavailable on the overlapping segment.
    await page.getByLabel('Outbound boarding stop').selectOption({ label: 'Nairobi' });
    await page.getByLabel('Outbound alighting stop').selectOption({ label: 'Eldoret' });
    await expect(page.getByRole('button', { name: 'Seat 1A, unavailable' })).toBeVisible();
  });

  test('search, seat selection, double click hold, pending payment and booking detail', async ({
    page,
  }) => {
    await loginWithPhone(page, OUTBOUND_PHONE);
    await page.goto('/search');
    await page.getByLabel('Origin', { exact: true }).selectOption({ label: 'Nairobi' });
    await page.getByLabel('Destination', { exact: true }).selectOption({ label: 'Kisumu' });
    await page.getByLabel('Travel date').fill(SEARCH_DATE);
    await page.getByRole('button', { name: 'Search trips' }).click();
    const result = page.locator('li', { hasText: 'Maralink' });
    await expect(result).toBeVisible();
    await expect(result).toContainText('KES 1,500.00');
    await result.getByRole('button', { name: 'Select trip' }).click();
    await expect(page).toHaveURL(/\/book\?/);

    await expect(page.getByRole('button', { name: 'Seat 1B, available' })).toBeVisible();
    await page.getByRole('button', { name: 'Seat 1B, available' }).click();
    await page.getByLabel('Passenger 1 name').fill('Amina Traveller');
    await expect(page.getByTestId('selected-seats-outbound')).toContainText('1B');

    // Fire two clicks in the same tick to simulate a double click.
    await page.getByRole('button', { name: 'Hold seats' }).evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
    await expect(page).toHaveURL(/\/payment\?bookingId=/);
    await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
    const phoneInput = page.getByLabel('M-Pesa phone number');
    await expect(page.getByText('+254', { exact: true })).toBeVisible();
    await expect(phoneInput).toHaveValue('788000001');
    await expect(page.getByText(/later phase|not available yet/i)).toHaveCount(0);
    const paymentText = await page.locator('body').innerText();
    expect(paymentText.toLowerCase()).not.toContain('confirmed');
    expect(paymentText.toLowerCase()).not.toContain('paid');

    const bookingCount = await prisma.booking.count({ where: { user: { phone: OUTBOUND_PHONE } } });
    expect(bookingCount).toBe(1);
    const saved = await prisma.booking.findFirstOrThrow({
      where: { user: { phone: OUTBOUND_PHONE } },
      include: { legs: true },
    });
    expect(saved.status).toBe('PENDING_PAYMENT');
    expect(String(saved.totalAmount)).toBe('1500');
    expect((saved.legs[0]!.fareSnapshot as any).operatorFare).toBe('1500');
    await expect(page).toHaveURL(new RegExp(`/payment\\?bookingId=${saved.id}`));

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase4-booking-held-desktop.png'),
      fullPage: true,
    });
    await page.getByRole('link', { name: 'Back to booking' }).click();
    await expect(page.getByTestId('booking-status')).toHaveText('Pending payment');
    await expect(page.getByText('Booking ' + saved.reference)).toBeVisible();
    await expect(page.getByText('Amina Traveller').first()).toBeVisible();
    await expect(page.getByText('Seat 1B').first()).toBeVisible();
    await expect(page.getByText('KES 1,500.00').first()).toBeVisible();
    await expect(page.getByTestId('hold-countdown')).toContainText('Hold expires in');
    await expect(page.getByRole('link', { name: 'Pay now' })).toBeVisible();
    const detailText = await page.locator('body').innerText();
    expect(detailText.toLowerCase()).not.toContain('confirmed');
    expect(detailText.toLowerCase()).not.toContain('paid');
    expect(detailText.toLowerCase()).not.toContain('later phase');
    expect(detailText.toLowerCase()).not.toContain('not available yet');
  });

  test('seat taken while selecting shows a clear message and refreshes availability', async ({
    page,
    request,
  }) => {
    await loginWithPhone(page, CONFLICT_PHONE);
    await page.goto(bookUrl());
    await page.getByRole('button', { name: 'Seat 1B, available' }).click();
    await page.getByLabel('Passenger 1 name').fill('Conflict Passenger');

    const other = await apiLogin(request, OTHER_PHONE);
    const take = await bookFromApi(
      request,
      other.token,
      oneLeg(fixtures, { seatIds: ['s2'], passengers: [{ fullName: 'Other Passenger' }] }),
    );
    expect(take.status).toBe(201);

    await page.getByRole('button', { name: 'Hold seats' }).click();
    await expect(page.getByRole('alert')).toContainText(/no longer available/i);
    await expect(page.getByRole('button', { name: 'Seat 1B, unavailable' })).toBeDisabled();
    await expect(page.getByTestId('selected-seats-outbound')).toContainText('None yet');
  });

  test('expired hold releases the seat and shows expired booking', async ({ page, request }) => {
    const owner = await apiLogin(request, EXPIRY_PHONE);
    const created = await bookFromApi(
      request,
      owner.token,
      oneLeg(fixtures, { seatIds: ['s2'], passengers: [{ fullName: 'Expiry Passenger' }] }),
    );
    expect(created.status).toBe(201);
    const bookingId = created.body.data.booking.id;
    const past = new Date(Date.now() - 2000);
    await prisma.booking.update({ where: { id: bookingId }, data: { holdExpiresAt: past } });
    await prisma.seatAllocation.updateMany({ where: { bookingId }, data: { expiresAt: past } });

    await loginWithPhone(page, EXPIRY_PHONE);
    await page.goto(`/bookings/${bookingId}`);
    await expect(page.getByTestId('booking-status')).toHaveText('Hold expired');
    await expect(page.getByText('The hold expired and the seats were released.')).toBeVisible();

    await page.goto(bookUrl());
    await expect(page.getByRole('button', { name: 'Seat 1B, available' })).toBeEnabled();
  });

  test('users cannot see other users bookings', async ({ page, request }) => {
    const owner = await apiLogin(request, PRIVACY_OWNER_PHONE);
    const created = await bookFromApi(
      request,
      owner.token,
      oneLeg(fixtures, { seatIds: ['s2'], passengers: [{ fullName: 'Private Passenger' }] }),
    );
    expect(created.status).toBe(201);
    const bookingId = created.body.data.booking.id;
    const reference = created.body.data.booking.reference;

    await loginWithPhone(page, PRIVACY_OTHER_PHONE);
    await page.goto('/bookings');
    await expect(page.getByText(reference)).toHaveCount(0);
    await expect(page.getByText('You have no bookings yet.')).toBeVisible();

    await page.goto(`/bookings/${bookingId}`);
    await expect(page.getByRole('alert')).toContainText('Booking not found');
    await expect(page.getByText(reference)).toHaveCount(0);
  });

  test('return journey creates two linked bookings on the same (Maralink) company', async ({ page }) => {
    await loginWithPhone(page, RETURN_PHONE);
    await page.goto('/search');
    await page.getByLabel('Origin', { exact: true }).selectOption({ label: 'Nairobi' });
    await page.getByLabel('Destination', { exact: true }).selectOption({ label: 'Kisumu' });
    await page.getByLabel('Travel date').fill(SEARCH_DATE);
    await page.getByLabel('Journey type').selectOption('RETURN');
    await page.getByLabel('Return date').fill(RETURN_DATE);
    await page.getByRole('button', { name: 'Search trips' }).click();

    const outbound = page.locator('section[aria-label="Outbound trips"] li', {
      hasText: 'Maralink',
    });
    await expect(outbound).toBeVisible();
    await outbound.getByRole('button', { name: 'Select trip' }).click();
    const returning = page.locator('section[aria-label="Return trips"] li', {
      hasText: 'Maralink',
    });
    await expect(returning).toBeVisible();
    await returning.getByRole('button', { name: 'Select return trip' }).click();
    await page.getByRole('button', { name: 'Continue to seats' }).click();
    await expect(page).toHaveURL(/returnTripId=/);

    await expect(page.locator('section[aria-label="Outbound leg"]')).toBeVisible();
    await expect(page.locator('section[aria-label="Return leg"]')).toBeVisible();
    await page
      .locator('section[aria-label="Outbound leg"]')
      .getByRole('button', { name: 'Seat 1B, available' })
      .click();
    await page
      .locator('section[aria-label="Return leg"]')
      .getByRole('button', { name: 'Seat 2A, available' })
      .click();
    await page.getByLabel('Passenger 1 name').fill('Return Passenger');
    await page.getByRole('button', { name: 'Hold seats' }).click();

    await expect(page).toHaveURL(/\/payment\?bookingId=/);
    await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();

    const bookings = await prisma.booking.findMany({
      where: { user: { phone: RETURN_PHONE } },
      include: { legs: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(bookings).toHaveLength(2);
    expect(bookings.every((b) => b.status === 'PENDING_PAYMENT')).toBe(true);
    expect(bookings.reduce((sum, booking) => sum + Number(booking.totalAmount), 0)).toBe(3100);
    expect(await prisma.bookingLink.count()).toBe(1);
    const outboundBooking = bookings.find((booking) =>
      booking.legs.some((leg) => leg.tripId === fixtures.tripOutbound.id),
    );
    expect(outboundBooking).toBeTruthy();
    await expect(page).toHaveURL(new RegExp(`/payment\\?bookingId=${outboundBooking!.id}`));

    await page.getByRole('link', { name: 'Back to booking' }).click();
    await expect(page.getByRole('heading', { name: /Linked return booking/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Outbound booking details' }).getByText('Maralink')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Linked return booking details' }).getByText('Maralink')).toBeVisible();
  });

  test('connections create one booking with multiple legs', async ({ page }) => {
    await loginWithPhone(page, CONNECTION_PHONE);
    await page.goto(bookUrl());
    await page.getByRole('button', { name: 'Add connecting leg' }).click();
    await page.getByLabel('Connection destination').selectOption({ label: 'Nairobi' });
    await page.getByLabel('Connection date').fill(RETURN_DATE);
    await page.getByRole('button', { name: 'Search connection' }).click();
    const result = page.locator('section[aria-label="Add connecting leg"] li', {
      hasText: 'Maralink',
    });
    await expect(result).toBeVisible();
    await result.getByRole('button', { name: 'Add connection leg' }).click();

    await expect(page.locator('section[aria-label="Connection 1 leg"]')).toBeVisible();
    await page
      .locator('section[aria-label="Outbound leg"]')
      .getByRole('button', { name: 'Seat 1B, available' })
      .click();
    await page
      .locator('section[aria-label="Connection 1 leg"]')
      .getByRole('button', { name: 'Seat 2A, available' })
      .click();
    await page.getByLabel('Passenger 1 name').fill('Connection Passenger');
    await page.getByRole('button', { name: 'Hold seats' }).click();

    await expect(page).toHaveURL(/\/payment\?bookingId=/);
    await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
    const bookings = await prisma.booking.findMany({
      where: { user: { phone: CONNECTION_PHONE } },
      include: { legs: true },
    });
    expect(bookings).toHaveLength(1);
    expect(bookings[0]!.status).toBe('PENDING_PAYMENT');
    expect(bookings[0]!.legs).toHaveLength(2);
  });
});

