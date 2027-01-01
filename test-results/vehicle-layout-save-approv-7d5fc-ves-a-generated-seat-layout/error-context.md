# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: vehicle-layout-save.spec.ts >> approved operator saves a generated seat layout
- Location: tests\e2e\vehicle-layout-save.spec.ts:74:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText(/layout v1 \(cap 26\)/i)
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText(/layout v1 \(cap 26\)/i) with timeout 15000ms
  - waiting for getByText(/layout v1 \(cap 26\)/i)

```

```yaml
- banner:
  - link "Maralink":
    - /url: /search
  - link "Find a bus":
    - /url: /search
  - link "My bookings":
    - /url: /bookings
  - button "Travel"
  - button "Work"
  - combobox "Language":
    - option "EN" [selected]
    - option "SW"
  - button "Logout"
- main:
  - heading "Vehicles & Seat Layouts" [level=1]
  - paragraph: "Company: Maralink"
  - textbox "Reg number"
  - spinbutton "Capacity": "4"
  - button "Add vehicle" [disabled]
  - button "Add seat layout"
  - text: Total passenger seats
  - spinbutton "Total passenger seats": "26"
  - text: Door side seats per row (left)
  - spinbutton "Door side seats per row (left)": "3"
  - text: Driver side seats per row (right)
  - spinbutton "Driver side seats per row (right)": "2"
  - text: Back row seats
  - spinbutton "Back row seats": "6"
  - text: Layout name
  - textbox "Layout name": Bus layout
  - paragraph: 4 rows of 5 seats + 6 at the back = 26 passenger seats (28 including driver and assistant).
  - heading "Live preview" [level=2]
  - text: Available Selected Unavailable (held or taken) Driver or crew (not selectable)
  - group "Bus top view seat map":
    - text: Door
    - button "Crew, crew seat, not selectable" [disabled]: Crew
    - button "Crew, crew seat, not selectable" [disabled]: Crew
    - button "Driver, driver seat, not selectable" [disabled]: Driver
    - button "Seat 1, available" [disabled]
    - button "Seat 2, available" [disabled]
    - button "Seat 3, available" [disabled]
    - button "Seat 4, available" [disabled]
    - button "Seat 5, available" [disabled]
    - button "Seat 6, available" [disabled]
    - button "Seat 7, available" [disabled]
    - button "Seat 8, available" [disabled]
    - button "Seat 9, available" [disabled]
    - button "Seat 10, available" [disabled]
    - button "Seat 11, available" [disabled]
    - button "Seat 12, available" [disabled]
    - button "Seat 13, available" [disabled]
    - button "Seat 14, available" [disabled]
    - button "Seat 15, available" [disabled]
    - button "Seat 16, available" [disabled]
    - button "Seat 17, available" [disabled]
    - button "Seat 18, available" [disabled]
    - button "Seat 19, available" [disabled]
    - button "Seat 20, available" [disabled]
    - button "Seat 21, available" [disabled]
    - button "Seat 22, available" [disabled]
    - button "Seat 23, available" [disabled]
    - button "Seat 24, available" [disabled]
    - button "Seat 25, available" [disabled]
    - button "Seat 26, available" [disabled]
  - button "Save seat layout (new version)"
  - paragraph: Seat layout saved (new version).
  - heading "Vehicles" [level=2]
  - list:
    - listitem: ST-001 (cap 2)
    - listitem: P4E-002 (cap 8)
    - listitem: P4E-001 (cap 8)
  - heading "Seat layouts" [level=2]
  - list:
    - listitem: Bus layout v2 (cap 26)
    - listitem: ST v1 (cap 2)
    - listitem: Phase4 E2E 8-seat return coach v1 (cap 8)
    - listitem: Phase4 E2E 8-seat coach v1 (cap 8)
- navigation "Primary":
  - link "Home":
    - /url: /
  - link "Search":
    - /url: /search
  - link "Bookings":
    - /url: /bookings
```

# Test source

```ts
  1  | import { test, expect, type Page } from '@playwright/test';
  2  | import { createTestPrisma } from '../../server/tests/test-database';
  3  | 
  4  | const OPERATOR_PHONE = '+254788888888';
  5  | const COMPANY_NAME = 'Maralink';
  6  | 
  7  | async function getDevCode(page: Page, phone: string): Promise<string> {
  8  |   let code: string | null = null;
  9  |   await expect
  10 |     .poll(
  11 |       async () => {
  12 |         const res = await page.request.get(
  13 |           `/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`,
  14 |         );
  15 |         const body = await res.json();
  16 |         code = body?.data?.code ?? null;
  17 |         return code;
  18 |       },
  19 |       { timeout: 10000 },
  20 |     )
  21 |     .toBeTruthy();
  22 |   return code as unknown as string;
  23 | }
  24 | 
  25 | async function loginWithPhone(page: Page, phone: string, base = 'http://127.0.0.1:5173') {
  26 |   await page.goto(base + '/login');
  27 |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  28 |   await page.getByRole('button', { name: 'Request OTP' }).click();
  29 |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  30 |   const code = await getDevCode(page, phone);
  31 |   await page.getByPlaceholder('OTP code').fill(code);
  32 |   await page.getByRole('button', { name: 'Login' }).click();
  33 |   await expect(page).not.toHaveURL(/\/login$/);
  34 |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  35 | }
  36 | 
  37 | test.beforeAll(async () => {
  38 |   const prisma = createTestPrisma();
  39 |   try {
  40 |     const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
  41 |     const user = await prisma.user.upsert({
  42 |       where: { phone: OPERATOR_PHONE },
  43 |       update: { status: 'ACTIVE' },
  44 |       create: { phone: OPERATOR_PHONE, status: 'ACTIVE' },
  45 |     });
  46 |     let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  47 |     if (!company) {
  48 |       company = await prisma.company.create({ data: { name: COMPANY_NAME, status: 'APPROVED', isMaralink: true } });
  49 |     } else {
  50 |       company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: COMPANY_NAME } });
  51 |     }
  52 |     const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
  53 |     if (!existing) {
  54 |       await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
  55 |     } else {
  56 |       await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
  57 |     }
  58 |     await prisma.session.updateMany({ where: { userId: user.id }, data: { companyId: company.id, role: 'OPERATOR_ADMIN' } });
  59 |   } finally {
  60 |     await prisma.$disconnect();
  61 |   }
  62 | });
  63 | 
  64 | test.beforeEach(async () => {
  65 |   const prisma = createTestPrisma();
  66 |   try {
  67 |     await prisma.otpRequestLog.deleteMany();
  68 |     await prisma.otpCooldown.deleteMany();
  69 |   } finally {
  70 |     await prisma.$disconnect();
  71 |   }
  72 | });
  73 | 
  74 | test('approved operator saves a generated seat layout', async ({ page }) => {
  75 |   await loginWithPhone(page, OPERATOR_PHONE);
  76 |   await page.goto('/vehicles');
  77 |   await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  78 | 
  79 |   // Default inputs: 26 seats, 3+2, back 6 -> valid.
  80 |   await expect(page.getByText(/4 rows of 5 seats \+ 6 at the back/)).toBeVisible();
  81 | 
  82 |   await page.getByRole('button', { name: 'Save seat layout (new version)' }).click();
  83 |   await expect(page.getByText('Seat layout saved (new version).')).toBeVisible();
> 84 |   await expect(page.getByText(/layout v1 \(cap 26\)/i)).toBeVisible();
     |                                                         ^ Error: expect(locator).toBeVisible() failed
  85 | });
  86 | 
```