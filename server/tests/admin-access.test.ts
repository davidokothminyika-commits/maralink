import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

describe('admin API access control', () => {
  const ADMIN_PHONE = '+254700000000';
  const PASSENGER_PHONE = '+254711111111';
  const OPERATOR_PHONE = '+254733333333';

  let adminAccessToken: string;
  let passengerAccessToken: string;
  let operatorAccessToken: string;

  beforeAll(async () => {
    await prisma.user.deleteMany();
    await prisma.staffAssignment.deleteMany();
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
  });

  beforeEach(async () => {
    // Admin user + assignment.
    async function ensureAssignment(
      userId: string,
      companyId: string,
      roleId: string,
    ): Promise<void> {
      const existing = await prisma.staffAssignment.findFirst({
        where: { userId, companyId, roleId, officeId: null },
      });
      if (existing) {
        await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
      } else {
        await prisma.staffAssignment.create({ data: { userId, companyId, roleId, active: true } });
      }
    }

    const adminUser = await prisma.user.upsert({
      where: { phone: ADMIN_PHONE },
      update: { status: 'ACTIVE' },
      create: { phone: ADMIN_PHONE, status: 'ACTIVE' },
    });
    let maralink = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralink) {
      maralink = await prisma.company.create({
        data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
      });
    }
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'MARALINK_ADMIN' } });
    await ensureAssignment(adminUser.id, maralink.id, adminRole.id);

    // Passenger user (no assignment).
    const passengerUser = await prisma.user.upsert({
      where: { phone: PASSENGER_PHONE },
      update: { status: 'ACTIVE' },
      create: { phone: PASSENGER_PHONE, status: 'ACTIVE' },
    });

    // Operator admin user + assignment.
    const operatorUser = await prisma.user.upsert({
      where: { phone: OPERATOR_PHONE },
      update: { status: 'ACTIVE' },
      create: { phone: OPERATOR_PHONE, status: 'ACTIVE' },
    });
    let opCompany = await prisma.company.findFirst({ where: { name: 'OpCo' } });
    if (!opCompany) {
      opCompany = await prisma.company.create({
        data: { name: 'OpCo', status: 'APPROVED', isMaralink: false },
      });
    }
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    await ensureAssignment(operatorUser.id, opCompany.id, opRole.id);

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);

    const adminCreds = await authService.issueCredentialsForPhone(
      { userId: adminUser.id, phone: ADMIN_PHONE, code: 'test', requestId: undefined },
      { role: 'MARALINK_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
      { isAdmin: true },
    );
    adminAccessToken = adminCreds.accessToken;

    const passengerCreds = await authService.issueCredentialsForPhone(
      { userId: passengerUser.id, phone: PASSENGER_PHONE, code: 'test', requestId: undefined },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    );
    passengerAccessToken = passengerCreds.accessToken;

    const operatorCreds = await authService.issueCredentialsForPhone(
      { userId: operatorUser.id, phone: OPERATOR_PHONE, code: 'test', requestId: undefined },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );
    operatorAccessToken = operatorCreds.accessToken;
  });

  it('admin can access admin users endpoint', async () => {
    const res = await request(testApp())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminAccessToken}`);
    expect(res.status).toBe(200);
  });

  it('passenger cannot access admin users endpoint', async () => {
    const res = await request(testApp())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${passengerAccessToken}`);
    expect(res.status).toBe(403);
  });

  it('operator cannot access admin users endpoint', async () => {
    const res = await request(testApp())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${operatorAccessToken}`);
    expect(res.status).toBe(403);
  });

  it('unauthenticated request is rejected', async () => {
    const res = await request(testApp()).get('/api/v1/admin/users');
    expect(res.status).toBe(401);
  });
});
