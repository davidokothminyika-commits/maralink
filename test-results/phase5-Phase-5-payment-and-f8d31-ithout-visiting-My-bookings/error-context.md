# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase5.spec.ts >> Phase 5 payment and ticket >> holds a seat from search and pays directly without visiting My bookings
- Location: tests\e2e\phase5.spec.ts:160:3

# Error details

```
PrismaClientKnownRequestError: 
Invalid `prisma.seatLayout.create()` invocation in
C:\Users\vees\Documents\nodeprc\maralink\tests\e2e\phase5.spec.ts:64:44

  61 let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  62 if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  63 else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
→ 64 const layout = await prisma.seatLayout.create(
Unique constraint failed on the fields: (`companyId`,`name`,`version`)
```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
  2   | import crypto from 'node:crypto';
  3   | import fs from 'node:fs';
  4   | import path from 'node:path';
  5   | import { createTestPrisma } from '../../server/tests/test-database';
  6   | 
  7   | const PHONE = '+254799000097';
  8   | const SEARCH_DATE = '2027-02-01';
  9   | const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
  10  | 
  11  | async function devCode(request: APIRequestContext, phone: string): Promise<string> {
  12  |   let code: string | null = null;
  13  |   await expect
  14  |     .poll(
  15  |       async () => {
  16  |         const res = await request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
  17  |         const body = await res.json();
  18  |         code = body?.data?.code ?? null;
  19  |         return code;
  20  |       },
  21  |       { timeout: 10000 },
  22  |     )
  23  |     .toBeTruthy();
  24  |   return code as unknown as string;
  25  | }
  26  | 
  27  | async function apiLogin(request: APIRequestContext, phone: string): Promise<{ token: string }> {
  28  |   await request.post('/api/v1/auth/otp/request', { data: { phone } });
  29  |   const code = await devCode(request, phone);
  30  |   const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  31  |   const body = await login.json();
  32  |   return { token: body.data.accessToken };
  33  | }
  34  | 
  35  | async function loginWithPhone(page: Page, phone: string) {
  36  |   await page.goto('/login');
  37  |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  38  |   await page.getByRole('button', { name: 'Request OTP' }).click();
  39  |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  40  |   const code = await devCode(page.request, phone);
  41  |   await page.getByPlaceholder('OTP code').fill(code);
  42  |   await page.getByRole('button', { name: 'Login' }).click();
  43  |   await expect(page).not.toHaveURL(/\/login\$/);
  44  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  45  | }
  46  | 
  47  | test.describe('Phase 5 payment and ticket', () => {
  48  |   let prisma: ReturnType<typeof createTestPrisma>;
  49  |   let tripId: string;
  50  |   let bookingId: string;
  51  |   let token: string;
  52  | 
  53  |   test.beforeAll(async ({ request }) => {
  54  |     fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  55  |     prisma = createTestPrisma();
  56  |     const locations = await prisma.location.findMany();
  57  |     const loc = (name: string) => locations.find((l) => l.name === name)!;
  58  |     const nairobi = loc('Nairobi');
  59  |     const kisumu = loc('Kisumu');
  60  | 
  61  |     let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  62  |     if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  63  |     else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
> 64  |     const layout = await prisma.seatLayout.create({
      |                                            ^ PrismaClientKnownRequestError: 
  65  |       data: {
  66  |         companyId: company.id,
  67  |         name: 'P5 E2E',
  68  |         capacity: 2,
  69  |         layout: {
  70  |           seats: [
  71  |             { id: 's1', label: '1A' },
  72  |             { id: 's2', label: '1B' },
  73  |           ],
  74  |         },
  75  |       },
  76  |     });
  77  |     const vehicle = await prisma.vehicle.create({
  78  |       data: { companyId: company.id, registrationNumber: 'P5E-001', capacity: 2, status: 'ACTIVE' },
  79  |     });
  80  |     const route = await prisma.route.create({
  81  |       data: {
  82  |         companyId: company.id,
  83  |         originLocationId: nairobi.id,
  84  |         destinationLocationId: kisumu.id,
  85  |         status: 'APPROVED',
  86  |         segmentSalesEnabled: true,
  87  |       },
  88  |     });
  89  |     await prisma.routeStop.createMany({
  90  |       data: [
  91  |         { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  92  |         { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  93  |       ],
  94  |     });
  95  |     await prisma.fare.create({
  96  |       data: {
  97  |         companyId: company.id,
  98  |         routeId: route.id,
  99  |         originLocationId: nairobi.id,
  100 |         destinationLocationId: kisumu.id,
  101 |         amount: 1500,
  102 |         currency: 'KES',
  103 |         status: 'APPROVED',
  104 |       },
  105 |     });
  106 |     const trip = await prisma.trip.create({
  107 |       data: {
  108 |         companyId: company.id,
  109 |         routeId: route.id,
  110 |         vehicleId: vehicle.id,
  111 |         seatLayoutId: layout.id,
  112 |         departureAt: new Date('2027-02-01T08:00:00.000Z'),
  113 |         status: 'PUBLISHED',
  114 |       },
  115 |     });
  116 |     tripId = trip.id;
  117 |     await prisma.tripStop.createMany({
  118 |       data: [
  119 |         { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
  120 |         { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
  121 |       ],
  122 |     });
  123 | 
  124 |     const auth = await apiLogin(request, PHONE);
  125 |     token = auth.token;
  126 |     const bookingRes = await request.post('/api/v1/bookings', {
  127 |       headers: { Authorization: `Bearer ${token}` },
  128 |       data: {
  129 |         idempotencyKey: crypto.randomUUID(),
  130 |         passengers: [{ fullName: 'Browser Passenger' }],
  131 |         legs: [
  132 |           {
  133 |             tripId,
  134 |             boardingLocationId: nairobi.id,
  135 |             alightingLocationId: kisumu.id,
  136 |             seatIds: ['s1'],
  137 |           },
  138 |         ],
  139 |       },
  140 |     });
  141 |     const bookingBody = await bookingRes.json();
  142 |     if (bookingRes.status() !== 201) throw new Error('booking hold failed: ' + bookingRes.status() + ' ' + JSON.stringify(bookingBody));
  143 |     bookingId = bookingBody.data.booking.id;
  144 |   });
  145 | 
  146 |   test.afterAll(async () => {
  147 |     await prisma.$disconnect();
  148 |   });
  149 | 
  150 |   test('pays for a held booking and shows success', async ({ page }) => {
  151 |     await loginWithPhone(page, PHONE);
  152 |     await page.goto(`/payment?bookingId=${bookingId}`);
  153 |     await expect(page.getByText('Pay for booking')).toBeVisible();
  154 |     await page.getByRole('button', { name: 'Pay now' }).click();
  155 |     await expect(page.getByText('Payment successful. Your booking is confirmed.')).toBeVisible({
  156 |       timeout: 30000,
  157 |     });
  158 |   });
  159 | 
  160 |   test('holds a seat from search and pays directly without visiting My bookings', async ({
  161 |     page,
  162 |   }) => {
  163 |     const visitedPaths: string[] = [];
  164 |     page.on('framenavigated', (frame) => {
```