# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase4.spec.ts >> Phase 4 passenger booking and seat map >> seat map design at desktop and phone sizes with saved screenshots
- Location: tests\e2e\phase4.spec.ts:307:3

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
  1   | ﻿/* eslint-disable @typescript-eslint/no-explicit-any */
  2   | import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
  3   | import crypto from 'node:crypto';
  4   | import fs from 'node:fs';
  5   | import path from 'node:path';
  6   | import { createTestPrisma } from '../../server/tests/test-database';
  7   | 
  8   | const OUTBOUND_PHONE = '+254788000001';
  9   | const RETURN_PHONE = '+254788000002';
  10  | const CONNECTION_PHONE = '+254788000003';
  11  | const CONFLICT_PHONE = '+254788000004';
  12  | const OTHER_PHONE = '+254788000005';
  13  | const EXPIRY_PHONE = '+254788000006';
  14  | const PRIVACY_OWNER_PHONE = '+254788000007';
  15  | const PRIVACY_OTHER_PHONE = '+254788000008';
  16  | const DESIGN_PHONE = '+254788000009';
  17  | const SEGMENT_PHONE = '+254788000010';
  18  | const MARKER_PHONE = '+254788000099';
  19  | const ORIENTATION_PHONE = '+254788000011';
  20  | const SEARCH_DATE = '2027-02-10';
  21  | const RETURN_DATE = '2027-02-12';
  22  | const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots');
  23  | 
  24  | async function devCode(request: APIRequestContext, phone: string): Promise<string> {
  25  |   let code: string | null = null;
  26  |   await expect
  27  |     .poll(
  28  |       async () => {
  29  |         const res = await request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
  30  |         const body = await res.json();
  31  |         code = body?.data?.code ?? null;
  32  |         return code;
  33  |       },
  34  |       { timeout: 10000 },
  35  |     )
  36  |     .toBeTruthy();
  37  |   return code as unknown as string;
  38  | }
  39  | 
  40  | async function apiLogin(
  41  |   request: APIRequestContext,
  42  |   phone: string,
  43  | ): Promise<{ token: string; userId: string }> {
  44  |   const req = await request.post('/api/v1/auth/otp/request', { data: { phone } });
  45  |   expect(req.ok()).toBeTruthy();
  46  |   const code = await devCode(request, phone);
  47  |   const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  48  |   expect(login.ok()).toBeTruthy();
  49  |   const body = await login.json();
  50  |   return { token: body.data.accessToken, userId: body.data.user.id };
  51  | }
  52  | 
  53  | async function loginWithPhone(page: Page, phone: string) {
  54  |   await page.goto('/login');
> 55  |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
      |                                                           ^ Error: locator.fill: Test timeout of 180000ms exceeded.
  56  |   await page.getByRole('button', { name: 'Request OTP' }).click();
  57  |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  58  |   const code = await devCode(page.request, phone);
  59  |   await page.getByPlaceholder('OTP code').fill(code);
  60  |   await page.getByRole('button', { name: 'Login' }).click();
  61  |   await expect(page).not.toHaveURL(/\/login\$/);
  62  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  63  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  64  | }
  65  | 
  66  | async function bookFromApi(
  67  |   request: APIRequestContext,
  68  |   token: string,
  69  |   payload: any,
  70  | ): Promise<{ status: number; body: any }> {
  71  |   const res = await request.post('/api/v1/bookings', {
  72  |     headers: { Authorization: `Bearer ${token}` },
  73  |     data: payload,
  74  |   });
  75  |   return { status: res.status(), body: await res.json().catch(() => ({})) };
  76  | }
  77  | 
  78  | function oneLeg(
  79  |   fixtures: any,
  80  |   overrides: Partial<{
  81  |     tripId: string;
  82  |     boardingLocationId: string;
  83  |     alightingLocationId: string;
  84  |     seatIds: string[];
  85  |     passengers: Array<{ fullName: string }>;
  86  |     returnLegs: any[];
  87  |   }> = {},
  88  | ) {
  89  |   const payload: any = {
  90  |     idempotencyKey: crypto.randomUUID(),
  91  |     passengers: overrides.passengers ?? [{ fullName: 'Browser Passenger' }],
  92  |     legs: [
  93  |       {
  94  |         tripId: overrides.tripId ?? fixtures.tripOutbound.id,
  95  |         boardingLocationId: overrides.boardingLocationId ?? fixtures.nairobi.id,
  96  |         alightingLocationId: overrides.alightingLocationId ?? fixtures.kisumu.id,
  97  |         seatIds: overrides.seatIds ?? ['s2'],
  98  |       },
  99  |     ],
  100 |   };
  101 |   if (overrides.returnLegs) payload.returnLegs = overrides.returnLegs;
  102 |   return payload;
  103 | }
  104 | 
  105 | test.describe('Phase 4 passenger booking and seat map', () => {
  106 |   let fixtures: any;
  107 |   let markerToken = '';
  108 |   let prisma: ReturnType<typeof createTestPrisma>;
  109 | 
  110 |   test.beforeAll(async ({ request }) => {
  111 |     fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  112 |     prisma = createTestPrisma();
  113 |     await prisma.bookingLink.deleteMany();
  114 |     await prisma.seatAllocation.deleteMany();
  115 |     await prisma.bookingPassenger.deleteMany();
  116 |     await prisma.bookingLeg.deleteMany();
  117 |     await prisma.booking.deleteMany();
  118 |     // Remove fixtures from earlier runs so repeated runs cannot duplicate search results.
  119 |     await prisma.company.deleteMany({ where: { name: { startsWith: 'Phase4 E2E ' } } });
  120 | 
  121 |     const locations = await prisma.location.findMany();
  122 |     const loc = (name: string) => {
  123 |       const found = locations.find((l) => l.name === name);
  124 |       if (!found) throw new Error(`Missing location ${name}`);
  125 |       return found;
  126 |     };
  127 |     const nairobi = loc('Nairobi');
  128 |     const eldoret = loc('Eldoret');
  129 |     const kisumu = loc('Kisumu');
  130 | 
  131 |     let outboundCompany = await prisma.company.findFirst({ where: { isMaralink: true } });
  132 |     if (!outboundCompany) outboundCompany = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  133 |     else outboundCompany = await prisma.company.update({ where: { id: outboundCompany.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
  134 |     const returnCompany = outboundCompany; // single-company mode
  135 | 
  136 |     const seats = [
  137 |       { id: 's1', label: '1A' },
  138 |       { id: 's2', label: '1B' },
  139 |       { id: 's3', label: '2A' },
  140 |       { id: 's4', label: '2B' },
  141 |       { id: 's5', label: '3A' },
  142 |       { id: 's6', label: '3B' },
  143 |       { id: 's7', label: '4A' },
  144 |       { id: 's8', label: '4B' },
  145 |       { id: 'driver', label: 'Driver', kind: 'DRIVER' },
  146 |       { id: 'crew', label: 'Crew', kind: 'CREW' },
  147 |     ];
  148 |     let outboundLayout = await prisma.seatLayout.findFirst({ where: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach' } });
  149 |     if (!outboundLayout) outboundLayout = await prisma.seatLayout.create({ data: { companyId: outboundCompany.id, name: 'Phase4 E2E 8-seat coach', capacity: 8, layout: { seats } } });
  150 |     let returnLayout = await prisma.seatLayout.findFirst({ where: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach' } });
  151 |     if (!returnLayout) returnLayout = await prisma.seatLayout.create({ data: { companyId: returnCompany.id, name: 'Phase4 E2E 8-seat return coach', capacity: 8, layout: { seats } } });
  152 |     let outboundVehicle = await prisma.vehicle.findFirst({ where: { companyId: outboundCompany.id, registrationNumber: 'P4E-001' } });
  153 |     if (!outboundVehicle) outboundVehicle = await prisma.vehicle.create({ data: { companyId: outboundCompany.id, registrationNumber: 'P4E-001', capacity: 8, status: 'ACTIVE' } });
  154 |     let returnVehicle = await prisma.vehicle.findFirst({ where: { companyId: returnCompany.id, registrationNumber: 'P4E-002' } });
  155 |     if (!returnVehicle) returnVehicle = await prisma.vehicle.create({ data: { companyId: returnCompany.id, registrationNumber: 'P4E-002', capacity: 8, status: 'ACTIVE' } });
```