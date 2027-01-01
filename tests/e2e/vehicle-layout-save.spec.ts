import { test, expect, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';

const OPERATOR_PHONE = '+254788888888';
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
  await page.goto(base + '/login');
  await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  await page.getByRole('button', { name: 'Request OTP' }).click();
  await expect(page.getByText('Enter the code sent to')).toBeVisible();
  const code = await getDevCode(page, phone);
  await page.getByPlaceholder('OTP code').fill(code);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

test.beforeAll(async () => {
  const prisma = createTestPrisma();
  try {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    const user = await prisma.user.upsert({
      where: { phone: OPERATOR_PHONE },
      update: { status: 'ACTIVE' },
      create: { phone: OPERATOR_PHONE, status: 'ACTIVE' },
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
    await prisma.session.updateMany({ where: { userId: user.id }, data: { companyId: company.id, role: 'OPERATOR_ADMIN' } });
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
  await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();

  // Default inputs: 26 seats, 3+2, back 6 -> valid.
  await expect(page.getByText(/4 rows of 5 seats \+ 6 at the back/)).toBeVisible();

  await page.getByRole('button', { name: 'Save seat layout (new version)' }).click();
  await expect(page.getByText('Seat layout saved (new version).')).toBeVisible();
  await expect(page.getByText(/layout v\d+ \(cap 26\)/i)).toBeVisible();
});
