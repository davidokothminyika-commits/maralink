/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';

const OPERATOR_PHONE = '+254788888888';
const COMPANY_NAME = 'Maralink';

async function loginWithPhone(page: Page, phone: string, base = 'http://127.0.0.1:5173') {
  // S4: admin-app roles must sign in through admin app with TOTP. Use API+token injection for main-client e2e.
  const prisma = createTestPrisma();
  let isAdminApp = false;
  try {
    await prisma.otpRequestLog.deleteMany({ where: { phone } }); await prisma.otpCooldown.deleteMany({ where: { phone } });
    const u = await prisma.user.findUnique({ where: { phone }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
    isAdminApp = !!u?.staffAssignments.some((a: any) => ['ADMINISTRATOR','OPERATIONS','FINANCE'].includes(a.role?.name));
    if (isAdminApp) await prisma.user.updateMany({ where: { phone }, data: { totpEnabled: false } as any });
  } finally { await prisma.$disconnect(); }
  const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
  const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
  await page.request.post(otpPath, { data: { phone } });
  let code: string | null = null;
  await expect.poll(async () => { const res = await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`); code = (await res.json())?.data?.code ?? null; return code; }, { timeout: 10000 }).toBeTruthy();
  const loginRes = await page.request.post(loginPath, { data: { phone, code } });
  const body = await loginRes.json();
  const accessToken = body?.data?.accessToken; const refreshToken = body?.data?.refreshToken;
  if (!accessToken) throw new Error('Login failed: ' + JSON.stringify(body));
  if (isAdminApp) { const p2 = createTestPrisma(); try { await p2.user.updateMany({ where: { phone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
  await page.goto(base + '/login');
  await page.evaluate(({ at, rt }) => { localStorage.setItem('maralink_token', at); localStorage.setItem('maralink_refresh_token', rt); }, { at: accessToken, rt: refreshToken });
  await page.goto(base + '/');
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

test.beforeAll(async () => {
  const prisma = createTestPrisma();
  try {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
    const user = await prisma.user.upsert({
      where: { phone: OPERATOR_PHONE },
      // S4: admin-app roles require TOTP enabled for middleware.
      update: { status: 'ACTIVE', totpEnabled: true } as any,
      create: { phone: OPERATOR_PHONE, status: 'ACTIVE', totpEnabled: true } as any,
    });
    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) {
      company = await prisma.company.create({ data: { name: COMPANY_NAME, status: 'APPROVED', isMaralink: true } });
    } else {
      company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: COMPANY_NAME, isMaralink: true } });
    }
    const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
    if (!existing) {
      await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
    } else {
      await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
    }
    await prisma.session.updateMany({ where: { userId: user.id }, data: { companyId: company.id, role: 'OPERATIONS' } });
  } finally {
    await prisma.$disconnect();
  }
});

test.beforeEach(async () => {
  const prisma = createTestPrisma();
  try {
    await prisma.otpRequestLog.deleteMany();
    await prisma.otpCooldown.deleteMany();
  } finally {
    await prisma.$disconnect();
  }
});

test('approved operator saves a generated seat layout', async ({ page }) => {
  await loginWithPhone(page, OPERATOR_PHONE);
  await page.goto('/vehicles');
  await expect(page.getByRole('button', { name: 'Save seat layout (new version)' })).toBeVisible();

  // Default inputs: 26 seats, 3+2, back 6 -> valid.
  await expect(page.getByText(/4 rows of 5 seats \+ 6 at the back/)).toBeVisible();

  await page.getByRole('button', { name: 'Save seat layout (new version)' }).click();
  await expect(page.getByText('Seat layout saved (new version).')).toBeVisible();
  await expect(page.getByText(/layout v\d+ \(cap 26\)/i)).toBeVisible();
});

