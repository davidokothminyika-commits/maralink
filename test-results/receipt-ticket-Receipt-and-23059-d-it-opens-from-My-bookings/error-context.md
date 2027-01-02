# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: receipt-ticket.spec.ts >> Receipt and e-ticket after payment >> receipt and e-ticket appear automatically, print/PDF work, and it opens from My bookings
- Location: tests\e2e\receipt-ticket.spec.ts:132:3

# Error details

```
Test timeout of 180000ms exceeded.
```

```
Error: locator.fill: Test timeout of 180000ms exceeded.
Call log:
  - waiting for getByLabel('Phone number / Nambari ya simu')

```

# Test source

```ts
  1   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
  2   | import crypto from 'node:crypto';
  3   | import fs from 'node:fs';
  4   | import path from 'node:path';
  5   | import { createTestPrisma } from '../../server/tests/test-database';
  6   | 
  7   | const PHONE = '+254799000077';
  8   | const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
  9   | 
  10  | async function devCode(request: APIRequestContext, phone: string): Promise<string> {
  11  |   let code: string | null = null;
  12  |   await expect
  13  |     .poll(
  14  |       async () => {
  15  |         const res = await request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
  16  |         const body = await res.json();
  17  |         code = body?.data?.code ?? null;
  18  |         return code;
  19  |       },
  20  |       { timeout: 10000 },
  21  |     )
  22  |     .toBeTruthy();
  23  |   return code as unknown as string;
  24  | }
  25  | 
  26  | async function apiLogin(request: APIRequestContext, phone: string): Promise<string> {
  27  |   await request.post('/api/v1/auth/otp/request', { data: { phone } });
  28  |   const code = await devCode(request, phone);
  29  |   const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  30  |   const body = await login.json();
  31  |   return body.data.accessToken as string;
  32  | }
  33  | 
  34  | async function loginWithPhone(page: Page, phone: string) {
  35  |   await page.goto('/login');
> 36  |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
      |                                                           ^ Error: locator.fill: Test timeout of 180000ms exceeded.
  37  |   await page.getByRole('button', { name: 'Request OTP' }).click();
  38  |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  39  |   const code = await devCode(page.request, phone);
  40  |   await page.getByPlaceholder('OTP code').fill(code);
  41  |   await page.getByRole('button', { name: 'Login' }).click();
  42  |   await expect(page).not.toHaveURL(/\/login\$/);
  43  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  44  | }
  45  | 
  46  | test.describe('Receipt and e-ticket after payment', () => {
  47  |   let prisma: ReturnType<typeof createTestPrisma>;
  48  |   let tripId: string;
  49  |   let nairobiId: string;
  50  |   let kisumuId: string;
  51  |   let token: string;
  52  | 
  53  |   test.beforeAll(async ({ request }) => {
  54  |     fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  55  |     prisma = createTestPrisma();
  56  |     const locations = await prisma.location.findMany();
  57  |     const nairobi = locations.find((l) => l.name === 'Nairobi')!;
  58  |     const kisumu = locations.find((l) => l.name === 'Kisumu')!;
  59  |     nairobiId = nairobi.id;
  60  |     kisumuId = kisumu.id;
  61  | 
  62  |     let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  63  |     if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  64  |     else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
  65  |     const layout = await prisma.seatLayout.create({
  66  |       data: {
  67  |         companyId: company.id,
  68  |         name: 'RCP E2E',
  69  |         capacity: 2,
  70  |         layout: {
  71  |           seats: [
  72  |             { id: 'r1', label: '1A' },
  73  |             { id: 'r2', label: '1B' },
  74  |           ],
  75  |         },
  76  |       },
  77  |     });
  78  |     const vehicle = await prisma.vehicle.create({
  79  |       data: { companyId: company.id, registrationNumber: 'RCP-001', capacity: 2, status: 'ACTIVE' },
  80  |     });
  81  |     const route = await prisma.route.create({
  82  |       data: {
  83  |         companyId: company.id,
  84  |         originLocationId: nairobi.id,
  85  |         destinationLocationId: kisumu.id,
  86  |         status: 'APPROVED',
  87  |         segmentSalesEnabled: true,
  88  |       },
  89  |     });
  90  |     await prisma.routeStop.createMany({
  91  |       data: [
  92  |         { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
  93  |         { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
  94  |       ],
  95  |     });
  96  |     await prisma.fare.create({
  97  |       data: {
  98  |         companyId: company.id,
  99  |         routeId: route.id,
  100 |         originLocationId: nairobi.id,
  101 |         destinationLocationId: kisumu.id,
  102 |         amount: 1500,
  103 |         currency: 'KES',
  104 |         status: 'APPROVED',
  105 |       },
  106 |     });
  107 |     const trip = await prisma.trip.create({
  108 |       data: {
  109 |         companyId: company.id,
  110 |         routeId: route.id,
  111 |         vehicleId: vehicle.id,
  112 |         seatLayoutId: layout.id,
  113 |         departureAt: new Date('2027-03-01T08:00:00.000Z'),
  114 |         status: 'PUBLISHED',
  115 |       },
  116 |     });
  117 |     tripId = trip.id;
  118 |     await prisma.tripStop.createMany({
  119 |       data: [
  120 |         { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
  121 |         { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
  122 |       ],
  123 |     });
  124 | 
  125 |     token = await apiLogin(request, PHONE);
  126 |   });
  127 | 
  128 |   test.afterAll(async () => {
  129 |     await prisma.$disconnect();
  130 |   });
  131 | 
  132 |   test('receipt and e-ticket appear automatically, print/PDF work, and it opens from My bookings', async ({
  133 |     page,
  134 |     request,
  135 |   }) => {
  136 |     // Create the booking through the API for a deterministic seat/passenger.
```