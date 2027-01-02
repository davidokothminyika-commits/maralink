import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createTestPrisma } from '../../server/tests/test-database';

const PHONE = '+254799000077';
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
const future = new Date();
future.setUTCDate(future.getUTCDate() + 4);
future.setUTCHours(8, 0, 0, 0);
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

async function apiLogin(request: APIRequestContext, phone: string): Promise<string> {
  await request.post('/api/v1/auth/otp/request', { data: { phone } });
  const code = await devCode(request, phone);
  const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await login.json();
  return body.data.accessToken as string;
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

test.describe('Receipt and e-ticket after payment', () => {
  let prisma: ReturnType<typeof createTestPrisma>;
  let tripId: string;
  let nairobiId: string;
  let kisumuId: string;
  let token: string;

  test.beforeAll(async ({ request }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    prisma = createTestPrisma();
    const locations = await prisma.location.findMany();
    const nairobi = locations.find((l) => l.name === 'Nairobi')!;
    const kisumu = locations.find((l) => l.name === 'Kisumu')!;
    nairobiId = nairobi.id;
    kisumuId = kisumu.id;

    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
    else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
    const layout = await prisma.seatLayout.create({
      data: {
        companyId: company.id,
        name: 'RCP E2E',
        capacity: 2,
        layout: {
          seats: [
            { id: 'r1', label: '1A' },
            { id: 'r2', label: '1B' },
          ],
        },
      },
    });
    const vehicle = await prisma.vehicle.create({
      data: { companyId: company.id, registrationNumber: 'RCP-001', capacity: 2, status: 'ACTIVE' },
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

    token = await apiLogin(request, PHONE);
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('receipt and e-ticket appear automatically, print/PDF work, and it opens from My bookings', async ({
    page,
    request,
  }) => {
    // Create the booking through the API for a deterministic seat/passenger.
    const bookingRes = await request.post('/api/v1/bookings', {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        idempotencyKey: crypto.randomUUID(),
        passengers: [{ fullName: 'Receipt E2E Passenger' }],
        legs: [
          { tripId, boardingLocationId: nairobiId, alightingLocationId: kisumuId, seatIds: ['r1'] },
        ],
      },
    });
    if (bookingRes.status() !== 201) { const b=await bookingRes.json().catch(()=>null); throw new Error('booking hold failed: '+bookingRes.status()+' '+JSON.stringify(b)); }
    expect(bookingRes.status()).toBe(201);
    const bookingBody = await bookingRes.json();
    const bookingId: string = bookingBody.data.booking.id;
    const bookingRef: string = bookingBody.data.booking.reference;

    await loginWithPhone(page, PHONE);
    await page.goto(`/payment?bookingId=${bookingId}`);
    await expect(page.getByRole('heading', { name: 'Pay for booking' })).toBeVisible();
    await page.getByRole('button', { name: 'Pay now' }).click();

    // Receipt + ticket render automatically after the mock payment confirms.
    const receipt = page.getByTestId('receipt-tickets');
    await expect(receipt).toBeVisible({ timeout: 30000 });
    await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible();

    // Receipt fields: amount and M-Pesa reference.
    await expect(page.getByTestId('payment-receipt')).toBeVisible();
    await expect(page.getByText('KES 1,500.00').first()).toBeVisible();
    const mpesaRef = page.getByTestId('mpesa-reference');
    await expect(mpesaRef).toBeVisible();
    await expect(mpesaRef).not.toHaveText('—');
    await expect(mpesaRef).toContainText(/MOCK/i);

    // E-ticket fields: passenger, seat, references, QR.
    const ticketCard = page.getByTestId('e-ticket-card').first();
    await expect(ticketCard).toBeVisible();
    await expect(ticketCard.getByText('Receipt E2E Passenger')).toBeVisible();
    await expect(ticketCard.getByTestId('ticket-seat')).toHaveText('1A');
    await expect(ticketCard.getByText(bookingRef)).toBeVisible();
    await expect(ticketCard.getByTestId('ticket-reference')).toContainText(/^TKT-/);
    await expect(ticketCard.getByTestId('ticket-valid-badge')).toContainText(/Valid/i);

    const qr = ticketCard.getByTestId('ticket-qr');
    await expect(qr).toBeVisible();
    await expect
      .poll(
        async () => qr.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
        { timeout: 10000 },
      )
      .toBe(true);

    // Print: the button clones the receipt into an isolated print iframe.
    // The frame is zero-sized (its own print window is what matters), so assert
    // the cloned content is attached rather than "visible" in the layout sense.
    await ticketCard.getByTestId('ticket-print').click();
    const printFrame = page.locator('iframe[data-print-frame]').first();
    await expect(printFrame).toBeAttached({ timeout: 5000 });
    const printedCard = page
      .frameLocator('iframe[data-print-frame]')
      .getByTestId('e-ticket-card')
      .first();
    await expect(printedCard).toBeAttached({ timeout: 5000 });
    await expect(printedCard).toContainText(/TKT-/);

    // PDF: authenticated download endpoint returns a real PDF.
    const pdfResponse = page.waitForResponse(
      (r) => r.url().includes('/api/v1/tickets/') && r.url().endsWith('/pdf') && r.status() === 200,
      { timeout: 15000 },
    );
    await ticketCard.getByTestId('ticket-pdf').click();
    const response = await pdfResponse;
    expect(response.headers()['content-type'] ?? '').toContain('application/pdf');
    const pdfBytes = await response.body();
    expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // Hide sticky/fixed app chrome so it cannot paint over the element capture.
    await page.addStyleTag({
      content: 'header, nav[aria-label="Mobile primary navigation"] { display: none !important; }',
    });

    // Phone screenshot of the receipt/ticket.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await receipt.screenshot({ path: path.join(SCREENSHOT_DIR, 'receipt-eticket-phone.png') });

    // Desktop screenshot of the same component.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForTimeout(500);
    await receipt.screenshot({ path: path.join(SCREENSHOT_DIR, 'receipt-eticket-desktop.png') });

    // Reachable from My bookings.
    await page.goto('/bookings');
    const receiptLink = page.getByTestId('bookings-receipt-link').first();
    await expect(receiptLink).toBeVisible({ timeout: 10000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'receipt-my-bookings-desktop.png'),
      fullPage: true,
    });
    await receiptLink.click();
    await expect(page).toHaveURL(new RegExp(`/bookings/${bookingId}#receipt`));
    await expect(page.getByTestId('receipt-tickets')).toBeVisible();
    await expect(page.getByTestId('e-ticket-card').first()).toBeVisible();
  });
});
