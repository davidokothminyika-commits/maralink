/* eslint-disable @typescript-eslint/no-explicit-any */
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';
import { clearOtpRateLimits } from './admin-helpers';

const ADMIN_PHONE = '+254799000097';
const OPS_PHONE = '+254799000098';
const STAFF_PHONE = '+254711222334';

test.beforeEach(async () => {
  await clearOtpRateLimits();
});

async function devCode(request: APIRequestContext, phone: string): Promise<string> {
  let code: string | null = null;
  await expect
    .poll(
      async () => {
        const res = await request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
        const body = await res.json();
        code = body?.data?.code ?? null;
        return code;
      },
      { timeout: 10000 },
    )
    .toBeTruthy();
  return code as unknown as string;
}

async function apiLogin(
  request: APIRequestContext,
  phone: string,
): Promise<{ token: string; userId: string }> {
  await request.post('/api/v1/auth/otp/request', { data: { phone } });
  const code = await devCode(request, phone);
  const login = await request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await login.json();
  return { token: body.data.accessToken, userId: body.data.user.id };
}

async function loginWithPhone(page: Page, phone: string) {
  // S4: admin-app roles must sign in through admin app with TOTP. Use API+token injection for main-client e2e.
  await clearOtpRateLimits();
  const prismaLocal = createTestPrisma();
  let isAdminApp = false;
  try {
    await prismaLocal.otpRequestLog.deleteMany({ where: { phone } }); await prismaLocal.otpCooldown.deleteMany({ where: { phone } });
    const u = await prismaLocal.user.findUnique({ where: { phone }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
    isAdminApp = !!u?.staffAssignments.some((a: any) => ['ADMINISTRATOR','OPERATIONS','FINANCE'].includes(a.role?.name));
    if (isAdminApp) await prismaLocal.user.updateMany({ where: { phone }, data: { totpEnabled: false } as any });
  } finally { await prismaLocal.$disconnect(); }
  const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
  const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
  await page.request.post(otpPath, { data: { phone } });
  const code = await devCode(page.request, phone);
  const loginRes = await page.request.post(loginPath, { data: { phone, code } });
  const body = await loginRes.json();
  const accessToken = body?.data?.accessToken; const refreshToken = body?.data?.refreshToken;
  if (!accessToken) throw new Error('Login failed: ' + JSON.stringify(body));
  if (isAdminApp) { const p2 = createTestPrisma(); try { await p2.user.updateMany({ where: { phone }, data: { totpEnabled: true } as any }); } finally { await p2.$disconnect(); } }
  await page.goto('/login');
  await page.evaluate(({ at, rt }) => { localStorage.setItem('maralink_token', at); localStorage.setItem('maralink_refresh_token', rt); }, { at: accessToken, rt: refreshToken });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible();
}

test.describe('Staff assignment and registration', () => {
  let prisma: ReturnType<typeof createTestPrisma>;
  let tripId: string;

  test.beforeAll(async ({ request }) => {
    await clearOtpRateLimits();
    prisma = createTestPrisma();


    const locations = await prisma.location.findMany();
    const loc = (name: string) => locations.find((l) => l.name === name)!;
    const nairobi = loc('Nairobi');
    const kisumu = loc('Kisumu');
    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
    else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', name: 'Maralink', isMaralink: true } });
    const layout = await prisma.seatLayout.create({
      data: {
        companyId: company.id,
        name: 'ST',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1A' },
            { id: 's2', label: '1B' },
          ],
        },
      },
    });
    const vehicle = await prisma.vehicle.create({
      data: { companyId: company.id, registrationNumber: 'ST-001', capacity: 2, status: 'ACTIVE' },
    });
    const route = await prisma.route.create({
      data: {
        companyId: company.id,
        originLocationId: nairobi.id,
        destinationLocationId: kisumu.id,
        status: 'APPROVED',
      },
    });
    await prisma.routeStop.createMany({
      data: [
        { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
        { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
      ],
    });
    const trip = await prisma.trip.create({
      data: {
        companyId: company.id,
        routeId: route.id,
        vehicleId: vehicle.id,
        seatLayoutId: layout.id,
        departureAt: new Date('2027-04-01T08:00:00.000Z'),
        status: 'PUBLISHED',
      },
    });
    tripId = trip.id;
    await prisma.tripStop.createMany({
      data: [
        { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
        { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
      ],
    });

    // Ensure admin (staff management per S4) exists and is assigned to company
    const admin = await apiLogin(request, ADMIN_PHONE);
    const adminRole = await prisma.role.findUnique({ where: { name: 'ADMINISTRATOR' } });
    if (!adminRole) throw new Error('ADMINISTRATOR role missing');
    await prisma.staffAssignment
      .upsert({
        where: {
          userId_companyId_roleId_officeId: {
            userId: admin.userId,
            companyId: company.id,
            roleId: adminRole.id,
            officeId: null as never,
          },
        },
        update: { active: true },
        create: { userId: admin.userId, companyId: company.id, roleId: adminRole.id, active: true },
      })
      .catch(async () => {
        await prisma.staffAssignment.create({
          data: { userId: admin.userId, companyId: company.id, roleId: adminRole.id, active: true },
        });
      });

    // OPERATIONS user for trip assignment (S4: OPERATIONS owns assignments)
    const ops = await apiLogin(request, OPS_PHONE);
    const opRole = await prisma.role.findUnique({ where: { name: 'OPERATIONS' } });
    if (!opRole) throw new Error('OPERATIONS role missing');
    await prisma.staffAssignment
      .upsert({
        where: {
          userId_companyId_roleId_officeId: {
            userId: ops.userId,
            companyId: company.id,
            roleId: opRole.id,
            officeId: null as never,
          },
        },
        update: { active: true },
        create: { userId: ops.userId, companyId: company.id, roleId: opRole.id, active: true },
      })
      .catch(async () => {
        await prisma.staffAssignment.create({
          data: { userId: ops.userId, companyId: company.id, roleId: opRole.id, active: true },
        });
      });

    // Ensure staff user account exists (registration prerequisite)
    await apiLogin(request, STAFF_PHONE);
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('add staff, assign role, disable/enable, and assign to trip', async ({ page }) => {
    test.slow();
    // S4: ADMINISTRATOR owns staff management.
    await loginWithPhone(page, ADMIN_PHONE);
    await page.goto('/staff');
    await expect(page.getByRole('heading', { name: 'Staff & boarding assignments' })).toBeVisible();
    await expect(page.getByText('Company staff')).toBeVisible();
    await expect(page.getByText('Trip assignments')).toBeVisible();

    // Add staff (registration/assignment by phone)
    await page.getByLabel('Staff phone / Simu ya mfanyakazi').fill(STAFF_PHONE);
    await page.getByLabel('Role').selectOption('BOARDING');
    await page.getByRole('button', { name: 'Add staff' }).click();
    await expect(page.getByText('Staff added.')).toBeVisible();
    await expect(page.getByText(STAFF_PHONE).first()).toBeVisible();

    // Refresh staff list
    await page.getByRole('button', { name: 'Refresh' }).first().click();
    await expect(page.getByText(STAFF_PHONE).first()).toBeVisible();

    // Disable then enable staff
    const staffRow = page.locator('li').filter({ hasText: STAFF_PHONE }).first();
    await expect(staffRow).toBeVisible();
    await staffRow.getByRole('button', { name: 'Disable' }).click();
    await expect(page.getByText('Staff disabled.')).toBeVisible();
    await staffRow.getByRole('button', { name: 'Enable' }).click();
    await expect(page.getByText('Staff enabled.')).toBeVisible();

    // S4: OPERATIONS owns trip assignments.
    await loginWithPhone(page, OPS_PHONE);
    await page.goto('/staff');
    await expect(page.getByRole('heading', { name: 'Staff & boarding assignments' })).toBeVisible();

    // Assign staff to trip
    await expect(page.getByLabel('Trip').locator(`option[value="${tripId}"]`)).toHaveCount(1);
    await page.getByLabel('Trip').selectOption(tripId);
    await expect(
      page.getByLabel('Boarding staff member').locator('option', { hasText: STAFF_PHONE }),
    ).toHaveCount(1);
    await page.getByLabel('Boarding staff member').selectOption({ label: STAFF_PHONE });
    await page.getByRole('button', { name: 'Assign to trip' }).click();
    await expect(page.getByText('Assigned to trip.')).toBeVisible();

    // Disable trip assignment
    const tripRow = page
      .locator('section')
      .filter({ hasText: 'Trip assignments' })
      .locator('li')
      .filter({ hasText: STAFF_PHONE })
      .first();
    await tripRow.getByRole('button', { name: 'Disable' }).click();
    await expect(page.getByText('Trip assignment disabled.')).toBeVisible();

    // No error alerts
    await expect(page.locator('[role="alert"]')).toHaveCount(0);
  });
});

