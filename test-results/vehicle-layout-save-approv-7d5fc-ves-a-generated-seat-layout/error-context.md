# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: vehicle-layout-save.spec.ts >> approved operator saves a generated seat layout
- Location: tests\e2e\vehicle-layout-save.spec.ts:75:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Company: Layout Save Operator Co')
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Company: Layout Save Operator Co') with timeout 15000ms
  - waiting for getByText('Company: Layout Save Operator Co')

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
  - paragraph: Forbidden
  - heading "Vehicles" [level=2]
  - list
  - heading "Seat layouts" [level=2]
  - list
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
  3  | import { seedRolesAndPermissions } from '../../server/src/lib/seed-roles';
  4  | 
  5  | const OPERATOR_PHONE = '+254788888888';
  6  | const COMPANY_NAME = 'Layout Save Operator Co';
  7  | 
  8  | async function getDevCode(page: Page, phone: string): Promise<string> {
  9  |   let code: string | null = null;
  10 |   await expect
  11 |     .poll(
  12 |       async () => {
  13 |         const res = await page.request.get(
  14 |           `/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`,
  15 |         );
  16 |         const body = await res.json();
  17 |         code = body?.data?.code ?? null;
  18 |         return code;
  19 |       },
  20 |       { timeout: 10000 },
  21 |     )
  22 |     .toBeTruthy();
  23 |   return code as unknown as string;
  24 | }
  25 | 
  26 | async function loginWithPhone(page: Page, phone: string, base = 'http://127.0.0.1:5173') {
  27 |   await page.goto(base + '/login');
  28 |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  29 |   await page.getByRole('button', { name: 'Request OTP' }).click();
  30 |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  31 |   const code = await getDevCode(page, phone);
  32 |   await page.getByPlaceholder('OTP code').fill(code);
  33 |   await page.getByRole('button', { name: 'Login' }).click();
  34 |   await expect(page).not.toHaveURL(/\/login$/);
  35 |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  36 | }
  37 | 
  38 | test.beforeAll(async () => {
  39 |   const prisma = createTestPrisma();
  40 |   try {
  41 |     await seedRolesAndPermissions(prisma);
  42 |     const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
  43 |     const user = await prisma.user.upsert({
  44 |       where: { phone: OPERATOR_PHONE },
  45 |       update: { status: 'ACTIVE' },
  46 |       create: { phone: OPERATOR_PHONE, status: 'ACTIVE' },
  47 |     });
  48 |     let company = await prisma.company.findFirst({ where: { name: COMPANY_NAME } });
  49 |     if (!company) {
  50 |       company = await prisma.company.create({
  51 |         data: { name: COMPANY_NAME, status: 'APPROVED', isMaralink: false },
  52 |       });
  53 |     } else {
  54 |       await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED' } });
  55 |     }
  56 |     await prisma.staffAssignment.deleteMany({ where: { userId: user.id, companyId: company.id } });
  57 |     await prisma.staffAssignment.create({
  58 |       data: { userId: user.id, companyId: company.id, roleId: role.id, active: true },
  59 |     });
  60 |   } finally {
  61 |     await prisma.$disconnect();
  62 |   }
  63 | });
  64 | 
  65 | test.beforeEach(async () => {
  66 |   const prisma = createTestPrisma();
  67 |   try {
  68 |     await prisma.otpRequestLog.deleteMany();
  69 |     await prisma.otpCooldown.deleteMany();
  70 |   } finally {
  71 |     await prisma.$disconnect();
  72 |   }
  73 | });
  74 | 
  75 | test('approved operator saves a generated seat layout', async ({ page }) => {
  76 |   await loginWithPhone(page, OPERATOR_PHONE);
  77 |   await page.goto('/vehicles');
> 78 |   await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
     |                                                            ^ Error: expect(locator).toBeVisible() failed
  79 | 
  80 |   // Default inputs: 26 seats, 3+2, back 6 -> valid.
  81 |   await expect(page.getByText(/4 rows of 5 seats \+ 6 at the back/)).toBeVisible();
  82 | 
  83 |   await page.getByRole('button', { name: 'Save seat layout (new version)' }).click();
  84 |   await expect(page.getByText('Seat layout saved (new version).')).toBeVisible();
  85 |   await expect(page.getByText(/layout v1 \(cap 26\)/i)).toBeVisible();
  86 | });
  87 | 
```