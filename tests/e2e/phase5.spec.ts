import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createTestPrisma } from '../../server/tests/test-database';

const PHONE = '+254799000097';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
const future = new Date();
future.setUTCDate(future.getUTCDate() + 3);
future.setUTCHours(8, 0, 0, 0);
const SEARCH_DATE = future.toISOString().slice(0, 10);
const DEPARTURE_AT = future.toISOString();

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

async function apiLogin(request: APIRequestContext, phone: string): Promise<{ token: string }> {
  await request.post('/api/v1/auth/otp/request', { data: { phone } });
  const code = await devCode(request, phone);
  const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await login.json();
  return { token: body.data.accessToken };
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
}

test.describe('Phase 5 payment and ticket', () => {
  let prisma: ReturnType<typeof createTestPrisma>;
  let tripId: string;
  let bookingId: string;
  let token: string;

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    prisma = createTestPrisma();
    const locations = await prisma.location.findMany();
    const loc = (name: string) => locations.find((l) => l.name === name)!;
    const nairobi = loc('Nairobi');
    const kisumu = loc('Kisumu');

    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
    else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
    const existingLayout = await prisma.seatLayout.findFirst({ where: { companyId: company.id, name: 'P5 E2E' }, orderBy: { version: 'desc' } });
    const layout = existingLayout ?? await prisma.seatLayout.create({
      data: {
        companyId: company.id,
        name: 'P5 E2E',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1A' },
            { id: 's2', label: '1B' },
          ],
        },
      },
    });
    const existingVehicle = await prisma.vehicle.findFirst({ where: { companyId: company.id, registrationNumber: 'P5E-001' } });
    const vehicle = existingVehicle ?? await prisma.vehicle.create({
      data: { companyId: company.id, registrationNumber: 'P5E-001', capacity: 2, status: 'ACTIVE' },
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
    await prisma.fare.create({
      data: {
        companyId: company.id,
        routeId: route.id,
        originLocationId: nairobi.id,
        destinationLocationId: kisumu.id,
        amount: 1500,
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
        departureAt: new Date(DEPARTURE_AT),
        status: 'PUBLISHED',
      },
    });
    tripId = trip.id;
    await prisma.tripStop.createMany({
      data: [
        { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
        { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
      ],
    });

    const auth = await apiLogin(request, PHONE);
    token = auth.token;
    const bookingRes = await request.post('/api/v1/bookings', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        idempotencyKey: crypto.randomUUID(),
        passengers: [{ fullName: 'Browser Passenger' }],
        legs: [
          {
            tripId,
            boardingLocationId: nairobi.id,
            alightingLocationId: kisumu.id,
            seatIds: ['s1'],
          },
        ],
      },
    });
    const bookingBody = await bookingRes.json();
    if (bookingRes.status() !== 201) throw new Error('booking hold failed: ' + bookingRes.status() + ' ' + JSON.stringify(bookingBody));
    bookingId = bookingBody.data.booking.id;
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('pays for a held booking and shows success', async ({ page }) => {
    await loginWithPhone(page, PHONE);
    await page.goto(`/payment?bookingId=${bookingId}`);
    await expect(page.getByText('Pay for booking')).toBeVisible();
    await page.getByRole('button', { name: 'Pay now' }).click();
    await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible({
      timeout: 30000,
    });
  });

  test('holds a seat from search and pays directly without visiting My bookings', async ({
    page,
  }) => {
    const visitedPaths: string[] = [];
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame() && frame.url().startsWith('http')) {
        visitedPaths.push(new URL(frame.url()).pathname);
      }
    });

    await loginWithPhone(page, PHONE);
    await page.goto('/search');
    await page.getByLabel('Origin', { exact: true }).selectOption({ label: 'Nairobi' });
    await page.getByLabel('Destination', { exact: true }).selectOption({ label: 'Kisumu' });
    await page.getByLabel('Travel date').fill(SEARCH_DATE);
    await page.getByRole('button', { name: 'Search trips' }).click();

    const result = page.locator('li', { hasText: 'Maralink' });
    await expect(result).toBeVisible();
    await result.getByRole('button', { name: 'Select trip' }).click();
    await expect(page).toHaveURL(/\/book\?/);

    await expect(page.getByRole('button', { name: 'Seat 1B, available' })).toBeVisible();
    await page.getByRole('button', { name: 'Seat 1B, available' }).click();
    await page.getByLabel('Passenger 1 name').fill('Browser Flow Passenger');
    await page.getByRole('button', { name: 'Hold seats' }).click();

    await expect(page).toHaveURL(/\/payment\?bookingId=/);
    const paymentUrl = new URL(page.url());
    const flowBookingId = paymentUrl.searchParams.get('bookingId');
    expect(flowBookingId).toBeTruthy();

    await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
    await expect(page.getByText(/later phase|not available yet/i)).toHaveCount(0);
    const phoneInput = page.getByLabel('M-Pesa phone number');
    // Prefilled from the signed-in account: +254 is shown as a fixed prefix and
    // the input contains only the local digits.
    await expect(page.getByText('+254', { exact: true })).toBeVisible();
    await expect(phoneInput).toHaveValue('799000097');
    await expect(phoneInput).toBeEditable();
    // Common Kenyan formats are normalized to the local digits (no doubled +254).
    await phoneInput.fill('0712345678');
    await expect(phoneInput).toHaveValue('712345678');
    await page.getByRole('button', { name: 'Pay now' }).click();

    await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible({
      timeout: 30000,
    });
    await expect(page).not.toHaveURL(/\/bookings(?:\?|$)/);
    expect(visitedPaths).not.toContain('/bookings');

    const savedBooking = await prisma.booking.findUniqueOrThrow({ where: { id: flowBookingId! } });
    expect(savedBooking.status).toBe('CONFIRMED');
    const payment = await prisma.payment.findFirstOrThrow({
      where: { bookingId: flowBookingId! },
      orderBy: { createdAt: 'desc' },
    });
    expect(payment.status).toBe('SUCCEEDED');
    expect(payment.phone).toBe('+254712345678');
  });
});
