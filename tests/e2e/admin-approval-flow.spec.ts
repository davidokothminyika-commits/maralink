import { test, expect } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';
import { ADMIN_BASE, clearOtpRateLimits, loginAdminWithTotpSetup } from './admin-helpers';

const ADMIN_PHONE = '+254700000020';
const COMPANY = 'Approval Flow Co';
const LOCATION = 'Flow Test Location';

test.beforeEach(async () => {
  await clearOtpRateLimits();
});

test.describe('Approval flow guards', () => {
  test('approved company/location cannot be rejected; UI shows only valid actions', async ({
    page,
    request,
  }) => {
    const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
      data: { phone: ADMIN_PHONE },
    });
    expect(bootstrap.ok()).toBeTruthy();

    const prisma = createTestPrisma();
    try {
      
      await prisma.location.deleteMany({ where: { name: LOCATION } });
      const company = await prisma.company.findFirst({ where: { isMaralink: true } }); if (!company) await prisma.company.create({ data: { name: COMPANY, status: 'SUBMITTED', isMaralink: true } }); else await prisma.company.update({ where: { id: company.id }, data: { name: COMPANY, status: 'SUBMITTED', isMaralink: true, submittedByUserId: null, submittedAt: null, reviewedByUserId: null, reviewedAt: null, decisionReason: null } });
      await prisma.location.create({ data: { name: LOCATION, status: 'PENDING' } });
    } finally {
      await prisma.$disconnect();
    }

    await loginAdminWithTotpSetup(page, ADMIN_PHONE);

    await test.step('company: review then approve; reject hidden after approval', async () => {
      await page.goto(`${ADMIN_BASE}/companies`);
      const row = page.locator('li').filter({ hasText: COMPANY }).first();
      await expect(row).toBeVisible();
      await expect(row.getByRole('button', { name: 'Review' })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Reject' })).toHaveCount(0);
      await row.getByRole('button', { name: 'Review' }).click();
      await expect(row).toContainText('UNDER_REVIEW');
      await expect(row.getByRole('button', { name: 'Approve' })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Reject' })).toBeVisible();
      await row.getByRole('button', { name: 'Approve' }).click();
      await expect(row).toContainText('APPROVED');
      await expect(row.getByRole('button', { name: 'Reject' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Review' })).toHaveCount(0);
      await expect(row.getByText('No actions available')).toBeVisible();
    });

    await test.step('location: approve pending then cannot reject approved', async () => {
      await page.goto(`${ADMIN_BASE}/locations`);
      const row = page.locator('li').filter({ hasText: LOCATION }).first();
      await expect(row).toBeVisible();
      await expect(row.getByRole('button', { name: 'Approve' })).toBeVisible();
      await expect(row.getByRole('button', { name: 'Reject' })).toBeVisible();
      await row.getByRole('button', { name: 'Approve' }).click();
      await expect(row).toContainText('APPROVED');
      await expect(row.getByRole('button', { name: 'Reject' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'Approve' })).toHaveCount(0);
      await expect(row.getByText('No actions available')).toBeVisible();
    });
  });
});

