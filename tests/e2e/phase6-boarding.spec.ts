/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SignJWT } from 'jose';
import { createTestPrisma } from '../../server/tests/test-database';

const ADMIN_PHONE = '+254799000096';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
const TICKET_KEY = crypto
  .createHash('sha256')
  .update('dev-ticket-signing-key-do-not-use-in-production', 'utf8')
  .digest();

async function mintTicketToken(payload: { tid: string; bid: string; lid: string; ref: string }) {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(new Uint8Array(TICKET_KEY));
}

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
  await request.post('/api/v1/auth/otp/request', { data: { phone } });
  const code = await devCode(request, phone);
  const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await login.json();
  return { token: body.data.accessToken, userId: body.data.user.id };
}

async function loginWithPhone(page: Page, phone: string) {
  // S4: admin-app roles must sign in through admin app with TOTP. Use API+token injection for main-client e2e.
  const prismaLocal = createTestPrisma();
  let isAdminApp = false;
  try {
    await prismaLocal.otpRequestLog.deleteMany({ where: { phone } }); await prismaLocal.otpCooldown.deleteMany({ where: { phone } });
    const u = await prismaLocal.user.findUnique({ where: { phone }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
    isAdminApp = !!u?.staffAssignments.some((a: any) => ['ADMINISTRATOR','OPERATIONS','FINANCE'].includes(a.role?.name));
    if (isAdminApp) await prismaLocal.user.updateMany({ where: { phone }, data: { totpEnabled: false } as any });
  } finally { await prismaLocal.$disconnect(); }
  const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
  const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
  await page.request.post(otpPath, { data: { phone } });
  const code = await devCode(page.request, phone);
  const loginRes = await page.request.post(loginPath, { data: { phone, code } });
  const body = await loginRes.json();
  const accessToken = body?.data?.accessToken; const refreshToken = body?.data?.refreshToken;
  if (!accessToken) throw new Error('Login failed: ' + JSON.stringify(body));
  if (isAdminApp) { const p2 = createTestPrisma(); try { await p2.user.updateMany({ where: { phone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
  await page.goto('/login');
  await page.evaluate(({ at, rt }) => { localStorage.setItem('maralink_token', at); localStorage.setItem('maralink_refresh_token', rt); }, { at: accessToken, rt: refreshToken });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

test.describe('Phase 6 boarding (online-only)', () => {
  let prisma: ReturnType<typeof createTestPrisma>;
  let tripId: string;
  let ticketRef1: string;
  let ticketRef2: string;
  let token1: string;
  let wrongTripToken: string;

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    prisma = createTestPrisma();
    await prisma.company.deleteMany({
      where: { name: { in: ['Phase6 Boarding Co', 'Phase6 Other Co'] } },
    });

    const locations = await prisma.location.findMany();
    const loc = (name: string) => locations.find((l) => l.name === name)!;
    const nairobi = loc('Nairobi');
    const kisumu = loc('Kisumu');
    const company = await prisma.company.create({
      data: { name: 'Phase6 Boarding Co', status: 'APPROVED' },
    });
    const layout = await prisma.seatLayout.create({
      data: {
        companyId: company.id,
        name: 'P6',
        capacity: 3,
        layout: {
          seats: [
            { id: 's1', label: '1A' },
            { id: 's2', label: '1B' },
            { id: 's3', label: '1C' },
          ],
        },
      },
    });
    const vehicle = await prisma.vehicle.create({
      data: { companyId: company.id, registrationNumber: 'P6-001', capacity: 3, status: 'ACTIVE' },
    });
    const route = await prisma.route.create({
      data: {
        companyId: company.id,
        originLocationId: nairobi.id,
        destinationLocationId: kisumu.id,
        status: 'APPROVED',
        segmentSalesEnabled: true,
      },
    });
    await prisma.routeStop.createMany({
      data: [
        { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
        { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
      ],
    });
    const fare = await prisma.fare.create({
      data: {
        companyId: company.id,
        routeId: route.id,
        originLocationId: nairobi.id,
        destinationLocationId: kisumu.id,
        amount: 1000,
        currency: 'KES',
        status: 'APPROVED',
      },
    });
    const trip = await prisma.trip.create({
      data: {
        companyId: company.id,
        routeId: route.id,
        vehicleId: vehicle.id,
        seatLayoutId: layout.id,
        departureAt: new Date('2027-03-01T08:00:00.000Z'),
        status: 'PUBLISHED',
      },
    });
    tripId = trip.id;
    const trip2 = await prisma.trip.create({
      data: {
        companyId: company.id,
        routeId: route.id,
        vehicleId: vehicle.id,
        seatLayoutId: layout.id,
        departureAt: new Date('2027-03-01T12:00:00.000Z'),
        status: 'PUBLISHED',
      },
    });
    await prisma.tripStop.createMany({
      data: [
        { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
        { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
        { tripId: trip2.id, locationId: nairobi.id, sequence: 1 },
        { tripId: trip2.id, locationId: kisumu.id, sequence: 2 },
      ],
    });

    const auth = await apiLogin(request, ADMIN_PHONE);
    // S4: boarding scan requires BOARDING role with only approved permissions (scan/verify/manifest:read).
    const boardingRole = await prisma.role.findUnique({ where: { name: 'BOARDING' } });
    if (!boardingRole) throw new Error('BOARDING role missing');
    await prisma.staffAssignment
      .upsert({
        where: {
          userId_companyId_roleId_officeId: {
            userId: auth.userId,
            companyId: company.id,
            roleId: boardingRole.id,
            officeId: null as never,
          },
        },
        update: { active: true },
        create: { userId: auth.userId, companyId: company.id, roleId: boardingRole.id, active: true },
      })
      .catch(async () => {
        await prisma.staffAssignment.create({
          data: { userId: auth.userId, companyId: company.id, roleId: boardingRole.id, active: true },
        });
      });
    // Boarding user must be assigned to trip to list it (S4).
    await (prisma as any).tripAssignment.upsert({
      where: { tripId_userId_role: { tripId: trip.id, userId: auth.userId, role: 'BOARDING' } },
      update: { active: true },
      create: { companyId: company.id, tripId: trip.id, userId: auth.userId, role: 'BOARDING', active: true },
    });

    const booking = await prisma.booking.create({
      data: {
        reference: 'BK-P6E2E1',
        userId: auth.userId,
        status: 'CONFIRMED',
        idempotencyKey: 'p6-e2e-1',
        holdExpiresAt: new Date('2027-03-01T07:00:00.000Z'),
        totalAmount: 2000,
        currency: 'KES',
      },
    });
    const p1 = await prisma.bookingPassenger.create({
      data: { bookingId: booking.id, fullName: 'Amina Wanjiku' },
    });
    const p2 = await prisma.bookingPassenger.create({
      data: { bookingId: booking.id, fullName: 'David Otieno' },
    });
    const leg = await prisma.bookingLeg.create({
      data: {
        bookingId: booking.id,
        companyId: company.id,
        tripId: trip.id,
        seatLayoutId: layout.id,
        boardingLocationId: nairobi.id,
        alightingLocationId: kisumu.id,
        boardingSequence: 1,
        alightingSequence: 2,
        departureAt: trip.departureAt,
        fareId: fare.id,
        operatorFare: 1000,
        totalAmount: 2000,
        currency: 'KES',
        fareSnapshot: { total: 2000 },
        status: 'CONFIRMED',
      },
    });
    await prisma.seatAllocation.createMany({
      data: [
        {
          bookingId: booking.id,
          bookingLegId: leg.id,
          bookingPassengerId: p1.id,
          tripId: trip.id,
          seatLayoutId: layout.id,
          seatId: 's1',
          seatLabel: '1A',
          boardingSequence: 1,
          alightingSequence: 2,
          rangeStart: 1,
          rangeEnd: 2,
          status: 'CONFIRMED',
          confirmedAt: new Date(),
        },
        {
          bookingId: booking.id,
          bookingLegId: leg.id,
          bookingPassengerId: p2.id,
          tripId: trip.id,
          seatLayoutId: layout.id,
          seatId: 's2',
          seatLabel: '1B',
          boardingSequence: 1,
          alightingSequence: 2,
          rangeStart: 1,
          rangeEnd: 2,
          status: 'CONFIRMED',
          confirmedAt: new Date(),
        },
      ],
    });
    const t1 = await prisma.ticket.create({
      data: {
        reference: 'TKT-P6E2E-001',
        bookingId: booking.id,
        bookingLegId: leg.id,
        bookingPassengerId: p1.id,
        tripId: trip.id,
        status: 'ACTIVE',
        qrPayload: 'pending',
      },
    });
    const t2 = await prisma.ticket.create({
      data: {
        reference: 'TKT-P6E2E-002',
        bookingId: booking.id,
        bookingLegId: leg.id,
        bookingPassengerId: p2.id,
        tripId: trip.id,
        status: 'ACTIVE',
        qrPayload: 'pending',
      },
    });
    token1 = await mintTicketToken({ tid: t1.id, bid: booking.id, lid: leg.id, ref: t1.reference });
    const token2 = await mintTicketToken({
      tid: t2.id,
      bid: booking.id,
      lid: leg.id,
      ref: t2.reference,
    });
    await prisma.ticket.update({ where: { id: t1.id }, data: { qrPayload: token1 } });
    await prisma.ticket.update({ where: { id: t2.id }, data: { qrPayload: token2 } });
    ticketRef1 = t1.reference;
    ticketRef2 = t2.reference;

    // wrong-trip ticket (belongs to otherTripId, same company)
    const booking2 = await prisma.booking.create({
      data: {
        reference: 'BK-P6E2E2',
        userId: auth.userId,
        status: 'CONFIRMED',
        idempotencyKey: 'p6-e2e-2',
        holdExpiresAt: new Date('2027-03-01T07:00:00.000Z'),
        totalAmount: 1000,
        currency: 'KES',
      },
    });
    const p3 = await prisma.bookingPassenger.create({
      data: { bookingId: booking2.id, fullName: 'Wrong Trip Passenger' },
    });
    const leg2 = await prisma.bookingLeg.create({
      data: {
        bookingId: booking2.id,
        companyId: company.id,
        tripId: trip2.id,
        seatLayoutId: layout.id,
        boardingLocationId: nairobi.id,
        alightingLocationId: kisumu.id,
        boardingSequence: 1,
        alightingSequence: 2,
        departureAt: trip2.departureAt,
        fareId: fare.id,
        operatorFare: 1000,
        totalAmount: 1000,
        currency: 'KES',
        fareSnapshot: { total: 1000 },
        status: 'CONFIRMED',
      },
    });
    await prisma.seatAllocation.create({
      data: {
        bookingId: booking2.id,
        bookingLegId: leg2.id,
        bookingPassengerId: p3.id,
        tripId: trip2.id,
        seatLayoutId: layout.id,
        seatId: 's3',
        seatLabel: '1C',
        boardingSequence: 1,
        alightingSequence: 2,
        rangeStart: 1,
        rangeEnd: 2,
        status: 'CONFIRMED',
        confirmedAt: new Date(),
      },
    });
    const t3 = await prisma.ticket.create({
      data: {
        reference: 'TKT-P6E2E-003',
        bookingId: booking2.id,
        bookingLegId: leg2.id,
        bookingPassengerId: p3.id,
        tripId: trip2.id,
        status: 'ACTIVE',
        qrPayload: 'pending',
      },
    });
    wrongTripToken = await mintTicketToken({
      tid: t3.id,
      bid: booking2.id,
      lid: leg2.id,
      ref: t3.reference,
    });
    await prisma.ticket.update({ where: { id: t3.id }, data: { qrPayload: wrongTripToken } });
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('online scan requires server check and confirm; no offline manifest UI', async ({
    page,
    context,
  }) => {
    await page.addInitScript(() => {
      type TestWindow = Window & {
        __TEST_QR__?: string | null;
        __TEST_QR_ONCE__?: string | null;
        BarcodeDetector?: unknown;
      };
      const w = window as unknown as TestWindow;
      w.__TEST_QR__ = null;
      w.__TEST_QR_ONCE__ = null;
      w.BarcodeDetector = class {
        async detect() {
          const v = w.__TEST_QR_ONCE__ ?? w.__TEST_QR__;
          w.__TEST_QR_ONCE__ = null;
          return v ? [{ rawValue: v }] : [];
        }
      };
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#111';
          ctx.fillRect(0, 0, 320, 240);
          ctx.fillStyle = '#fff';
          ctx.fillText('QR', 20, 20);
        }
        return (canvas as unknown as { captureStream(fps: number): MediaStream }).captureStream(10);
      };
    });

    await loginWithPhone(page, ADMIN_PHONE);
    await page.goto('/boarding');
    await expect(page.getByTestId('boarding-page')).toBeVisible();
    await expect(page.getByPlaceholder('Trip ID')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download / refresh manifest' })).toHaveCount(0);

    await page.locator(`[data-testid="trip-option-${tripId}"]`).click();

    // Camera QR scan shows preview from server and does NOT record until confirm
    await page.evaluate((t) => {
      (window as unknown as { __TEST_QR_ONCE__?: string | null }).__TEST_QR_ONCE__ = t;
    }, token1);
    await page.getByTestId('start-camera-btn').click();
    await expect(page.getByTestId('scan-preview')).toBeVisible();
    await expect(page.getByTestId('preview-passenger')).toContainText('Amina Wanjiku');
    await expect(page.getByTestId('preview-seat')).toContainText('1A');
    await expect(page.getByTestId('preview-trip')).toContainText('Nairobi to Kisumu');
    await expect(page.getByTestId('preview-payment')).not.toContainText('—');
    await expect(page.getByTestId('confirm-boarding-btn')).toBeVisible();
    await expect(page.getByTestId('boarded-count')).toContainText('0 / 2');
    await page.getByTestId('confirm-boarding-btn').click();
    await expect(page.getByTestId('scan-result')).toContainText('BOARDED');
    await expect(page.getByTestId('boarded-count')).toContainText('1 / 2');

    // Wrong trip
    await page.evaluate((t) => {
      (window as unknown as { __TEST_QR_ONCE__?: string | null }).__TEST_QR_ONCE__ = t;
    }, wrongTripToken);
    await page.getByTestId('start-camera-btn').click();
    await expect(page.getByTestId('scan-preview')).toBeVisible();
    await expect(page.getByTestId('preview-result')).toContainText('WRONG_TRIP');
    await expect(page.getByTestId('preview-reason')).toContainText('Wrong trip');
    await expect(page.getByTestId('confirm-boarding-btn')).toHaveCount(0);
    await page.getByRole('button', { name: 'Dismiss' }).click();

    // Manual reference fallback
    await page.getByPlaceholder('e.g. TKT-ABC123').fill(ticketRef2);
    await page.getByRole('button', { name: 'Enter ID' }).click();
    await expect(page.getByTestId('scan-preview')).toBeVisible();
    await page.getByTestId('confirm-boarding-btn').click();
    await expect(page.getByTestId('boarded-count')).toContainText('2 / 2');

    // Already boarded
    await page.getByPlaceholder('e.g. TKT-ABC123').fill(ticketRef1);
    await page.getByRole('button', { name: 'Enter ID' }).click();
    await expect(page.getByTestId('preview-result')).toContainText('ALREADY_BOARDED');
    await expect(page.getByTestId('confirm-boarding-btn')).toHaveCount(0);

    // No connection state: never show valid without server response
    await context.setOffline(true);
    await expect(page.getByRole('status')).toContainText('No connection');
    await page.getByPlaceholder('e.g. TKT-ABC123').fill(ticketRef2);
    await page.getByRole('button', { name: 'Enter ID' }).click();
    await expect(
      page.getByText('No connection. Scanning requires a server response.'),
    ).toBeVisible();
    await expect(page.getByTestId('scan-preview')).toHaveCount(0);
    await context.setOffline(false);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase6-boarding-online.png'),
      fullPage: true,
    });
  });
});

