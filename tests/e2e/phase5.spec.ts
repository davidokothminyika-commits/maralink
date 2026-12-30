import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createTestPrisma } from '../../server/tests/test-database';

const PHONE = '+254799000097';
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

async function apiLogin(request: APIRequestContext, phone: string): Promise<{ token: string }> {
  await request.post('/api/v1/auth/otp/request', { data: { phone } });
  const code = await devCode(request, phone);
  const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await login.json();
  return { token: body.data.accessToken };
}

async function loginWithPhone(page: Page, phone: string) {
  await page.goto('/login');
  await page.getByPlaceholder('Phone (+254...)').fill(phone);
  await page.getByRole('button', { name: 'Request OTP' }).click();
  await expect(page.getByText('Enter the code sent to')).toBeVisible();
  const code = await devCode(page.request, phone);
  await page.getByPlaceholder('OTP code').fill(code);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).toHaveURL('http://127.0.0.1:5173/');
}

test.describe('Phase 5 payment and ticket', () => {
  let prisma: ReturnType<typeof createTestPrisma>;
  let tripId: string;
  let bookingId: string;
  let token: string;

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    prisma = createTestPrisma();
    await prisma.company.deleteMany({ where: { name: 'Phase5 E2E Co' } });
    const locations = await prisma.location.findMany();
    const loc = (name: string) => locations.find((l) => l.name === name)!;
    const nairobi = loc('Nairobi');
    const kisumu = loc('Kisumu');

    const company = await prisma.company.create({ data: { name: 'Phase5 E2E Co', status: 'APPROVED' } });
    const layout = await prisma.seatLayout.create({
      data: { companyId: company.id, name: 'P5 E2E', capacity: 2, layout: { seats: [{ id: 's1', label: '1A' }, { id: 's2', label: '1B' }] } },
    });
    const vehicle = await prisma.vehicle.create({ data: { companyId: company.id, registrationNumber: 'P5E-001', capacity: 2, status: 'ACTIVE' } });
    const route = await prisma.route.create({
      data: { companyId: company.id, originLocationId: nairobi.id, destinationLocationId: kisumu.id, status: 'APPROVED', segmentSalesEnabled: true },
    });
    await prisma.routeStop.createMany({
      data: [
        { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
        { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
      ],
    });
    await prisma.fare.create({
      data: { companyId: company.id, routeId: route.id, originLocationId: nairobi.id, destinationLocationId: kisumu.id, amount: 1500, currency: 'KES', status: 'APPROVED' },
    });
    const trip = await prisma.trip.create({
      data: { companyId: company.id, routeId: route.id, vehicleId: vehicle.id, seatLayoutId: layout.id, departureAt: new Date('2027-02-01T08:00:00.000Z'), status: 'PUBLISHED' },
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
        legs: [{ tripId, boardingLocationId: nairobi.id, alightingLocationId: kisumu.id, seatIds: ['s1'] }],
      },
    });
    const bookingBody = await bookingRes.json();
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
    await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible({ timeout: 30000 });
  });
});
