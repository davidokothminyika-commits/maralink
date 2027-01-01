# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-path.spec.ts >> Full operator path >> register operator, apply, upload document, approve, vehicle, route, fare, trip
- Location: tests\e2e\full-path.spec.ts:67:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Company created. Complete onboarding and wait for Maralink approval.')
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Company created. Complete onboarding and wait for Maralink approval.') with timeout 15000ms
  - waiting for getByText('Company created. Complete onboarding and wait for Maralink approval.')

```

```yaml
- banner:
  - link "Maralink":
    - /url: /search
  - link "Find a bus":
    - /url: /search
  - link "My bookings":
    - /url: /bookings
  - combobox "Language":
    - option "EN" [selected]
    - option "SW"
  - button "Logout"
- main:
  - heading "Operators" [level=1]
  - text: Create and track operator accounts and approvals.
  - heading "Register your bus company" [level=2]
  - text: Operator name
  - textbox "Operator name":
    - /placeholder: Company name
    - text: E2E Operator Co
  - button "Create"
  - alert: Company creation is disabled in single-company mode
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
  1   | import { test, expect, type Page } from '@playwright/test';
  2   | import { createTestPrisma } from '../../server/tests/test-database';
  3   | import { ADMIN_BASE, loginAdminWithTotp, loginAdminWithTotpSetup } from './admin-helpers';
  4   | 
  5   | const ADMIN_PHONE = '+254700000001';
  6   | const ADMIN_SESSION_PHONE = '+254700000002';
  7   | const OPERATOR_PHONE = '+254711111111';
  8   | const APPLICANT_PHONE = '+254711111112';
  9   | const COMPANY_NAME = 'E2E Operator Co';
  10  | const APPLICANT_COMPANY = 'Pre Approval Co';
  11  | 
  12  | async function getDevCode(page: Page, phone: string): Promise<string> {
  13  |   let code: string | null = null;
  14  |   await expect
  15  |     .poll(
  16  |       async () => {
  17  |         const res = await page.request.get(
  18  |           `/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`,
  19  |         );
  20  |         const body = await res.json();
  21  |         code = body?.data?.code ?? null;
  22  |         return code;
  23  |       },
  24  |       { timeout: 10000 },
  25  |     )
  26  |     .toBeTruthy();
  27  |   return code as unknown as string;
  28  | }
  29  | 
  30  | async function loginWithPhone(page: Page, phone: string, base = 'http://127.0.0.1:5173') {
  31  |   await page.goto(base + '/login');
  32  |   await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  33  |   await page.getByRole('button', { name: 'Request OTP' }).click();
  34  |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  35  |   const code = await getDevCode(page, phone);
  36  |   await page.getByPlaceholder('OTP code').fill(code);
  37  |   await page.getByRole('button', { name: 'Login' }).click();
  38  |   // Deliberate change: login lands on role start page (plain user -> /search).
  39  |   await expect(page).not.toHaveURL(/\/login$/);
  40  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  41  | }
  42  | 
  43  | async function logout(page: Page) {
  44  |   await page.getByRole('button', { name: 'Logout' }).click();
  45  |   await expect(page).toHaveURL(/\/login$/);
  46  |   // Header + bottom nav both render Login when logged out; assert header link specifically.
  47  |   await expect(page.getByRole('banner').getByRole('link', { name: 'Login' })).toBeVisible();
  48  | }
  49  | 
  50  | test.beforeEach(async () => {
  51  |   // Keep OTP rate-limit state isolated per browser test (test database only).
  52  |   const prisma = createTestPrisma();
  53  |   try {
  54  |     await prisma.otpRequestLog.deleteMany();
  55  |     await prisma.otpCooldown.deleteMany();
  56  |   } finally {
  57  |     await prisma.$disconnect();
  58  |   }
  59  | });
  60  | 
  61  | test.describe('Full operator path', () => {
  62  |   test.beforeAll(async ({ request }) => {
  63  |     const res = await request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_PHONE } });
  64  |     expect(res.ok()).toBeTruthy();
  65  |   });
  66  | 
  67  |   test('register operator, apply, upload document, approve, vehicle, route, fare, trip', async ({
  68  |     page,
  69  |   }) => {
  70  |     let adminSecret = '';
  71  |     await test.step('1. register operator', async () => {
  72  |       await loginWithPhone(page, OPERATOR_PHONE);
  73  |     });
  74  | 
  75  |     await test.step('2. apply: create company and see it in the list', async () => {
  76  |       await page.goto('/companies');
  77  |       await page.getByPlaceholder('Company name').fill(COMPANY_NAME);
  78  |       await page.getByRole('button', { name: 'Create' }).click();
  79  |       // Deliberate change: clearer success/status message after registration.
  80  |       await expect(
  81  |         page.getByText('Company created. Complete onboarding and wait for Maralink approval.'),
> 82  |       ).toBeVisible();
      |         ^ Error: expect(locator).toBeVisible() failed
  83  |       await expect(page.locator('li', { hasText: COMPANY_NAME })).toBeVisible();
  84  |     });
  85  | 
  86  |     await test.step('3. operator submits company', async () => {
  87  |       const item = page.locator('li', { hasText: COMPANY_NAME });
  88  |       await item.getByRole('button', { name: 'Submit' }).click();
  89  |       await expect(page.getByText('Company submit done')).toBeVisible();
  90  |       await expect(item).toContainText('SUBMITTED');
  91  |     });
  92  | 
  93  |     await test.step('4. admin reviews and approves company', async () => {
  94  |       await logout(page);
  95  |       const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
  96  |       adminSecret = setup.secret;
  97  |       await page.goto(`${ADMIN_BASE}/companies`);
  98  |       const item = page.locator('li', { hasText: COMPANY_NAME });
  99  |       await expect(item).toBeVisible();
  100 |       await item.getByRole('button', { name: 'Review' }).click();
  101 |       await expect(page.getByText('Company review done')).toBeVisible();
  102 |       await expect(item).toContainText('UNDER_REVIEW');
  103 |       await item.getByRole('button', { name: 'Approve' }).click();
  104 |       await expect(page.getByText('Company approve done')).toBeVisible();
  105 |       await expect(item).toContainText('APPROVED');
  106 |     });
  107 | 
  108 |     await test.step('5. operator uploads document', async () => {
  109 |       await logout(page);
  110 |       await loginWithPhone(page, OPERATOR_PHONE);
  111 |       await page.goto('/documents');
  112 |       await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  113 |       await page.getByPlaceholder('Reference').fill('REF123');
  114 |       await page.getByRole('button', { name: 'Upload' }).click();
  115 |       await expect(page.getByText('Document uploaded')).toBeVisible();
  116 |       await expect(page.locator('li', { hasText: 'registration_certificate' })).toContainText(
  117 |         'PENDING',
  118 |       );
  119 |     });
  120 | 
  121 |     await test.step('6. admin verifies document', async () => {
  122 |       await logout(page);
  123 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  124 |       await page.goto(`${ADMIN_BASE}/documents`);
  125 |       const item = page.locator('li', { hasText: 'registration_certificate' }).first();
  126 |       await expect(item).toBeVisible();
  127 |       await expect(item).toContainText('REF123');
  128 |       await item.getByRole('button', { name: 'Review' }).click();
  129 |       await expect(page.getByText('Document review done')).toBeVisible();
  130 |       await expect(item).toContainText('UNDER_REVIEW');
  131 |       await item.getByRole('button', { name: 'Verify' }).click();
  132 |       await expect(page.getByText('Document verify done')).toBeVisible();
  133 |       await expect(item).toContainText('VERIFIED');
  134 |     });
  135 | 
  136 |     await test.step('7. operator adds vehicle and seat layout', async () => {
  137 |       await logout(page);
  138 |       await loginWithPhone(page, OPERATOR_PHONE);
  139 |       await page.goto('/vehicles');
  140 |       await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  141 |       await page.getByLabel('Reg number').fill('KBB 123X');
  142 |       await page.getByRole('button', { name: 'Add vehicle' }).click();
  143 |       await expect(page.getByText('Vehicle added')).toBeVisible();
  144 |       await expect(page.getByText('KBB 123X (cap 4)')).toBeVisible();
  145 |       await page.getByRole('button', { name: 'Add seat layout' }).click();
  146 |       await expect(page.getByText('Seat layout added')).toBeVisible();
  147 |       await expect(page.getByText(/Layout v1 \(cap 4\)/)).toBeVisible();
  148 |     });
  149 | 
  150 |     await test.step('8. operator creates and submits route', async () => {
  151 |       await page.goto('/routes');
  152 |       await expect(page.getByLabel('Origin')).toBeVisible();
  153 |       await expect(page.getByLabel('Origin').locator('option', { hasText: 'Nairobi' })).toHaveCount(
  154 |         1,
  155 |       );
  156 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  157 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  158 |       await page.getByRole('button', { name: 'Create route' }).click();
  159 |       await expect(page.getByText('Route created')).toBeVisible();
  160 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' });
  161 |       await expect(item).toBeVisible();
  162 |       await item.getByRole('button', { name: 'Submit' }).click();
  163 |       await expect(page.getByText('Route submit done')).toBeVisible();
  164 |       await expect(item).toContainText('SUBMITTED');
  165 |     });
  166 | 
  167 |     await test.step('9. admin reviews and approves route', async () => {
  168 |       await logout(page);
  169 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  170 |       await page.goto(`${ADMIN_BASE}/routes`);
  171 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
  172 |       await expect(item).toBeVisible();
  173 |       await item.getByRole('button', { name: 'Review' }).click();
  174 |       await expect(page.getByText('Route review done')).toBeVisible();
  175 |       await expect(item).toContainText('UNDER_REVIEW');
  176 |       await item.getByRole('button', { name: 'Approve' }).click();
  177 |       await expect(page.getByText('Route approve done')).toBeVisible();
  178 |       await expect(item).toContainText('APPROVED');
  179 |     });
  180 | 
  181 |     await test.step('10. operator creates and submits fare', async () => {
  182 |       await logout(page);
```