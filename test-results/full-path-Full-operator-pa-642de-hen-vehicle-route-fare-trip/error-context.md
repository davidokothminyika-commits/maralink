# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-path.spec.ts >> Full operator path >> register operator, company creation blocked (single-company), then vehicle/route/fare/trip
- Location: tests\e2e\full-path.spec.ts:78:3

# Error details

```
Test timeout of 180000ms exceeded.
```

```
Error: locator.fill: Test timeout of 180000ms exceeded.
Call log:
  - waiting for getByPlaceholder('Company name')

```

# Page snapshot

```yaml
- generic [ref=f1e3]:
  - banner [ref=f1e4]:
    - generic [ref=f1e5]:
      - generic [ref=f1e6]:
        - link "Maralink" [ref=f1e7] [cursor=pointer]:
          - /url: /search
        - link "Find a bus" [ref=f1e8] [cursor=pointer]:
          - /url: /search
        - link "My bookings" [ref=f1e9] [cursor=pointer]:
          - /url: /bookings
      - generic [ref=f1e10]:
        - generic "Workspace switch" [ref=f1e11]:
          - button "Travel" [ref=f1e12] [cursor=pointer]
          - button "Work" [ref=f1e13] [cursor=pointer]
        - combobox "Language" [ref=f1e14]:
          - option "EN" [selected]
          - option "SW"
        - button "Logout" [ref=f1e15] [cursor=pointer]
  - main [ref=f1e16]:
    - generic [ref=f1e17]:
      - generic [ref=f1e19]:
        - heading "Operators" [level=1] [ref=f1e20]
        - generic [ref=f1e21]: Create and track operator accounts and approvals.
      - list "Operator list" [ref=f1e22]:
        - listitem [ref=f1e23]:
          - generic [ref=f1e24]:
            - generic [ref=f1e25]:
              - generic [ref=f1e26]: Maralink
              - generic [ref=f1e27]: APPROVED
            - paragraph [ref=f1e32]: "Submitted by: cmycqsdnr00012os4nnicpow5 · 1/1/2027, 11:39:57 AM"
            - paragraph [ref=f1e33]: "Decision by: cmycqsde1001u2o8cfn4lh64p · 1/1/2027, 11:40:01 AM"
  - navigation "Primary" [ref=f1e34]:
    - generic [ref=f1e35]:
      - link "Home" [ref=f1e36] [cursor=pointer]:
        - /url: /
      - link "Search" [ref=f1e37] [cursor=pointer]:
        - /url: /search
      - link "Bookings" [ref=f1e38] [cursor=pointer]:
        - /url: /bookings
```

# Test source

