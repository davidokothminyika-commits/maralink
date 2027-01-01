import { expect, test, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';

const PASSENGER_PHONE = '+254711000001';
const OP_APPROVED_PHONE = '+254711000002';
const OP_UNAPPROVED_PHONE = '+254711000003';
const OP_STAFF_PHONE = '+254711000004';
const BOARDING_STAFF_PHONE = '+254711000005';

async function clearOtpRateLimits() {
  const prisma = createTestPrisma();
  try {
    await prisma.otpRequestLog.deleteMany();
    await prisma.otpCooldown.deleteMany();
  } finally {
    await prisma.$disconnect();
  }
}

async function getOtp(page: Page, phone: string): Promise<string> {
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

async function login(page: Page, phone: string) {
  await clearOtpRateLimits();
  await page.goto('/login');
  await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  await page.getByRole('button', { name: 'Request OTP' }).click();
  await expect(page.getByText('Enter the code sent to')).toBeVisible();
  const code = await getOtp(page, phone);
  await page.getByPlaceholder('OTP code').fill(code);
  await page.getByRole('button', { name: 'Login' }).click();
}

async function expectNotFound(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
}

test.describe('role visibility', () => {
  test.beforeAll(async () => {
    const prisma = createTestPrisma();
    try {
      // ensure roles/permissions seeded
      const { seedRolesAndPermissions } = await import('../../server/src/lib/seed-roles');
      await seedRolesAndPermissions(prisma);

      const phones = [
        PASSENGER_PHONE,
        OP_APPROVED_PHONE,
        OP_UNAPPROVED_PHONE,
        OP_STAFF_PHONE,
        BOARDING_STAFF_PHONE,
      ];
      for (const phone of phones) {
        await prisma.user.upsert({
          where: { phone },
          update: { status: 'ACTIVE' },
          create: { phone, status: 'ACTIVE' },
        });
      }
      const uApproved = await prisma.user.findUniqueOrThrow({
        where: { phone: OP_APPROVED_PHONE },
      });
      const uUnapproved = await prisma.user.findUniqueOrThrow({
        where: { phone: OP_UNAPPROVED_PHONE },
      });
      const uStaff = await prisma.user.findUniqueOrThrow({ where: { phone: OP_STAFF_PHONE } });
      const uBoarding = await prisma.user.findUniqueOrThrow({
        where: { phone: BOARDING_STAFF_PHONE },
      });

      const role = async (name: string) => prisma.role.findUniqueOrThrow({ where: { name } });
      const opAdminRole = await role('OPERATOR_ADMIN');
      const opStaffRole = await role('OPERATOR_STAFF');
      const boardingRole = await role('BOARDING_STAFF');

      let approvedCo = await prisma.company.findFirst({ where: { isMaralink: true } });
      if (!approvedCo) approvedCo = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
      else approvedCo = await prisma.company.update({ where: { id: approvedCo.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
      // Single-company mode: no second company. "Unapproved operator" case uses no Maralink assignment.

      await prisma.staffAssignment.upsert({
        where: { id: 'sa-op-approved' },
        update: {
          userId: uApproved.id,
          companyId: approvedCo.id,
          roleId: opAdminRole.id,
          active: true,
        },
        create: {
          id: 'sa-op-approved',
          userId: uApproved.id,
          companyId: approvedCo.id,
          roleId: opAdminRole.id,
          active: true,
        },
      });
      // unapproved user: no active Maralink staff assignment (company creation blocked in single-company mode)
      await prisma.staffAssignment.deleteMany({ where: { userId: uUnapproved.id } });
      await prisma.staffAssignment.upsert({
        where: { id: 'sa-op-staff' },
        update: {
          userId: uStaff.id,
          companyId: approvedCo.id,
          roleId: opStaffRole.id,
          active: true,
        },
        create: {
          id: 'sa-op-staff',
          userId: uStaff.id,
          companyId: approvedCo.id,
          roleId: opStaffRole.id,
          active: true,
        },
      });
      await prisma.staffAssignment.upsert({
        where: { id: 'sa-boarding' },
        update: {
          userId: uBoarding.id,
          companyId: approvedCo.id,
          roleId: boardingRole.id,
          active: true,
        },
        create: {
          id: 'sa-boarding',
          userId: uBoarding.id,
          companyId: approvedCo.id,
          roleId: boardingRole.id,
          active: true,
        },
      });
    } finally {
      await prisma.$disconnect();
    }
  });

  test('passenger sees travel home and register-company link, not work pages', async ({ page }) => {
    await login(page, PASSENGER_PHONE);
    await expect(page).toHaveURL(/\/search$/);
    await expect(page.getByRole('link', { name: 'Find a bus' })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Register your bus company' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
    await expectNotFound(page, '/vehicles');
    await expectNotFound(page, '/staff');
    await expectNotFound(page, '/boarding');
  });

  test('approved operator admin lands on work home and sees work sections', async ({ page }) => {
    await login(page, OP_APPROVED_PHONE);
    await expect(page).toHaveURL(/\/companies$/);
    await expect(page.getByRole('link', { name: 'Company' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Vehicles' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Routes' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Fares' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Trips' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Staff' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Travel' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Work' })).toBeVisible();
    // Travel switch works
    await page.getByRole('button', { name: 'Travel' }).click();
    await expect(page).toHaveURL(/\/search$/);
    await expect(page.getByRole('link', { name: 'My bookings' })).toBeVisible();
  });

  test('user with no operator assignment cannot access operator pages; company creation blocked', async ({ page }) => {
    await login(page, OP_UNAPPROVED_PHONE);
    // Single-company mode: no company creation flow. Assert blocked (removed feature).
    await page.goto('/companies');
    const nameInput = page.locator('#company-name');
    if (await nameInput.isVisible().catch(() => false)) {
      const disabled = await nameInput.isDisabled().catch(() => false);
      if (disabled) {
        await expect(page.getByRole('button', { name: 'Create' })).toBeDisabled();
      } else {
        await nameInput.fill('Should Not Exist');
        await page.getByRole('button', { name: 'Create' }).click();
        await expect(page.getByText(/Company creation is disabled|disabled in single-company mode/i)).toBeVisible();
      }
    } else {
      await expect(page.getByRole('button', { name: 'Create' })).toHaveCount(0);
    }
    const header = page.locator('header');
    await expect(header.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Routes' })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Fares' })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Trips' })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Staff' })).toHaveCount(0);
    await expect(header.getByRole('link', { name: 'Boarding', exact: true })).toHaveCount(0);
    await expectNotFound(page, '/vehicles');
    await expectNotFound(page, '/routes');
    await expectNotFound(page, '/trips');
    await expectNotFound(page, '/staff');
    await expectNotFound(page, '/boarding');
  });

  test('operator staff sees read-only company page and travel switch, cannot access scan pages', async ({
    page,
  }) => {
    await login(page, OP_STAFF_PHONE);
    await expect(page.getByRole('button', { name: 'Travel' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Work' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Company' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
    await expectNotFound(page, '/boarding');
    await page.getByRole('button', { name: 'Travel' }).click();
    await expect(page).toHaveURL(/\/search$/);
  });

  test('boarding staff sees only boarding and travel', async ({ page }) => {
    await login(page, BOARDING_STAFF_PHONE);
    await expect(page).toHaveURL(/\/boarding$/);
    await expect(page.getByRole('link', { name: 'Boarding', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Company' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Routes' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Staff' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Travel' })).toBeVisible();
    await page.getByRole('button', { name: 'Travel' }).click();
    await expect(page).toHaveURL(/\/search$/);
    await expectNotFound(page, '/companies');
    await expectNotFound(page, '/staff');
  });
});
