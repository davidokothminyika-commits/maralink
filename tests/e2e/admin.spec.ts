/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';
import {
  ADMIN_BASE,
  attemptAdminTotpLogin,
  clearOtpRateLimits,
  generateTotp,
  loginAdminWithRecoveryCode,
  loginAdminWithTotpSetup,
  logout,
} from './admin-helpers';

const APPROVAL_ADMIN_PHONE = '+254700000010';
const RECOVERY_ADMIN_PHONE = '+254700000011';
const LOCKOUT_ADMIN_PHONE = '+254700000012';
const OPERATOR_PHONE = '+254700000019';
const APPROVAL_COMPANY = 'Admin Browser Approvals Co';
const APPROVAL_LOCATION = 'Admin Test Stop';

test.beforeEach(async () => {
  await clearOtpRateLimits();
});

test.describe('Admin app approvals', () => {
  test('admin approves company, document, route, fare and location screens', async ({
    page,
    request,
  }) => {
    const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
      data: { phone: APPROVAL_ADMIN_PHONE },
    });
    expect(bootstrap.ok()).toBeTruthy();
    // Ensure clean TOTP state for admin test phone (test isolation).
    { const p = createTestPrisma(); try { await p.user.updateMany({ where: { phone: APPROVAL_ADMIN_PHONE }, data: { totpEnabled: false, totpSecretEncrypted: null, totpRecoveryCodeHashes: [], totpFailedAttempts: 0, totpLockedUntil: null } as any }); } finally { await p.$disconnect(); } }

    const prisma = createTestPrisma();
    try {
      const nairobi = await prisma.location.findFirstOrThrow({ where: { name: 'Nairobi' } });
      const kisumu = await prisma.location.findFirstOrThrow({ where: { name: 'Kisumu' } });
      const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
      const operator = await prisma.user.upsert({
        where: { phone: OPERATOR_PHONE },
        update: { status: 'ACTIVE' },
        create: { phone: OPERATOR_PHONE, status: 'ACTIVE' },
      });
      let company = await prisma.company.findFirst({ where: { isMaralink: true } });
      if (!company) company = await prisma.company.create({ data: { name: APPROVAL_COMPANY, status: 'SUBMITTED', isMaralink: true, createdByUserId: operator.id, submittedByUserId: operator.id, submittedAt: new Date() } });
      else company = await prisma.company.update({ where: { id: company.id }, data: { name: APPROVAL_COMPANY, status: 'SUBMITTED', isMaralink: true, createdByUserId: operator.id, submittedByUserId: operator.id, submittedAt: new Date(), reviewedByUserId: null, reviewedAt: null, decisionReason: null } });
      const existingStaff = await prisma.staffAssignment.findFirst({ where: { userId: operator.id, companyId: company.id, roleId: opRole.id } });
      if (!existingStaff) await prisma.staffAssignment.create({ data: { userId: operator.id, companyId: company.id, roleId: opRole.id, active: true } });
      await prisma.companyDocument.create({
        data: {
          companyId: company.id,
          type: 'registration_certificate',
          reference: 'ADMIN-REF-1',
          status: 'PENDING',
          uploadedByUserId: operator.id,
        },
      });
      const route = await prisma.route.create({
        data: {
          companyId: company.id,
          originLocationId: nairobi.id,
          destinationLocationId: kisumu.id,
          name: 'Admin Approval Route',
          status: 'SUBMITTED',
          createdByUserId: operator.id,
          submittedByUserId: operator.id,
          submittedAt: new Date(),
        },
      });
      await prisma.routeStop.createMany({
        data: [
          { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
          { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
        ],
      });
      await prisma.fare.create({
        data: {
          companyId: company.id,
          routeId: route.id,
          originLocationId: nairobi.id,
          destinationLocationId: kisumu.id,
          amount: 1200,
          currency: 'KES',
          status: 'SUBMITTED',
          createdByUserId: operator.id,
          submittedByUserId: operator.id,
          submittedAt: new Date(),
        },
      });
      await prisma.location.create({
        data: {
          name: APPROVAL_LOCATION,
          status: 'PENDING',
          requestedByCompanyId: company.id,
          requestedByUserId: operator.id,
        },
      });
    } finally {
      await prisma.$disconnect();
    }

    await loginAdminWithTotpSetup(page, APPROVAL_ADMIN_PHONE);

    await test.step('admin has no create forms for companies, routes or fares', async () => {
      await page.goto(`${ADMIN_BASE}/companies`);
      await expect(page.getByRole('heading', { name: 'Operator approvals' })).toBeVisible();
      await expect(page.getByPlaceholder('Company name')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Create company' })).toHaveCount(0);
      await page.goto(`${ADMIN_BASE}/routes`);
      await expect(page.getByRole('heading', { name: 'Routes' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Create route' })).toHaveCount(0);
      await expect(page.getByText('Routes are created by operators.')).toBeVisible();
      await page.goto(`${ADMIN_BASE}/fares`);
      await expect(page.getByRole('heading', { name: 'Fares' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Create fare' })).toHaveCount(0);
      await expect(page.getByText('Fares are created by operators.')).toBeVisible();
    });

    await test.step('approve company', async () => {
      await page.goto(`${ADMIN_BASE}/companies`);
      const item = page.locator('li', { hasText: APPROVAL_COMPANY });
      await expect(item).toContainText('SUBMITTED');
      await item.getByRole('button', { name: 'Review' }).click();
      await expect(page.getByText('Company review done')).toBeVisible();
      await expect(item).toContainText('UNDER_REVIEW');
      await item.getByRole('button', { name: 'Approve' }).click();
      await expect(page.getByText('Company approve done')).toBeVisible();
      await expect(item).toContainText('APPROVED');
    });

    await test.step('verify document', async () => {
      await page.goto(`${ADMIN_BASE}/documents`);
      const item = page.locator('li', { hasText: 'registration_certificate' }).first();
      await expect(item).toContainText('ADMIN-REF-1');
      await expect(item).toContainText(APPROVAL_COMPANY);
      await item.getByRole('button', { name: 'Review' }).click();
      await expect(page.getByText('Document review done')).toBeVisible();
      await expect(item).toContainText('UNDER_REVIEW');
      await item.getByRole('button', { name: 'Verify' }).click();
      await expect(page.getByText('Document verify done')).toBeVisible();
      await expect(item).toContainText('VERIFIED');
    });

    await test.step('approve route (S4: OPERATIONS owns route approval)', async () => {
      // Use a dedicated OPERATIONS phone (not ADMINISTRATOR) so admin-auth picks OPERATIONS role.
      const opsPhone = '+254700000011';
      const prisma = createTestPrisma();
      try {
        const company = await prisma.company.findFirstOrThrow({ where: { name: APPROVAL_COMPANY } });
        const op = await prisma.user.upsert({ where: { phone: opsPhone }, update: { status: 'ACTIVE', totpEnabled: false } as any, create: { phone: opsPhone, status: 'ACTIVE', totpEnabled: false } as any });
        const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
        const existing = await prisma.staffAssignment.findFirst({ where: { userId: op.id, companyId: company.id, roleId: role.id } });
        if (!existing) await prisma.staffAssignment.create({ data: { userId: op.id, companyId: company.id, roleId: role.id, active: true } });
        await prisma.otpRequestLog.deleteMany({ where: { phone: opsPhone } });
        await prisma.otpCooldown.deleteMany({ where: { phone: opsPhone } });
      } finally { await prisma.$disconnect(); }
      await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: opsPhone } });
      const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(opsPhone)}`)).json()).data.code;
      const loginBody = (await (await page.request.post('/api/v1/admin/auth/login', { data: { phone: opsPhone, code } })).json());
      const token = loginBody?.data?.accessToken;
      expect(token, 'ops login: ' + JSON.stringify(loginBody)).toBeTruthy();
      { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: opsPhone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const meRes = await page.request.get('/api/v1/auth/me', { headers: { Authorization: `Bearer ${token}` } });
      const meBody = await meRes.json();
      expect(meBody?.data?.role).toBe('OPERATIONS');
      const companyId = meBody?.data?.companyId;
      const routesRes = await page.request.get(`/api/v1/companies/${companyId}/routes`, { headers: { Authorization: `Bearer ${token}` } });
      const routesBody = await routesRes.json();
      expect(routesRes.status(), JSON.stringify(routesBody)).toBe(200);
      const routes = (routesBody.data ?? []) as any[];
      const route = routes.find((r: any) => r.name === 'Admin Approval Route');
      expect((await page.request.post(`/api/v1/routes/${route.id}/review`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
      expect((await page.request.post(`/api/v1/routes/${route.id}/approve`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
    });

    await test.step('approve fare (S4: OPERATIONS owns fare approval)', async () => {
      const opsPhone = '+254700000011';
      const prisma = createTestPrisma();
      try {
        await prisma.otpRequestLog.deleteMany({ where: { phone: opsPhone } });
        await prisma.otpCooldown.deleteMany({ where: { phone: opsPhone } });
        await prisma.user.updateMany({ where: { phone: opsPhone }, data: { totpEnabled: false } as any });
      } finally { await prisma.$disconnect(); }
      await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: opsPhone } });
      const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(opsPhone)}`)).json()).data.code;
      const loginBody = (await (await page.request.post('/api/v1/admin/auth/login', { data: { phone: opsPhone, code } })).json());
      const token = loginBody?.data?.accessToken;
      expect(token, 'ops login: ' + JSON.stringify(loginBody)).toBeTruthy();
      { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: opsPhone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const faresRes = await page.request.get('/api/v1/fares', { headers: { Authorization: `Bearer ${token}` } });
      const faresBody = await faresRes.json();
      expect(faresRes.status(), JSON.stringify(faresBody)).toBe(200);
      const fares = (faresBody.data ?? []) as any[];
      const fare = fares.find((f: any) => String(f.amount) === '1200' || String(f.totalAmount) === '1200') ?? fares[0];
      expect((await page.request.post(`/api/v1/fares/${fare.id}/review`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
      expect((await page.request.post(`/api/v1/fares/${fare.id}/approve`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
    });

    await test.step('approve location (S4: OPERATIONS owns location approval)', async () => {
      const opsPhone = '+254700000011';
      const prisma = createTestPrisma();
      try {
        await prisma.otpRequestLog.deleteMany({ where: { phone: opsPhone } });
        await prisma.otpCooldown.deleteMany({ where: { phone: opsPhone } });
        await prisma.user.updateMany({ where: { phone: opsPhone }, data: { totpEnabled: false } as any });
      } finally { await prisma.$disconnect(); }
      await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone: opsPhone } });
      const code = (await (await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(opsPhone)}`)).json()).data.code;
      const loginBody = (await (await page.request.post('/api/v1/admin/auth/login', { data: { phone: opsPhone, code } })).json());
      const token = loginBody?.data?.accessToken;
      expect(token, 'ops login: ' + JSON.stringify(loginBody)).toBeTruthy();
      { const p2=createTestPrisma(); try { await p2.user.updateMany({ where: { phone: opsPhone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
      const locsRes = await page.request.get('/api/v1/locations', { headers: { Authorization: `Bearer ${token}` } });
      const locsBody = await locsRes.json();
      expect(locsRes.status(), JSON.stringify(locsBody)).toBe(200);
      const locs = (locsBody.data ?? []) as any[];
      const loc = locs.find((l: any) => l.name === APPROVAL_LOCATION);
      expect((await page.request.post(`/api/v1/locations/${loc!.id}/approve`, { headers: { Authorization: `Bearer ${token}` }, data: { reason: 'e2e' } })).status()).toBe(200);
    });
  });
});

test.describe('Admin authenticator recovery codes', () => {
  test('a recovery code logs in once and cannot be reused', async ({ page, request }) => {
    const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
      data: { phone: RECOVERY_ADMIN_PHONE },
    });
    expect(bootstrap.ok()).toBeTruthy();
    // Ensure clean TOTP state for this test (test isolation; does not weaken assertion).
    { const p = createTestPrisma(); try { await p.user.updateMany({ where: { phone: RECOVERY_ADMIN_PHONE }, data: { totpEnabled: false, totpSecretEncrypted: null, totpRecoveryCodeHashes: [], totpFailedAttempts: 0, totpLockedUntil: null } as any }); } finally { await p.$disconnect(); } }

    const { recoveryCodes } = await loginAdminWithTotpSetup(page, RECOVERY_ADMIN_PHONE);
    expect(recoveryCodes).toHaveLength(10);

    await logout(page);

    await test.step('log in with a recovery code', async () => {
      await loginAdminWithRecoveryCode(page, RECOVERY_ADMIN_PHONE, recoveryCodes[0]!);
      await expect(page).toHaveURL(`${ADMIN_BASE}/admin/users`);
      await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
    });

    await logout(page);

    await test.step('the used recovery code is rejected', async () => {
      await loginAdminWithRecoveryCode(page, RECOVERY_ADMIN_PHONE, recoveryCodes[0]!);
      await expect(page.getByText('Invalid TOTP code')).toBeVisible();
      await expect(page).toHaveURL(`${ADMIN_BASE}/login`);
    });
  });
});

test.describe('Admin authenticator lockout', () => {
  test('five failed TOTP attempts lock further TOTP login', async ({ page, request }) => {
    const bootstrap = await request.post('/api/v1/dev/bootstrap-admin', {
      data: { phone: LOCKOUT_ADMIN_PHONE },
    });
    expect(bootstrap.ok()).toBeTruthy();
    // Ensure clean TOTP state for this test (test isolation; does not weaken assertion).
    { const p = createTestPrisma(); try { await p.user.updateMany({ where: { phone: LOCKOUT_ADMIN_PHONE }, data: { totpEnabled: false, totpSecretEncrypted: null, totpRecoveryCodeHashes: [], totpFailedAttempts: 0, totpLockedUntil: null } as any }); } finally { await p.$disconnect(); } }

    const { secret } = await loginAdminWithTotpSetup(page, LOCKOUT_ADMIN_PHONE);
    await logout(page);

    const correct = generateTotp(secret);
    const wrong = correct === '000000' ? '111111' : '000000';

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await attemptAdminTotpLogin(page, LOCKOUT_ADMIN_PHONE, wrong);
      await expect(page.getByText('Invalid TOTP code')).toBeVisible();
    }

    const prisma = createTestPrisma();
    try {
      const user = await prisma.user.findUniqueOrThrow({ where: { phone: LOCKOUT_ADMIN_PHONE } });
      expect(user.totpFailedAttempts).toBe(5);
      expect(user.totpLockedUntil).not.toBeNull();
    } finally {
      await prisma.$disconnect();
    }

    await test.step('locked account rejects even a valid TOTP code', async () => {
      await attemptAdminTotpLogin(page, LOCKOUT_ADMIN_PHONE, generateTotp(secret));
      await expect(page.getByText('TOTP verification is temporarily locked')).toBeVisible();
      await expect(page).toHaveURL(`${ADMIN_BASE}/login`);
    });
  });
});