```ts
  1   | ﻿import { test, expect, type Page } from '@playwright/test';
  2   | import { createTestPrisma } from '../../server/tests/test-database';
  3   | import { ADMIN_BASE, loginAdminWithTotp, loginAdminWithTotpSetup } from './admin-helpers';
  4   | 
  5   | const ADMIN_PHONE = '+254700000001';
  6   | const ADMIN_SESSION_PHONE = '+254700000002';
  7   | const OPERATOR_PHONE = '+254711111111';
  8   | const APPLICANT_PHONE = '+254711111112';
  9   | const COMPANY_NAME = 'Maralink';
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
  65  |     // Single-company mode: use pre-seeded Maralink company; assign operator.
  66  |     const prisma = createTestPrisma();
  67  |     try {
  68  |       let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  69  |       if (!company) company = await prisma.company.create({ data: { name: COMPANY_NAME, isMaralink: true, status: 'APPROVED' } });
  70  |       else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: COMPANY_NAME } });
  71  |       const user = await prisma.user.upsert({ where: { phone: OPERATOR_PHONE }, update: { status: 'ACTIVE' }, create: { phone: OPERATOR_PHONE, status: 'ACTIVE' } });
  72  |       const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
  73  |       const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
  74  |       if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
  75  |     } finally { await prisma.$disconnect(); }
  76  |   });
  77  | 
  78  |   test('register operator, company creation blocked (single-company), then vehicle/route/fare/trip', async ({
  79  |     page,
  80  |   }) => {
  81  |     let adminSecret = '';
  82  |     await test.step('1. register operator', async () => {
  83  |       await loginWithPhone(page, OPERATOR_PHONE);
  84  |     });
  85  | 
  86  |     await test.step('2. company creation is blocked (single-company mode)', async () => {
  87  |       // Removed feature: company creation. Assert blocked.
  88  |       await page.goto('/companies');
  89  |       const nameInput = page.getByPlaceholder('Company name');
  90  |       if (await nameInput.count() > 0) {
> 91  |         await nameInput.fill('Should Not Exist');
      |                         ^ Error: locator.fill: Test timeout of 180000ms exceeded.
  92  |         await page.getByRole('button', { name: 'Create' }).click();
  93  |         await expect(page.getByText(/Company creation is disabled|disabled in single-company mode/i)).toBeVisible();
  94  |       } else {
  95  |         // Create-company UI hidden in single-company mode.
  96  |         await expect(page.getByRole('button', { name: 'Create' })).toHaveCount(0);
  97  |       }
  98  |     });
  99  | 
  100 |     await test.step('3. admin login (no company approval flow in single-company mode)', async () => {
  101 |       await logout(page);
  102 |       const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
  103 |       adminSecret = setup.secret;
  104 |       // Company approval flow removed; Maralink company is pre-approved.
  105 |       await page.goto(`${ADMIN_BASE}/companies`);
  106 |       await expect(page.getByText(COMPANY_NAME)).toBeVisible();
  107 |     });
  108 | 
  109 |     await test.step('5. operator uploads document', async () => {
  110 |       await logout(page);
  111 |       await loginWithPhone(page, OPERATOR_PHONE);
  112 |       await page.goto('/documents');
  113 |       await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  114 |       await page.getByPlaceholder('Reference').fill('REF123');
  115 |       await page.getByRole('button', { name: 'Upload' }).click();
  116 |       await expect(page.getByText('Document uploaded')).toBeVisible();
  117 |       await expect(page.locator('li', { hasText: 'registration_certificate' })).toContainText(
  118 |         'PENDING',
  119 |       );
  120 |     });
  121 | 
  122 |     await test.step('6. admin verifies document', async () => {
  123 |       await logout(page);
  124 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  125 |       await page.goto(`${ADMIN_BASE}/documents`);
  126 |       const item = page.locator('li', { hasText: 'registration_certificate' }).first();
  127 |       await expect(item).toBeVisible();
  128 |       await expect(item).toContainText('REF123');
  129 |       await item.getByRole('button', { name: 'Review' }).click();
  130 |       await expect(page.getByText('Document review done')).toBeVisible();
  131 |       await expect(item).toContainText('UNDER_REVIEW');
  132 |       await item.getByRole('button', { name: 'Verify' }).click();
  133 |       await expect(page.getByText('Document verify done')).toBeVisible();
  134 |       await expect(item).toContainText('VERIFIED');
  135 |     });
  136 | 
  137 |     await test.step('7. operator adds vehicle and seat layout', async () => {
  138 |       await logout(page);
  139 |       await loginWithPhone(page, OPERATOR_PHONE);
  140 |       await page.goto('/vehicles');
  141 |       await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
  142 |       await page.getByLabel('Reg number').fill('KBB 123X');
  143 |       await page.getByRole('button', { name: 'Add vehicle' }).click();
  144 |       await expect(page.getByText('Vehicle added')).toBeVisible();
  145 |       await expect(page.getByText('KBB 123X (cap 4)')).toBeVisible();
  146 |       await page.getByRole('button', { name: 'Add seat layout' }).click();
  147 |       await expect(page.getByText('Seat layout added')).toBeVisible();
  148 |       await expect(page.getByText(/Layout v1 \(cap 4\)/)).toBeVisible();
  149 |     });
  150 | 
  151 |     await test.step('8. operator creates and submits route', async () => {
  152 |       await page.goto('/routes');
  153 |       await expect(page.getByLabel('Origin')).toBeVisible();
  154 |       await expect(page.getByLabel('Origin').locator('option', { hasText: 'Nairobi' })).toHaveCount(
  155 |         1,
  156 |       );
  157 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  158 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
  159 |       await page.getByRole('button', { name: 'Create route' }).click();
  160 |       await expect(page.getByText('Route created')).toBeVisible();
  161 |       const item = page.locator('li', { hasText: 'Nairobi â†’ Kisumu' });
  162 |       await expect(item).toBeVisible();
  163 |       await item.getByRole('button', { name: 'Submit' }).click();
  164 |       await expect(page.getByText('Route submit done')).toBeVisible();
  165 |       await expect(item).toContainText('SUBMITTED');
  166 |     });
  167 | 
  168 |     await test.step('9. admin reviews and approves route', async () => {
  169 |       await logout(page);
  170 |       await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
  171 |       await page.goto(`${ADMIN_BASE}/routes`);
  172 |       const item = page.locator('li', { hasText: 'Nairobi â†’ Kisumu' }).first();
  173 |       await expect(item).toBeVisible();
  174 |       await item.getByRole('button', { name: 'Review' }).click();
  175 |       await expect(page.getByText('Route review done')).toBeVisible();
  176 |       await expect(item).toContainText('UNDER_REVIEW');
  177 |       await item.getByRole('button', { name: 'Approve' }).click();
  178 |       await expect(page.getByText('Route approve done')).toBeVisible();
  179 |       await expect(item).toContainText('APPROVED');
  180 |     });
  181 | 
  182 |     await test.step('10. operator creates and submits fare', async () => {
  183 |       await logout(page);
  184 |       await loginWithPhone(page, OPERATOR_PHONE);
  185 |       await page.goto('/fares');
  186 |       await expect(
  187 |         page.getByLabel('Route').locator('option', { hasText: 'Nairobiâ†’Kisumu' }),
  188 |       ).toHaveCount(1);
  189 |       await page.getByLabel('Route').selectOption({ label: 'Nairobiâ†’Kisumu' });
  190 |       await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
  191 |       await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
```