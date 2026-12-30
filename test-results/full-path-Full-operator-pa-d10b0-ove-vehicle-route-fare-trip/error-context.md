# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-path.spec.ts >> Full operator path >> register operator, apply, upload document, approve, vehicle, route, fare, trip
- Location: tests\e2e\full-path.spec.ts:69:3

# Error details

```
Test timeout of 180000ms exceeded.
```

```
Error: locator.click: Test timeout of 180000ms exceeded.
Call log:
  - waiting for locator('li').filter({ hasText: 'E2E Operator Co' }).getByRole('button', { name: 'Review' })

```

# Test source

```ts
  1   | import { test, expect, type Page } from '@playwright/test';
  2   | import { createTestPrisma } from '../../server/tests/test-database';
  3   | import {
  4   |   ADMIN_BASE,
  5   |   loginAdminWithTotp,
  6   |   loginAdminWithTotpSetup,
  7   | } from './admin-helpers';
  8   | 
  9   | const ADMIN_PHONE = '+254700000001';
  10  | const ADMIN_SESSION_PHONE = '+254700000002';
  11  | const OPERATOR_PHONE = '+254711111111';
  12  | const APPLICANT_PHONE = '+254711111112';
  13  | const COMPANY_NAME = 'E2E Operator Co';
  14  | const APPLICANT_COMPANY = 'Pre Approval Co';
  15  | 
  16  | async function getDevCode(page: Page, phone: string): Promise<string> {
  17  |   let code: string | null = null;
  18  |   await expect
  19  |     .poll(async () => {
  20  |       const res = await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
  21  |       const body = await res.json();
  22  |       code = body?.data?.code ?? null;
  23  |       return code;
  24  |     }, { timeout: 10000 })
  25  |     .toBeTruthy();
  26  |   return code as unknown as string;
  27  | }
  28  | 
  29  | async function loginWithPhone(page: Page, phone: string, base = 'http://127.0.0.1:5173') {
  30  |   await page.goto(base + '/login');
  31  |   await page.getByPlaceholder('Phone (+254...)').fill(phone);
  32  |   await page.getByRole('button', { name: 'Request OTP' }).click();
  33  |   await expect(page.getByText('Enter the code sent to')).toBeVisible();
  34  |   const code = await getDevCode(page, phone);
  35  |   await page.getByPlaceholder('OTP code').fill(code);
  36  |   await page.getByRole('button', { name: 'Login' }).click();
  37  |   await expect(page).toHaveURL(base + '/');
  38  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  39  | }
  40  | 
  41  | async function logout(page: Page) {
  42  |   await page.getByRole('button', { name: 'Logout' }).click();
  43  |   await expect(page.getByRole('link', { name: 'Login' })).toBeVisible();
  44  | }
  45  | 
  46  | async function selectCompany(page: Page, name: string) {
  47  |   const select = page.getByLabel('Company');
  48  |   await expect(select).toBeVisible();
  49  |   await select.selectOption({ label: name });
  50  | }
  51  | 
  52  | test.beforeEach(async () => {
  53  |   // Keep OTP rate-limit state isolated per browser test (test database only).
  54  |   const prisma = createTestPrisma();
  55  |   try {
  56  |     await prisma.otpRequestLog.deleteMany();
  57  |     await prisma.otpCooldown.deleteMany();
  58  |   } finally {
  59  |     await prisma.$disconnect();
  60  |   }
  61  | });
  62  | 
  63  | test.describe('Full operator path', () => {
  64  |   test.beforeAll(async ({ request }) => {
  65  |     const res = await request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_PHONE } });
  66  |     expect(res.ok()).toBeTruthy();
  67  |   });
  68  | 
  69  |   test('register operator, apply, upload document, approve, vehicle, route, fare, trip', async ({ page }) => {
  70  |     let adminSecret = '';
  71  |     await test.step('1. register operator', async () => {
  72  |       await loginWithPhone(page, OPERATOR_PHONE);
  73  |     });
  74  | 
  75  |     await test.step('2. apply: create company and see it in the list', async () => {
  76  |       await page.goto('/companies');
  77  |       await page.getByPlaceholder('Company name').fill(COMPANY_NAME);
  78  |       await page.getByRole('button', { name: 'Create' }).click();
  79  |       await expect(page.getByText('Company created')).toBeVisible();
  80  |       await expect(page.locator('li', { hasText: COMPANY_NAME })).toBeVisible();
  81  |     });
  82  | 
  83  |     await test.step('3. operator submits company', async () => {
  84  |       const item = page.locator('li', { hasText: COMPANY_NAME });
  85  |       await item.getByRole('button', { name: 'Submit' }).click();
  86  |       await expect(page.getByText('Company submit done')).toBeVisible();
  87  |       await expect(item).toContainText('SUBMITTED');
  88  |     });
  89  | 
  90  |     await test.step('4. admin reviews and approves company', async () => {
  91  |       await logout(page);
  92  |       const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
  93  |       adminSecret = setup.secret;
  94  |       await page.goto(`${ADMIN_BASE}/companies`);
  95  |       const item = page.locator('li', { hasText: COMPANY_NAME });
> 96  |       await item.getByRole('button', { name: 'Review' }).click();
      |                                                          ^ Error: locator.click: Test timeout of 180000ms exceeded.
  97  |       await expect(page.getByText('Company review done')).toBeVisible();
  98  |       await expect(item).toContainText('UNDER_REVIEW');
  99  |       await item.getByRole('button', { name: 'Approve' }).click();
  100 |       await expect(page.getByText('Company approve done')).toBeVisible();
  101 |       await expect(item).toContainText('APPROVED');
  102 |     });
  103 | 
  104 |     await test.step('5. operator uploads document', async () => {
  105 |       await logout(page);
  106 |       await loginWithPhone(page, OPERATOR_PHONE);
  107 |       await page.goto('/documents');
  108 |       await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  109 |       await page.getByPlaceholder('Reference').fill('REF123');
  110 |       await page.getByRole('button', { name: 'Upload' }).click();
  111 |       await expect(page.getByText('Document uploaded')).toBeVisible();
  112 |       await expect(page.locator('li', { hasText: 'registration_certificate' })).toContainText('PENDING');
  113 |     });
  114 | 
  115 |     await test.step('6. admin verifies document', async () => {
  116 |       await logout(page);
  117 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  118 |       await page.goto(`${ADMIN_BASE}/documents`);
  119 |       await selectCompany(page, COMPANY_NAME);
  120 |       const item = page.locator('li', { hasText: 'registration_certificate' }).first();
  121 |       await expect(item).toContainText('REF123');
  122 |       await item.getByRole('button', { name: 'Review' }).click();
  123 |       await expect(page.getByText('Document review done')).toBeVisible();
  124 |       await expect(item).toContainText('UNDER_REVIEW');
  125 |       await item.getByRole('button', { name: 'Verify' }).click();
  126 |       await expect(page.getByText('Document verify done')).toBeVisible();
  127 |       await expect(item).toContainText('VERIFIED');
  128 |     });
  129 | 
  130 |     await test.step('7. operator adds vehicle and seat layout', async () => {
  131 |       await logout(page);
  132 |       await loginWithPhone(page, OPERATOR_PHONE);
  133 |       await page.goto('/vehicles');
  134 |       await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  135 |       await page.getByLabel('Reg number').fill('KBB 123X');
  136 |       await page.getByRole('button', { name: 'Add vehicle' }).click();
  137 |       await expect(page.getByText('Vehicle added')).toBeVisible();
  138 |       await expect(page.getByText('KBB 123X (cap 4)')).toBeVisible();
  139 |       await page.getByRole('button', { name: 'Add seat layout' }).click();
  140 |       await expect(page.getByText('Seat layout added')).toBeVisible();
  141 |       await expect(page.getByText(/Layout v1 \(cap 4\)/)).toBeVisible();
  142 |     });
  143 | 
  144 |     await test.step('8. operator creates and submits route', async () => {
  145 |       await page.goto('/routes');
  146 |       await expect(page.getByLabel('Origin')).toBeVisible();
  147 |       await expect(page.getByLabel('Origin').locator('option', { hasText: 'Nairobi' })).toHaveCount(1);
  148 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  149 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  150 |       await page.getByRole('button', { name: 'Create route' }).click();
  151 |       await expect(page.getByText('Route created')).toBeVisible();
  152 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' });
  153 |       await expect(item).toBeVisible();
  154 |       await item.getByRole('button', { name: 'Submit' }).click();
  155 |       await expect(page.getByText('Route submit done')).toBeVisible();
  156 |       await expect(item).toContainText('SUBMITTED');
  157 |     });
  158 | 
  159 |     await test.step('9. admin reviews and approves route', async () => {
  160 |       await logout(page);
  161 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  162 |       await page.goto(`${ADMIN_BASE}/routes`);
  163 |       await selectCompany(page, COMPANY_NAME);
  164 |       const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
  165 |       await expect(item).toBeVisible();
  166 |       await item.getByRole('button', { name: 'Review' }).click();
  167 |       await expect(page.getByText('Route review done')).toBeVisible();
  168 |       await expect(item).toContainText('UNDER_REVIEW');
  169 |       await item.getByRole('button', { name: 'Approve' }).click();
  170 |       await expect(page.getByText('Route approve done')).toBeVisible();
  171 |       await expect(item).toContainText('APPROVED');
  172 |     });
  173 | 
  174 |     await test.step('10. operator creates and submits fare', async () => {
  175 |       await logout(page);
  176 |       await loginWithPhone(page, OPERATOR_PHONE);
  177 |       await page.goto('/fares');
  178 |       await expect(page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' })).toHaveCount(1);
  179 |       await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
  180 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  181 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  182 |       await page.getByLabel('Amount (KES)').fill('1500');
  183 |       await page.getByRole('button', { name: 'Create fare' }).click();
  184 |       await expect(page.getByText('Fare created')).toBeVisible();
  185 |       const item = page.locator('li', { hasText: 'KES 1500' });
  186 |       await expect(item).toBeVisible();
  187 |       await item.getByRole('button', { name: 'Submit' }).click();
  188 |       await expect(page.getByText('Fare submit done')).toBeVisible();
  189 |       await expect(item).toContainText('SUBMITTED');
  190 |     });
  191 | 
  192 |     await test.step('11. admin reviews and approves fare', async () => {
  193 |       await logout(page);
  194 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  195 |       await page.goto(`${ADMIN_BASE}/fares`);
  196 |       await selectCompany(page, COMPANY_NAME);
```