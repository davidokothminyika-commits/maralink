/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';
import { ADMIN_BASE, loginAdminWithTotp, loginAdminWithTotpSetup, setupTotpViaApi } from './admin-helpers';

const ADMIN_PHONE = '+254700000001';
const ADMIN_REVIEWER_PHONE = '+254700000002';
const OPERATOR_PHONE = '+254711111111';
const APPLICANT_PHONE = '+254711111112';
const COMPANY_NAME = 'Maralink';

async function getDevCode(page: Page, phone: string): Promise<string> {
  let code: string | null = null;
  await expect
    .poll(
      async () => {
        const res = await page.request.get(
          `/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`,
        );
        const body = await res.json();
        code = body?.data?.code ?? null;
        return code;
      },
      { timeout: 10000 },
    )
    .toBeTruthy();
  return code as unknown as string;
}

async function loginWithPhone(page: Page, phone: string, base = 'http://127.0.0.1:5173') {
  // S4: admin-app roles (OPERATIONS/FINANCE/ADMINISTRATOR) must sign in through admin app with TOTP.
  // For e2e on main client we use API login + token injection.
  const prisma = createTestPrisma();
  let isAdminApp = false;
  try {
    await prisma.otpRequestLog.deleteMany({ where: { phone } });
    await prisma.otpCooldown.deleteMany({ where: { phone } });
    const u = await prisma.user.findUnique({ where: { phone }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
    isAdminApp = !!u?.staffAssignments.some((a: any) => ['ADMINISTRATOR','OPERATIONS','FINANCE'].includes(a.role?.name));
    if (isAdminApp) await prisma.user.updateMany({ where: { phone }, data: { totpEnabled: false } as any });
  } finally { await prisma.$disconnect(); }
  const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
  const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
  await page.request.post(otpPath, { data: { phone } });
  const code = await getDevCode(page, phone);
  const loginRes = await page.request.post(loginPath, { data: { phone, code } });
  const body = await loginRes.json();
  const accessToken = body?.data?.accessToken;
  const refreshToken = body?.data?.refreshToken;
  if (!accessToken) throw new Error('Login failed: ' + JSON.stringify(body));
  if (isAdminApp) { const p2 = createTestPrisma(); try { await p2.user.updateMany({ where: { phone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
  await page.goto(base + '/login');
  await page.evaluate(({ at, rt }) => { localStorage.setItem('maralink_token', at); localStorage.setItem('maralink_refresh_token', rt); }, { at: accessToken, rt: refreshToken });
  await page.goto(base + '/');
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

async function logout(page: Page) {
  const logoutBtn = page.getByRole('button', { name: 'Logout' });
  if (await logoutBtn.isVisible().catch(() => false)) {
    await logoutBtn.click();
  } else {
    // Already logged out (API-only step left browser unauthenticated).
    await page.goto('http://127.0.0.1:5173/');
  }
  await expect(page.getByRole('banner').getByRole('link', { name: 'Login' })).toBeVisible();
}

test.beforeEach(async () => {
  // Keep OTP rate-limit state isolated per browser test (test database only).
  const prisma = createTestPrisma();
  try {
    await prisma.otpRequestLog.deleteMany();
    await prisma.otpCooldown.deleteMany();
  } finally {
    await prisma.$disconnect();
  }
});

test.describe('Full operator path', () => {
  test.beforeAll(async ({ request }) => {
    const res = await request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_PHONE } });
    expect(res.ok()).toBeTruthy();
    // Single-company mode: use pre-seeded Maralink company; assign operator.
    const prisma = createTestPrisma();
    try {
      let company = await prisma.company.findFirst({ where: { isMaralink: true } });
      if (!company) company = await prisma.company.create({ data: { name: COMPANY_NAME, isMaralink: true, status: 'APPROVED' } });
      else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: COMPANY_NAME, isMaralink: true } });
      const user = await prisma.user.upsert({ where: { phone: OPERATOR_PHONE }, update: { status: 'ACTIVE' }, create: { phone: OPERATOR_PHONE, status: 'ACTIVE' } });
      const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
      const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
      if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
    } finally { await prisma.$disconnect(); }
  });

  test('register operator, company creation blocked (single-company), then vehicle/route/fare/trip', async ({
    page,
  }) => {
    // adminSecret no longer needed (S4 flow uses per-step API/admin logins)
    await test.step('1. register operator', async () => {
      await loginWithPhone(page, OPERATOR_PHONE);
      // S4: operator work is done by OPERATIONS role on the Maralink company.
      const prisma = createTestPrisma();
      try {
        const company = await prisma.company.findFirstOrThrow({ where: { isMaralink: true } });
        const user = await prisma.user.findUniqueOrThrow({ where: { phone: OPERATOR_PHONE } });
        const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
        const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
        if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
      } finally { await prisma.$disconnect(); }
    });

    await test.step('2. company creation is blocked (single-company mode)', async () => {
      // Removed feature: company creation. Assert blocked server-side (single-company mode).
      // UI may vary by role; enforcement is server 403.
      const prisma = createTestPrisma();
      let isAdminApp = false;
      try {
        await prisma.otpRequestLog.deleteMany({ where: { phone: OPERATOR_PHONE } });
        await prisma.otpCooldown.deleteMany({ where: { phone: OPERATOR_PHONE } });
        const u = await prisma.user.findUnique({ where: { phone: OPERATOR_PHONE }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
        isAdminApp = !!u?.staffAssignments.some((a: any) => ['ADMINISTRATOR','OPERATIONS','FINANCE'].includes(a.role?.name));
        if (isAdminApp) await prisma.user.updateMany({ where: { phone: OPERATOR_PHONE }, data: { totpEnabled: false } as any });
      } finally { await prisma.$disconnect(); }
      const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
      const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
      await page.request.post(otpPath, { data: { phone: OPERATOR_PHONE } });
      const codeRes = await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(OPERATOR_PHONE)}`);
      const code = (await codeRes.json()).data.code;
      const loginRes = await page.request.post(loginPath, { data: { phone: OPERATOR_PHONE, code } });
      const loginBody = await loginRes.json();
      const token = loginBody?.data?.accessToken;
      expect(token, 'login: ' + JSON.stringify(loginBody)).toBeTruthy();
      if (isAdminApp) { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: OPERATOR_PHONE }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const res = await page.request.post('/api/v1/companies', { data: { name: 'Should Not Exist' }, headers: { Authorization: `Bearer ${token}` } });
      expect(res.status()).toBe(403);
    });

    await test.step('3. admin login (no company approval flow in single-company mode)', async () => {
      await logout(page);
      const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
      void setup.secret;
      // Company approval flow removed; Maralink company is pre-approved.
      await page.goto(`${ADMIN_BASE}/companies`);
      await expect(page.locator('li').filter({ hasText: COMPANY_NAME }).first()).toBeVisible();
    });

    await test.step('5. admin uploads document (S4: company_document:write is ADMINISTRATOR)', async () => {
      // S4: company document upload is ADMINISTRATOR-only.
      await logout(page);
      const prisma = createTestPrisma();
      try {
        await prisma.otpRequestLog.deleteMany({ where: { phone: ADMIN_PHONE } });
        await prisma.otpCooldown.deleteMany({ where: { phone: ADMIN_PHONE } });
      } finally {
        await prisma.$disconnect();
      }
      { const p0=createTestPrisma(); try { await p0.user.updateMany({ where: { phone: ADMIN_PHONE }, data: { totpEnabled: false } as any }); } finally { await p0.$disconnect(); } }
      await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: ADMIN_PHONE } });
      const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(ADMIN_PHONE)}`)).json()).data.code;
      const loginRes = await page.request.post('/api/v1/admin/auth/login', { data: { phone: ADMIN_PHONE, code } });
      const loginBody = await loginRes.json();
      const token = loginBody?.data?.accessToken;
      expect(token, 'admin login: ' + JSON.stringify(loginBody)).toBeTruthy();
      { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: ADMIN_PHONE }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const companies = (await (await page.request.get('/api/v1/companies', { headers: { Authorization: `Bearer ${token}` } })).json()).data as any[];
      const company = companies.find((c: any) => c.isMaralink) ?? companies[0];
      const uploadRes = await page.request.post(`/api/v1/companies/${company.id}/documents`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { type: 'registration_certificate', reference: 'REF123' },
      });
      expect(uploadRes.status()).toBe(201);
      await page.goto('http://127.0.0.1:5173/');
    });

    await test.step('6. admin verifies document', async () => {
      // Browser is on main client (not logged in). Admin app session may still be active from step 3.
      // S4: use a different ADMINISTRATOR than uploader (separation-of-duties safe path).
      await page.goto(`${ADMIN_BASE}/admin/users`);
      const adminLogout = page.getByRole('button', { name: 'Logout' });
      if (await adminLogout.isVisible().catch(() => false)) await adminLogout.click();
      await page.request.post('/api/v1/dev/bootstrap-admin', { data: { phone: ADMIN_REVIEWER_PHONE } });
      const reviewerSecret = await setupTotpViaApi(page, ADMIN_REVIEWER_PHONE);
      await loginAdminWithTotp(page, ADMIN_REVIEWER_PHONE, reviewerSecret);
      await page.goto(`${ADMIN_BASE}/documents`);
      const item = page.locator('li', { hasText: 'registration_certificate' }).first();
      await expect(item).toBeVisible();
      await expect(item).toContainText('REF123');
      await item.getByRole('button', { name: 'Review' }).click();
      await expect(page.getByText('Document review done')).toBeVisible();
      await expect(item).toContainText('UNDER_REVIEW');
      await item.getByRole('button', { name: 'Verify' }).click();
      await expect(page.getByText('Document verify done')).toBeVisible();
      await expect(item).toContainText('VERIFIED');
    });

    await test.step('7. operator adds vehicle and seat layout', async () => {
      await logout(page);
      await loginWithPhone(page, OPERATOR_PHONE);
      await page.goto('/vehicles');
      await expect(page.getByLabel('Reg number')).toBeVisible();
      await page.getByLabel('Reg number').fill('KBB 123X');
      await page.getByRole('button', { name: 'Add vehicle' }).click();
      await expect(page.getByText('Vehicle added')).toBeVisible();
      await expect(page.getByText('KBB 123X (cap 4)')).toBeVisible();
      await page.getByRole('button', { name: 'Add seat layout' }).click();
      await expect(page.getByText('Seat layout added')).toBeVisible();
      await expect(page.getByText(/Layout v1 \(cap 4\)/)).toBeVisible();
    });

    await test.step('8. operator creates and submits route', async () => {
      await page.goto('/routes');
      await expect(page.getByLabel('Origin')).toBeVisible();
      await expect(page.getByLabel('Origin').locator('option', { hasText: 'Nairobi' })).toHaveCount(
        1,
      );
      await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
      await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
      await page.getByRole('button', { name: 'Create route' }).click();
      await expect(page.getByText('Route created')).toBeVisible();
      const draftRoute = page.locator('li').filter({ hasText: 'Nairobi' }).filter({ hasText: 'Kisumu' }).filter({ hasText: 'DRAFT' }).first();
      await expect(draftRoute).toBeVisible();
      await draftRoute.getByRole('button', { name: 'Submit' }).click();
      await expect(page.getByText('Route submit done')).toBeVisible();
      await expect(page.locator('li').filter({ hasText: 'Nairobi' }).filter({ hasText: 'Kisumu' }).filter({ hasText: 'SUBMITTED' }).first()).toContainText('SUBMITTED');
    });

    await test.step('9. operations reviews and approves route (S4: route:approve is OPERATIONS)', async () => {
      // S4: route approval belongs to OPERATIONS.
      await logout(page);
      const prisma = createTestPrisma();
      try {
        await prisma.otpRequestLog.deleteMany({ where: { phone: OPERATOR_PHONE } });
        await prisma.otpCooldown.deleteMany({ where: { phone: OPERATOR_PHONE } });
        await prisma.user.updateMany({ where: { phone: OPERATOR_PHONE }, data: { totpEnabled: false } as any });
      } finally { await prisma.$disconnect(); }
      await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: OPERATOR_PHONE } });
      const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(OPERATOR_PHONE)}`)).json()).data.code;
      const loginRes = await page.request.post('/api/v1/admin/auth/login', { data: { phone: OPERATOR_PHONE, code } });
      const loginBody = await loginRes.json();
      const token = loginBody?.data?.accessToken;
      expect(token, 'ops login: ' + JSON.stringify(loginBody)).toBeTruthy();
      { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: OPERATOR_PHONE }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const routes = (await (await page.request.get('/api/v1/routes', { headers: { Authorization: `Bearer ${token}` } })).json()).data as Array<any>;
      const submitted = routes.find((r: any) => r.status === 'SUBMITTED') ?? routes[routes.length - 1];
      expect((await page.request.post(`/api/v1/routes/${submitted.id}/review`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e review' } })).status()).toBe(200);
      expect((await page.request.post(`/api/v1/routes/${submitted.id}/approve`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e approve' } })).status()).toBe(200);
      await page.goto('http://127.0.0.1:5173/');
    });

    await test.step('10. operator creates and submits fare', async () => {
      await logout(page);
      await loginWithPhone(page, OPERATOR_PHONE);
      await page.goto('/fares');
      const routeSelect = page.getByLabel('Route');
      await expect(routeSelect.locator('option').nth(1)).toBeAttached();
      // select first real route (may include routes from other specs on shared Maralink company)
      const routeValue = await routeSelect.locator('option').nth(1).getAttribute('value');
      await routeSelect.selectOption(routeValue!);
      await page.getByLabel('Origin').selectOption({ label: 'Nairobi' });
      await page.getByLabel('Destination').selectOption({ label: 'Kisumu' });
      await page.getByLabel('Amount (KES)').fill('1500');
      await page.getByRole('button', { name: 'Create fare' }).click();
      await expect(page.getByText('Fare created')).toBeVisible();
      const item = page.locator('li', { hasText: 'KES 1500' });
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Submit' }).click();
      await expect(page.getByText('Fare submit done')).toBeVisible();
      await expect(item).toContainText('SUBMITTED');
    });

    await test.step('11. operations reviews and approves fare (S4)', async () => {
      // S4: fare approval belongs to OPERATIONS.
      await logout(page);
      const prisma = createTestPrisma();
      try {
        await prisma.otpRequestLog.deleteMany({ where: { phone: OPERATOR_PHONE } });
        await prisma.otpCooldown.deleteMany({ where: { phone: OPERATOR_PHONE } });
        await prisma.user.updateMany({ where: { phone: OPERATOR_PHONE }, data: { totpEnabled: false } as any });
      } finally { await prisma.$disconnect(); }
      await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: OPERATOR_PHONE } });
      const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(OPERATOR_PHONE)}`)).json()).data.code;
      const loginRes = await page.request.post('/api/v1/admin/auth/login', { data: { phone: OPERATOR_PHONE, code } });
      const loginBody = await loginRes.json();
      const token = loginBody?.data?.accessToken;
      expect(token, 'ops login: ' + JSON.stringify(loginBody)).toBeTruthy();
      { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: OPERATOR_PHONE }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const fares = (await (await page.request.get('/api/v1/fares', { headers: { Authorization: `Bearer ${token}` } })).json()).data as any[];
      const fare = fares.find((f: any) => String(f.amount) === '1500' || String(f.totalAmount) === '1500') ?? fares[0];
      expect((await page.request.post(`/api/v1/fares/${fare.id}/review`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
      expect((await page.request.post(`/api/v1/fares/${fare.id}/approve`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
    });

    await test.step('12. operator creates and publishes trip', async () => {
      // Step 11 logged out the browser (API-only). Log in for UI trip creation.
      await loginWithPhone(page, OPERATOR_PHONE);
      await page.goto('/trips');
      const tripRouteSelect = page.getByLabel('Route');
      await expect(tripRouteSelect.locator('option').nth(1)).toBeAttached();
      const tripRouteValue = await tripRouteSelect.locator('option').nth(1).getAttribute('value');
      await tripRouteSelect.selectOption(tripRouteValue!);
      await page.getByLabel('Vehicle').selectOption({ label: 'KBB 123X' });
      await page.getByLabel('Seat layout').selectOption({ label: 'Layout' });
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const pad = (n: number) => String(n).padStart(2, '0');
      const departureLocal = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T08:00`;
      await page.getByLabel('Departure').fill(departureLocal);
      await page.getByRole('button', { name: 'Create trip' }).click();
      await expect(page.getByText('Trip created')).toBeVisible();
      const item = page.locator('li').filter({ hasText: 'Nairobi' }).filter({ hasText: 'Kisumu' }).first();
      await expect(item).toContainText('DRAFT');
      await item.getByRole('button', { name: 'Publish' }).click();
      await expect(page.getByText('Trip published')).toBeVisible();
      await expect(item).toContainText('PUBLISHED');
    });
  });
});

test.describe('Applicant before company approval', () => {
  test('company creation is blocked in single-company mode; plain user cannot access operator pages', async ({ page }) => {
    await test.step('register and confirm company creation is blocked', async () => {
      await loginWithPhone(page, APPLICANT_PHONE);
      // Removed feature: company creation. Assert blocked server-side.
      const prisma = createTestPrisma();
      try { await prisma.otpRequestLog.deleteMany(); await prisma.otpCooldown.deleteMany(); } finally { await prisma.$disconnect(); }
      await page.request.post('/api/v1/auth/otp/request', { data: { phone: APPLICANT_PHONE } });
      const codeRes = await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(APPLICANT_PHONE)}`);
      const code = (await codeRes.json()).data.code;
      const loginRes = await page.request.post('/api/v1/auth/login', { data: { phone: APPLICANT_PHONE, code } });
      const token = (await loginRes.json()).data.accessToken;
      const res = await page.request.post('/api/v1/companies', { data: { name: 'Should Not Exist' }, headers: { Authorization: `Bearer ${token}` } });
      expect(res.status()).toBe(403);
    });

    await test.step('plain user cannot access work management pages (travel still allowed)', async () => {
      await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Routes' })).toHaveCount(0);
      await page.goto('/vehicles');
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
      await page.goto('/routes');
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
      await page.goto('/search');
      await expect(page.getByRole('heading', { name: 'Find a bus' })).toBeVisible();
    });
  });
});

