import { test, expect, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';
import { ADMIN_BASE, loginAdminWithTotp, loginAdminWithTotpSetup } from './admin-helpers';

const ADMIN_PHONE = '+254700000001';
const ADMIN_SESSION_PHONE = '+254700000002';
const OPERATOR_PHONE = '+254711111111';
const APPLICANT_PHONE = '+254711111112';
const COMPANY_NAME = 'Maralink';
const APPLICANT_COMPANY = 'Pre Approval Co';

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
  // Deliberate change: login lands on role start page (plain user -> /search).
  await expect(page).not.toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

async function logout(page: Page) {
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
  // Header + bottom nav both render Login when logged out; assert header link specifically.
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
      else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: COMPANY_NAME } });
      const user = await prisma.user.upsert({ where: { phone: OPERATOR_PHONE }, update: { status: 'ACTIVE' }, create: { phone: OPERATOR_PHONE, status: 'ACTIVE' } });
      const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
      const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id } });
      if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
    } finally { await prisma.$disconnect(); }
  });

  test('register operator, company creation blocked (single-company), then vehicle/route/fare/trip', async ({
    page,
  }) => {
    let adminSecret = '';
    await test.step('1. register operator', async () => {
      await loginWithPhone(page, OPERATOR_PHONE);
    });

    await test.step('2. company creation is blocked (single-company mode)', async () => {
      // Removed feature: company creation. Assert blocked.
      await page.goto('/companies');
      const nameInput = page.getByPlaceholder('Company name');
      if (await nameInput.isVisible().catch(() => false)) {
        await nameInput.fill('Should Not Exist');
        await page.getByRole('button', { name: 'Create' }).click();
        await expect(page.getByText(/Company creation is disabled|disabled in single-company mode/i)).toBeVisible();
      } else {
        // Create-company UI hidden in single-company mode.
        await expect(page.getByRole('button', { name: 'Create' })).toHaveCount(0);
      }
    });

    await test.step('3. admin login (no company approval flow in single-company mode)', async () => {
      await logout(page);
      const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
      adminSecret = setup.secret;
      // Company approval flow removed; Maralink company is pre-approved.
      await page.goto(`${ADMIN_BASE}/companies`);
      await expect(page.getByText(COMPANY_NAME)).toBeVisible();
    });

    await test.step('5. operator uploads document', async () => {
      await logout(page);
      await loginWithPhone(page, OPERATOR_PHONE);
      await page.goto('/documents');
      await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
      await page.getByPlaceholder('Reference').fill('REF123');
      await page.getByRole('button', { name: 'Upload' }).click();
      await expect(page.getByText('Document uploaded')).toBeVisible();
      await expect(page.locator('li', { hasText: 'registration_certificate' })).toContainText(
        'PENDING',
      );
    });

    await test.step('6. admin verifies document', async () => {
      await logout(page);
      await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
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
      await expect(page.getByText(`Company: ${COMPANY_NAME}`)).toBeVisible();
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
      const item = page.locator('li', { hasText: 'Nairobi â†’ Kisumu' });
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Submit' }).click();
      await expect(page.getByText('Route submit done')).toBeVisible();
      await expect(item).toContainText('SUBMITTED');
    });

    await test.step('9. admin reviews and approves route', async () => {
      await logout(page);
      await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
      await page.goto(`${ADMIN_BASE}/routes`);
      const item = page.locator('li', { hasText: 'Nairobi â†’ Kisumu' }).first();
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Review' }).click();
      await expect(page.getByText('Route review done')).toBeVisible();
      await expect(item).toContainText('UNDER_REVIEW');
      await item.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText('Route approve done')).toBeVisible();
      await expect(item).toContainText('APPROVED');
    });

    await test.step('10. operator creates and submits fare', async () => {
      await logout(page);
      await loginWithPhone(page, OPERATOR_PHONE);
      await page.goto('/fares');
      await expect(
        page.getByLabel('Route').locator('option', { hasText: 'Nairobiâ†’Kisumu' }),
      ).toHaveCount(1);
      await page.getByLabel('Route').selectOption({ label: 'Nairobiâ†’Kisumu' });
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

    await test.step('11. admin reviews and approves fare', async () => {
      await logout(page);
      await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
      await page.goto(`${ADMIN_BASE}/fares`);
      const item = page.locator('li', { hasText: 'KES 1500' }).first();
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Review' }).click();
      await expect(page.getByText('Fare review done')).toBeVisible();
      await expect(item).toContainText('UNDER_REVIEW');
      await item.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText('Fare approve done')).toBeVisible();
      await expect(item).toContainText('APPROVED');
    });

    await test.step('12. operator creates and publishes trip', async () => {
      await logout(page);
      await loginWithPhone(page, OPERATOR_PHONE);
      await page.goto('/trips');
      await expect(
        page.getByLabel('Route').locator('option', { hasText: 'Nairobiâ†’Kisumu' }),
      ).toHaveCount(1);
      await page.getByLabel('Route').selectOption({ label: 'Nairobiâ†’Kisumu' });
      await page.getByLabel('Vehicle').selectOption({ label: 'KBB 123X' });
      await page.getByLabel('Seat layout').selectOption({ label: 'Layout' });
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const pad = (n: number) => String(n).padStart(2, '0');
      const departureLocal = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T08:00`;
      await page.getByLabel('Departure').fill(departureLocal);
      await page.getByRole('button', { name: 'Create trip' }).click();
      await expect(page.getByText('Trip created')).toBeVisible();
      const item = page.locator('li', { hasText: 'Nairobi â†’ Kisumu' }).first();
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
      // Removed feature: company creation. Assert blocked.
      await page.goto('/companies');
      const nameInput = page.getByPlaceholder('Company name');
      if (await nameInput.isVisible().catch(() => false)) {
        await nameInput.fill('Should Not Exist');
        await page.getByRole('button', { name: 'Create' }).click();
        await expect(page.getByText(/Company creation is disabled|disabled in single-company mode/i)).toBeVisible();
      } else {
        // Create-company UI hidden in single-company mode.
        await expect(page.getByRole('button', { name: 'Create' })).toHaveCount(0);
      }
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
