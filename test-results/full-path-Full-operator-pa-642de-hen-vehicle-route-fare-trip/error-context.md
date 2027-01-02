# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-path.spec.ts >> Full operator path >> register operator, company creation blocked (single-company), then vehicle/route/fare/trip
- Location: tests\e2e\full-path.spec.ts:113:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('banner').getByRole('link', { name: 'Login' })
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('banner').getByRole('link', { name: 'Login' }) with timeout 15000ms
  - waiting for getByRole('banner').getByRole('link', { name: 'Login' })

```

# Test source

```ts
  1   | /* eslint-disable @typescript-eslint/no-explicit-any */
  2   | import { test, expect, type Page } from '@playwright/test';
  3   | import { createTestPrisma } from '../../server/tests/test-database';
  4   | import { ADMIN_BASE, loginAdminWithTotp, loginAdminWithTotpSetup, setupTotpViaApi, generateTotp, ensureTotpEnrolled } from './admin-helpers';
  5   | 
  6   | const ADMIN_PHONE = '+254700000001';
  7   | const ADMIN_REVIEWER_PHONE = '+254700000002';
  8   | const OPERATOR_PHONE = '+254711111111';
  9   | const APPLICANT_PHONE = '+254711111112';
  10  | const COMPANY_NAME = 'Maralink';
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
  31  |   // S4: admin-app roles (OPERATIONS/FINANCE/ADMINISTRATOR) must sign in through admin app with real TOTP.
  32  |   // Passenger/boarding use client app normal login.
  33  |   const prisma = createTestPrisma();
  34  |   let isAdminApp = false;
  35  |   try {
  36  |     await prisma.otpRequestLog.deleteMany({ where: { phone } });
  37  |     await prisma.otpCooldown.deleteMany({ where: { phone } });
  38  |     const u = await prisma.user.findUnique({ where: { phone }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
  39  |     isAdminApp = !!u?.staffAssignments.some((a: any) => ['ADMINISTRATOR','OPERATIONS','FINANCE'].includes(a.role?.name));
  40  |   } finally { await prisma.$disconnect(); }
  41  | 
  42  |   const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
  43  |   const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
  44  |   await page.request.post(otpPath, { data: { phone } });
  45  |   const code = await getDevCode(page, phone);
  46  | 
  47  |   if (!isAdminApp) {
  48  |     const loginRes = await page.request.post(loginPath, { data: { phone, code } });
  49  |     const body = await loginRes.json();
  50  |     const accessToken = body?.data?.accessToken;
  51  |     const refreshToken = body?.data?.refreshToken;
  52  |     if (!accessToken) throw new Error('Login failed: ' + JSON.stringify(body));
  53  |     await page.goto(base + '/login');
  54  |     await page.evaluate(({ at, rt }) => { localStorage.setItem('maralink_token', at); localStorage.setItem('maralink_refresh_token', rt); }, { at: accessToken, rt: refreshToken });
  55  |     await page.goto(base + '/');
  56  |     await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  57  |     return;
  58  |   }
  59  | 
  60  |   // Real TOTP: enroll with known deterministic secret (real encryption + real code verification).
  61  |   const totpSecret = await ensureTotpEnrolled(phone);
  62  |   const loginRes = await page.request.post(loginPath, { data: { phone, code, totpCode: generateTotp(totpSecret) } });
  63  |   const body = await loginRes.json();
  64  |   const accessToken = body?.data?.accessToken as string;
  65  |   const refreshToken = body?.data?.refreshToken as string;
  66  |   if (!accessToken) throw new Error('Admin login failed: ' + JSON.stringify(body));
  67  | 
  68  |   await page.goto(base + '/login');
  69  |   await page.evaluate(({ at, rt }) => { localStorage.setItem('maralink_token', at); localStorage.setItem('maralink_refresh_token', rt); }, { at: accessToken, rt: refreshToken });
  70  |   await page.goto(base + '/');
  71  |   await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
  72  | }
  73  | 
  74  | async function logout(page: Page) {
  75  |   const logoutBtn = page.getByRole('button', { name: 'Logout' });
  76  |   if (await logoutBtn.isVisible().catch(() => false)) {
  77  |     await logoutBtn.click();
  78  |   } else {
  79  |     // Already logged out (API-only step left browser unauthenticated).
  80  |     await page.goto('http://127.0.0.1:5173/');
  81  |   }
> 82  |   await expect(page.getByRole('banner').getByRole('link', { name: 'Login' })).toBeVisible();
      |                                                                               ^ Error: expect(locator).toBeVisible() failed
  83  | }
  84  | 
  85  | test.beforeEach(async () => {
  86  |   // Keep OTP rate-limit state isolated per browser test (test database only).
  87  |   const prisma = createTestPrisma();
  88  |   try {
  89  |     await prisma.otpRequestLog.deleteMany();
  90  |     await prisma.otpCooldown.deleteMany();
  91  |   } finally {
  92  |     await prisma.$disconnect();
  93  |   }
  94  | });
  95  | 
  96  | test.describe('Full operator path', () => {
  97  |   test.beforeAll(async ({ request }) => {
  98  |     const res = await request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_PHONE } });
  99  |     expect(res.ok()).toBeTruthy();
  100 |     // Single-company mode: use pre-seeded Maralink company; assign operator.
  101 |     const prisma = createTestPrisma();
  102 |     try {
  103 |       let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  104 |       if (!company) company = await prisma.company.create({ data: { name: COMPANY_NAME, isMaralink: true, status: 'APPROVED' } });
  105 |       else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: COMPANY_NAME, isMaralink: true } });
  106 |       const user = await prisma.user.upsert({ where: { phone: OPERATOR_PHONE }, update: { status: 'ACTIVE' }, create: { phone: OPERATOR_PHONE, status: 'ACTIVE' } });
  107 |       const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
  108 |       const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
  109 |       if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
  110 |     } finally { await prisma.$disconnect(); }
  111 |   });
  112 | 
  113 |   test('register operator, company creation blocked (single-company), then vehicle/route/fare/trip', async ({
  114 |     page,
  115 |   }) => {
  116 |     // adminSecret no longer needed (S4 flow uses per-step API/admin logins)
  117 |     await test.step('1. register operator', async () => {
  118 |       await loginWithPhone(page, OPERATOR_PHONE);
  119 |       // S4: operator work is done by OPERATIONS role on the Maralink company.
  120 |       const prisma = createTestPrisma();
  121 |       try {
  122 |         const company = await prisma.company.findFirstOrThrow({ where: { isMaralink: true } });
  123 |         const user = await prisma.user.findUniqueOrThrow({ where: { phone: OPERATOR_PHONE } });
  124 |         const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
  125 |         const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
  126 |         if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
  127 |       } finally { await prisma.$disconnect(); }
  128 |     });
  129 | 
  130 |     await test.step('2. company creation is blocked (single-company mode)', async () => {
  131 |       // Removed feature: company creation. Assert blocked server-side (single-company mode).
  132 |       // Use the logged-in operator session from step 1.
  133 |       const token = await page.evaluate(() => localStorage.getItem('maralink_token'));
  134 |       const res = await page.request.post('/api/v1/companies', { data: { name: 'Should Not Exist' }, headers: { Authorization: `Bearer ${token}` } });
  135 |       expect(res.status()).toBe(403);
  136 |     });
  137 | 
  138 |     await test.step('3. admin login (no company approval flow in single-company mode)', async () => {
  139 |       await logout(page);
  140 |       const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
  141 |       void setup.secret;
  142 |       // Company approval flow removed; Maralink company is pre-approved.
  143 |       await page.goto(`${ADMIN_BASE}/companies`);
  144 |       await expect(page.locator('li').filter({ hasText: COMPANY_NAME }).first()).toBeVisible();
  145 |     });
  146 | 
  147 |     await test.step('5. admin uploads document (S4: company_document:write is ADMINISTRATOR)', async () => {
  148 |       // S4: company document upload is ADMINISTRATOR-only.
  149 |       await logout(page);
  150 |       const prisma = createTestPrisma();
  151 |       try {
  152 |         await prisma.otpRequestLog.deleteMany({ where: { phone: ADMIN_PHONE } });
  153 |         await prisma.otpCooldown.deleteMany({ where: { phone: ADMIN_PHONE } });
  154 |       } finally {
  155 |         await prisma.$disconnect();
  156 |       }
  157 | 
  158 |       const adminSecret = await ensureTotpEnrolled(ADMIN_PHONE);
  159 |       await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: ADMIN_PHONE } });
  160 |       const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(ADMIN_PHONE)}`)).json()).data.code;
  161 |       const loginRes = await page.request.post('/api/v1/admin/auth/login', { data: { phone: ADMIN_PHONE, code, totpCode: generateTotp(adminSecret) } });
  162 |       const loginBody = await loginRes.json();
  163 |       const token = loginBody?.data?.accessToken;
  164 |       expect(token, 'admin login: ' + JSON.stringify(loginBody)).toBeTruthy();
  165 |       const companies = (await (await page.request.get('/api/v1/companies', { headers: { Authorization: `Bearer ${token}` } })).json()).data as any[];
  166 |       const company = companies.find((c: any) => c.isMaralink) ?? companies[0];
  167 |       const uploadRes = await page.request.post(`/api/v1/companies/${company.id}/documents`, {
  168 |         headers: { Authorization: `Bearer ${token}` },
  169 |         data: { type: 'registration_certificate', reference: 'REF123' },
  170 |       });
  171 |       expect(uploadRes.status()).toBe(201);
  172 |       await page.goto('http://127.0.0.1:5173/');
  173 |     });
  174 | 
  175 |     await test.step('6. admin verifies document', async () => {
  176 |       // Browser is on main client (not logged in). Admin app session may still be active from step 3.
  177 |       // S4: use a different ADMINISTRATOR than uploader (separation-of-duties safe path).
  178 |       await page.goto(`${ADMIN_BASE}/admin/users`);
  179 |       const adminLogout = page.getByRole('button', { name: 'Logout' });
  180 |       if (await adminLogout.isVisible().catch(() => false)) await adminLogout.click();
  181 |       await page.request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_REVIEWER_PHONE } });
  182 |       const reviewerSecret = await setupTotpViaApi(page, ADMIN_REVIEWER_PHONE);
```