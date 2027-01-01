import { test, expect, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';
import { ADMIN_BASE, loginAdminWithTotp, loginAdminWithTotpSetup } from './admin-helpers';

const ADMIN_PHONE = '+254700000001';
const ADMIN_SESSION_PHONE = '+254700000002';
const OPERATOR_PHONE = '+254711111111';
const APPLICANT_PHONE = '+254711111112';
const COMPANY_NAME = 'E2E Operator Co';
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
  });

  test('register operator, apply, upload document, approve, vehicle, route, fare, trip', async ({
    page,
  }) => {
    let adminSecret = '';
    await test.step('1. register operator', async () => {
      await loginWithPhone(page, OPERATOR_PHONE);
    });

    await test.step('2. apply: create company and see it in the list', async () => {
      await page.goto('/companies');
      await page.getByPlaceholder('Company name').fill(COMPANY_NAME);
      await page.getByRole('button', { name: 'Create' }).click();
      // Deliberate change: clearer success/status message after registration.
      await expect(
        page.getByText('Company created. Complete onboarding and wait for Maralink approval.'),
      ).toBeVisible();
      await expect(page.locator('li', { hasText: COMPANY_NAME })).toBeVisible();
    });

    await test.step('3. operator submits company', async () => {
      const item = page.locator('li', { hasText: COMPANY_NAME });
      await item.getByRole('button', { name: 'Submit' }).click();
      await expect(page.getByText('Company submit done')).toBeVisible();
      await expect(item).toContainText('SUBMITTED');
    });

    await test.step('4. admin reviews and approves company', async () => {
      await logout(page);
      const setup = await loginAdminWithTotpSetup(page, ADMIN_PHONE);
      adminSecret = setup.secret;
      await page.goto(`${ADMIN_BASE}/companies`);
      const item = page.locator('li', { hasText: COMPANY_NAME });
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Review' }).click();
      await expect(page.getByText('Company review done')).toBeVisible();
      await expect(item).toContainText('UNDER_REVIEW');
      await item.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText('Company approve done')).toBeVisible();
      await expect(item).toContainText('APPROVED');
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
      const item = page.locator('li', { hasText: 'Nairobi → Kisumu' });
      await expect(item).toBeVisible();
      await item.getByRole('button', { name: 'Submit' }).click();
      await expect(page.getByText('Route submit done')).toBeVisible();
      await expect(item).toContainText('SUBMITTED');
    });

    await test.step('9. admin reviews and approves route', async () => {
      await logout(page);
      await loginAdminWithTotp(page, ADMIN_PHONE, adminSecret);
      await page.goto(`${ADMIN_BASE}/routes`);
      const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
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
        page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' }),
      ).toHaveCount(1);
      await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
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
        page.getByLabel('Route').locator('option', { hasText: 'Nairobi→Kisumu' }),
      ).toHaveCount(1);
      await page.getByLabel('Route').selectOption({ label: 'Nairobi→Kisumu' });
      await page.getByLabel('Vehicle').selectOption({ label: 'KBB 123X' });
      await page.getByLabel('Seat layout').selectOption({ label: 'Layout' });
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const pad = (n: number) => String(n).padStart(2, '0');
      const departureLocal = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T08:00`;
      await page.getByLabel('Departure').fill(departureLocal);
      await page.getByRole('button', { name: 'Create trip' }).click();
      await expect(page.getByText('Trip created')).toBeVisible();
      const item = page.locator('li', { hasText: 'Nairobi → Kisumu' }).first();
      await expect(item).toContainText('DRAFT');
      await item.getByRole('button', { name: 'Publish' }).click();
      await expect(page.getByText('Trip published')).toBeVisible();
      await expect(item).toContainText('PUBLISHED');
    });
  });
});

test.describe('Applicant before company approval', () => {
  test('stays limited before approval and keeps the role after logging in again', async ({
    page,
  }) => {
    await test.step('register and apply', async () => {
      await loginWithPhone(page, APPLICANT_PHONE);
      await page.goto('/companies');
      await page.getByPlaceholder('Company name').fill(APPLICANT_COMPANY);
      await page.getByRole('button', { name: 'Create' }).click();
      // Deliberate change: clearer success/status message after registration.
      await expect(
        page.getByText('Company created. Complete onboarding and wait for Maralink approval.'),
      ).toBeVisible();
      await expect(page.locator('li', { hasText: APPLICANT_COMPANY })).toBeVisible();
    });

    await test.step('role survives logout and login (still unapproved)', async () => {
      await logout(page);
      await loginWithPhone(page, APPLICANT_PHONE);
      // Deliberate change: unapproved operator lands on onboarding/status page.
      await expect(page).toHaveURL(/\/companies$/);
      await expect(page.locator('li', { hasText: APPLICANT_COMPANY })).toContainText('DRAFT');
    });

    await test.step('cannot access work management pages before approval (travel still allowed)', async () => {
      // Deliberate change: unapproved/suspended/rejected company users see only onboarding/status + documents.
      await expect(page.getByRole('link', { name: 'Vehicles' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Routes' })).toHaveCount(0);
      await page.goto('/vehicles');
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
      await page.goto('/routes');
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
      await page.goto('/search');
      // UI heading is "Find a bus" (search.title); travel must still be accessible.
      await expect(page.getByRole('heading', { name: 'Find a bus' })).toBeVisible();
    });

    await test.step('cannot approve own company (no admin actions in public client; server rejects)', async () => {
      await page.goto('/companies');
      const item = page.locator('li', { hasText: APPLICANT_COMPANY });
      await expect(item.getByRole('button', { name: 'Approve' })).toHaveCount(0);
      await expect(item.getByRole('button', { name: 'Reject' })).toHaveCount(0);
      await expect(item.getByRole('button', { name: 'Review' })).toHaveCount(0);

      // Server-side enforcement still applies even if someone calls the API directly.
      const prisma = createTestPrisma();
      try {
        await prisma.otpRequestLog.deleteMany();
        await prisma.otpCooldown.deleteMany();
      } finally {
        await prisma.$disconnect();
      }
      await page.request.post('/api/v1/auth/otp/request', { data: { phone: APPLICANT_PHONE } });
      let code: string | null = null;
      await expect
        .poll(
          async () => {
            const res = await page.request.get(
              `/api/v1/dev/otp/latest?phone=${encodeURIComponent(APPLICANT_PHONE)}`,
            );
            const body = await res.json();
            code = body?.data?.code ?? null;
            return code;
          },
          { timeout: 10000 },
        )
        .toBeTruthy();
      const login = await page.request.post('/api/v1/auth/login', {
        data: { phone: APPLICANT_PHONE, code },
      });
      expect(login.ok()).toBeTruthy();
      const loginBody = await login.json();
      const token = loginBody.data.accessToken as string;
      const companiesBody: unknown = await (
        await page.request.get('/api/v1/companies', {
          headers: { Authorization: `Bearer ${token}` },
        })
      ).json();
      const list: unknown =
        companiesBody && typeof companiesBody === 'object' && 'data' in companiesBody
          ? (companiesBody as { data: unknown }).data
          : companiesBody;
      if (!Array.isArray(list)) throw new Error('Expected companies list');
      const company = list.find((c): c is { id: string; name: string } => {
        return (
          !!c &&
          typeof c === 'object' &&
          'id' in c &&
          'name' in c &&
          typeof (c as { id: unknown }).id === 'string' &&
          (c as { name: unknown }).name === APPLICANT_COMPANY
        );
      });
      if (!company) throw new Error('Company not found');
      const approveRes = await page.request.post(`/api/v1/companies/${company.id}/approve`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(approveRes.status()).toBe(403);
      await expect(item).toContainText('DRAFT');
    });
  });
});

test.describe('Admin session and token refresh', () => {
  test.beforeAll(async ({ request }) => {
    const res = await request.post('/api/v1/dev/bootstrap-admin', {
      data: { phone: ADMIN_SESSION_PHONE },
    });
    expect(res.ok()).toBeTruthy();
  });

  test('admin users page loads with token and survives an expired access token', async ({
    page,
  }) => {
    const { secret } = await loginAdminWithTotpSetup(page, ADMIN_SESSION_PHONE);

    await test.step('admin users list loads', async () => {
      await page.goto(`${ADMIN_BASE}/admin/users`);
      await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
      await expect(page.locator('li', { hasText: ADMIN_SESSION_PHONE })).toBeVisible();
      await expect(page.getByText('Session expired')).toHaveCount(0);
    });

    await test.step('expired access token is refreshed automatically', async () => {
      await page.evaluate(() => localStorage.setItem('maralink_token', 'expired-or-invalid-token'));
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
      await expect(page.locator('li', { hasText: ADMIN_SESSION_PHONE })).toBeVisible();
      await expect(page).toHaveURL(`${ADMIN_BASE}/admin/users`);
      // The admin can still log in again with the same authenticator secret.
      await logout(page);
      await loginAdminWithTotp(page, ADMIN_SESSION_PHONE, secret);
    });
  });
});
