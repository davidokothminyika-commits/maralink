import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createSessionService } from '../src/lib/session-service';
import { seedRolesAndPermissions } from '../src/lib/seed-roles';
import { signAccessToken } from '../src/lib/token';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');
function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

async function tokenFor(phone: string, role: string, companyId?: string) {
  const sessionService = createSessionService(prisma);
  const user = await prisma.user.upsert({
    where: { phone },
    update: {},
    create: { phone, status: 'ACTIVE' },
  });
  const session = await sessionService.createSession(
    user.id,
    role,
    companyId,
    undefined,
    undefined,
    false,
  );
  const token = await signAccessToken(
    { sub: user.id, sid: session.id, role, companyId },
    TEST_AUTH_SECRET,
    '1h',
  );
  return { token, userId: user.id };
}

async function assignStaff(userId: string, companyId: string, roleName: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
  const existing = await prisma.staffAssignment.findFirst({
    where: { userId, companyId, roleId: role.id, officeId: null },
  });
  if (existing) {
    await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
    return;
  }
  await prisma.staffAssignment.create({
    data: { userId, companyId, roleId: role.id, active: true },
  });
}

describe('unapproved company work restrictions', () => {
  const statuses = ['DRAFT', 'SUSPENDED', 'REJECTED'] as const;

  beforeAll(async () => {
    await seedRolesAndPermissions(prisma);
  });

  for (const status of statuses) {
    it(`blocks operator admin/staff work endpoints when company is ${status}`, async () => {
      const app = testApp();
      const suffix = status.toLowerCase();
      let company = await prisma.company.findFirst({ where: { isMaralink: true } });
      if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status, isMaralink: true } });
      else company = await prisma.company.update({ where: { id: company.id }, data: { status } });
      const opAdmin = await tokenFor(
        `+25471110${status === 'DRAFT' ? '01' : status === 'SUSPENDED' ? '02' : '03'}`,
        'OPERATOR_ADMIN',
        company.id,
      );
      const opStaff = await tokenFor(
        `+25471120${status === 'DRAFT' ? '01' : status === 'SUSPENDED' ? '02' : '03'}`,
        'OPERATOR_STAFF',
        company.id,
      );
      const boarding = await tokenFor(
        `+25471130${status === 'DRAFT' ? '01' : status === 'SUSPENDED' ? '02' : '03'}`,
        'BOARDING_STAFF',
        company.id,
      );
      await assignStaff(opAdmin.userId, company.id, 'OPERATOR_ADMIN');
      await assignStaff(opStaff.userId, company.id, 'OPERATOR_STAFF');
      await assignStaff(boarding.userId, company.id, 'BOARDING_STAFF');

      const origin = await prisma.location.create({
        data: { name: `O-${suffix}-${Date.now()}`, status: 'APPROVED' },
      });
      const dest = await prisma.location.create({
        data: { name: `D-${suffix}-${Date.now()}`, status: 'APPROVED' },
      });
      const route = await prisma.route.create({
        data: {
          companyId: company.id,
          name: `R-${suffix}`,
          status: 'DRAFT',
          originLocationId: origin.id,
          destinationLocationId: dest.id,
          createdByUserId: opAdmin.userId,
        },
      });
      const vehicle = await prisma.vehicle.create({
        data: {
          companyId: company.id,
          registrationNumber: `K${suffix.toUpperCase()}001A`,
          capacity: 14,
        },
      });
      const layout = await prisma.seatLayout.create({
        data: {
          companyId: company.id,
          name: `L-${suffix}`,
          capacity: 14,
          version: 1,
          layout: { seats: [] } as unknown as object,
        },
      });
      const trip = await prisma.trip.create({
        data: {
          companyId: company.id,
          routeId: route.id,
          vehicleId: vehicle.id,
          seatLayoutId: layout.id,
          departureAt: new Date(Date.now() + 86400000),
          status: 'DRAFT',
        },
      });

      const cases: Array<{ name: string; req: () => Promise<request.Response> }> = [
        {
          name: 'fleet list',
          req: () =>
            request(app)
              .get(`/api/v1/companies/${company.id}/vehicles`)
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
        {
          name: 'fleet create',
          req: () =>
            request(app)
              .post(`/api/v1/companies/${company.id}/vehicles`)
              .set('Authorization', `Bearer ${opAdmin.token}`)
              .send({ registrationNumber: `X${suffix}1`, capacity: 14 }),
        },
        {
          name: 'routes list',
          req: () =>
            request(app)
              .get(`/api/v1/companies/${company.id}/routes`)
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
        {
          name: 'fares list',
          req: () =>
            request(app)
              .get(`/api/v1/companies/${company.id}/fares`)
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
        {
          name: 'trips list',
          req: () =>
            request(app)
              .get(`/api/v1/companies/${company.id}/trips`)
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
        {
          name: 'trip create',
          req: () =>
            request(app)
              .post(`/api/v1/companies/${company.id}/trips`)
              .set('Authorization', `Bearer ${opAdmin.token}`)
              .send({
                routeId: route.id,
                vehicleId: vehicle.id,
                seatLayoutId: layout.id,
                departureAt: new Date(Date.now() + 172800000).toISOString(),
              }),
        },
        {
          name: 'staff list',
          req: () =>
            request(app)
              .get(`/api/v1/companies/${company.id}/staff-assignments`)
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
        {
          name: 'staff create',
          req: () =>
            request(app)
              .post(`/api/v1/companies/${company.id}/staff-assignments`)
              .set('Authorization', `Bearer ${opAdmin.token}`)
              .send({ phone: '+254700009999', role: 'BOARDING_STAFF' }),
        },
        {
          name: 'boarding trips list (op admin)',
          req: () =>
            request(app)
              .get('/api/v1/boarding/trips')
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
        {
          name: 'boarding trips list (boarding staff)',
          req: () =>
            request(app)
              .get('/api/v1/boarding/trips')
              .set('Authorization', `Bearer ${boarding.token}`),
        },
        {
          name: 'trip assignment list',
          req: () =>
            request(app)
              .get(`/api/v1/trips/${trip.id}/assignments`)
              .set('Authorization', `Bearer ${opAdmin.token}`),
        },
      ];

      for (const c of cases) {
        const res = await c.req();
        expect(res.status, `${status} ${c.name}`).toBe(403);
        expect(
          String(res.body?.error?.message || '').toLowerCase(),
          `${status} ${c.name} message`,
        ).toContain('approved');
      }

      // operator staff (company user) must also be refused on company work endpoint
      const staffTripRes = await request(app)
        .get(`/api/v1/trips/${trip.id}`)
        .set('Authorization', `Bearer ${opStaff.token}`);
      expect(staffTripRes.status).toBe(403);

      const boardingScanPreview = await request(app)
        .post(`/api/v1/boarding/trips/${trip.id}/scan/preview`)
        .set('Authorization', `Bearer ${boarding.token}`)
        .send({ mode: 'reference', ticketReference: 'TKT-FAKE' });
      expect(boardingScanPreview.status).toBe(403);
    });
  }

  it('allows work endpoints for an APPROVED company (not blocked by approval guard)', async () => {
    const app = testApp();
    const company = await prisma.company.create({
      data: { name: 'Approved Co', status: 'APPROVED', isMaralink: false },
    });
    const opAdmin = await tokenFor('+25471110999', 'OPERATOR_ADMIN', company.id);
    await assignStaff(opAdmin.userId, company.id, 'OPERATOR_ADMIN');
    const res = await request(app)
      .get(`/api/v1/companies/${company.id}/vehicles`)
      .set('Authorization', `Bearer ${opAdmin.token}`);
    expect(res.status).toBe(200);
  });
});
