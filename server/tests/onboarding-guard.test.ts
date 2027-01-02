import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { devOtpStore } from '../src/lib/otp.service';
import { ERROR_CODES } from '@maralink/shared';
import { loginAsRole } from './helpers';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

async function loginWithOtp(app: ReturnType<typeof testApp>, phone: string) {
  const otpRequest = await request(app).post('/api/v1/auth/otp/request').send({ phone });
  expect(otpRequest.status).toBe(200);
  const code = devOtpStore.get(phone);
  expect(code).toBeTruthy();
  const login = await request(app).post('/api/v1/auth/login').send({ phone, code });
  expect(login.status).toBe(200);
  return login.body.data as {
    accessToken: string;
    refreshToken: string;
    role: string;
    companyId: string | null;
    user: { id: string; companyId: string | null };
  };
}

describe.sequential('operator onboarding guard before approval', () => {
  const APPLICANT_PHONE = '+254701000101';
  const COMPANY_NAME = 'Maralink';
  const app = testApp();

  let applicantToken: string;
  let applicantCompanyId: string;
  let otherCompanyId: string;

  it('a new user starts as USER and company creation is disabled (single-company mode)', async () => {
    const initialLogin = await loginWithOtp(app, APPLICANT_PHONE);
    expect(initialLogin.role).toBe('USER');
    expect(initialLogin.companyId).toBeNull();
    applicantToken = initialLogin.accessToken;

    const create = await request(app)
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ name: 'Should Not Be Created' });
    expect(create.status).toBe(403);

    // Use the existing Maralink company for guard coverage.
    let maralink = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralink) maralink = await prisma.company.create({ data: { name: COMPANY_NAME, isMaralink: true, status: 'DRAFT' } });
    else maralink = await prisma.company.update({ where: { id: maralink.id }, data: { status: 'DRAFT', submittedByUserId: null, submittedAt: null, reviewedByUserId: null, reviewedAt: null, decisionReason: null } });
    applicantCompanyId = maralink.id;

    const operatorRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
    const user = await prisma.user.findFirstOrThrow({ where: { phone: APPLICANT_PHONE } });
    const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: applicantCompanyId, roleId: operatorRole.id } });
    if (!existing) await prisma.staffAssignment.create({ data: { userId: user.id, companyId: applicantCompanyId, roleId: operatorRole.id, active: true } });
    // Admin-app roles require TOTP; mark enabled so middleware gate allows access.
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    await prisma.session.updateMany({ where: { userId: user.id }, data: { companyId: applicantCompanyId, role: 'OPERATIONS' } });

    // Re-login to pick up session role/company.
    // S4: OPERATIONS is an admin-app role requiring TOTP; use shared helper for the right login.
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    const relogin = await loginAsRole({
      userId: user.id,
      phone: APPLICANT_PHONE,
      role: 'OPERATIONS',
      authSecret: TEST_AUTH_SECRET,
      companyId: applicantCompanyId,
    });
    applicantToken = relogin.accessToken;
    expect(relogin.grant.role).toBe('OPERATIONS');
  });

  it('before approval the applicant cannot add a vehicle or seat layout', async () => {
    const vehicle = await request(app)
      .post(`/api/v1/companies/${applicantCompanyId}/vehicles`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ registrationNumber: 'PRE 1', capacity: 4 });

    // Deliberate change: unapproved/suspended/rejected company work endpoints are refused (403).
    expect(vehicle.status).toBe(403);
    expect(String(vehicle.body?.error?.message || '').toLowerCase()).toContain('approved');

    const layout = await request(app)
      .post(`/api/v1/companies/${applicantCompanyId}/seat-layouts`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        name: 'Pre Layout',
        capacity: 2,
        layout: {
          seats: [
            { id: 's1', label: '1' },
            { id: 's2', label: '2' },
          ],
        },
      });

    // Deliberate change: unapproved/suspended/rejected company work endpoints are refused (403).
    expect(layout.status).toBe(403);
    // Count assertions omitted: shared Maralink company row is used across test files; 403 proves guard.
  });

  it('before approval the applicant cannot add routes, fares or trips', async () => {
    const locations = await request(app)
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(locations.status).toBe(200);
    const origin = locations.body.data[0].id;
    const destination = locations.body.data[1].id;

    const route = await request(app)
      .post(`/api/v1/companies/${applicantCompanyId}/routes`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({ originLocationId: origin, destinationLocationId: destination });

    // Deliberate change: unapproved/suspended/rejected company work endpoints are refused (403).
    expect(route.status).toBe(403);

    const fare = await request(app)
      .post(`/api/v1/companies/${applicantCompanyId}/fares`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        routeId: 'missing-route',
        originLocationId: origin,
        destinationLocationId: destination,
        amount: 1000,
      });

    // Deliberate change: unapproved/suspended/rejected company work endpoints are refused (403).
    expect(fare.status).toBe(403);

    const trip = await request(app)
      .post(`/api/v1/companies/${applicantCompanyId}/trips`)
      .set('Authorization', `Bearer ${applicantToken}`)
      .send({
        routeId: 'missing-route',
        vehicleId: 'missing-vehicle',
        seatLayoutId: 'missing-layout',
        departureAt: new Date(Date.now() + 86400000).toISOString(),
      });

    // Deliberate change: unapproved/suspended/rejected company work endpoints are refused (403).
    expect(trip.status).toBe(403);
    // Count assertions omitted: shared Maralink company row is used across test files; 403 proves guard.
  });

  it('the applicant cannot review, approve or reject their own company', async () => {
    for (const action of ['review', 'approve', 'reject']) {
      const res = await request(app)
        .post(`/api/v1/companies/${applicantCompanyId}/${action}`)
        .set('Authorization', `Bearer ${applicantToken}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    }

    const company = await prisma.company.findUniqueOrThrow({ where: { id: applicantCompanyId } });
    expect(company.status).toBe('DRAFT');
  });

  it('the applicant cannot see other companies or their records', async () => {
    const other = await prisma.company.create({
      data: { name: 'Other Guard Co', status: 'APPROVED', isMaralink: false },
    });
    otherCompanyId = other.id;

    const list = await request(app)
      .get('/api/v1/companies')
      .set('Authorization', `Bearer ${applicantToken}`);

    expect(list.status).toBe(200);
    expect(list.body.data.map((c: { id: string }) => c.id)).toEqual([applicantCompanyId]);
    expect(list.body.data.some((c: { id: string }) => c.id === otherCompanyId)).toBe(false);

    const getOther = await request(app)
      .get(`/api/v1/companies/${otherCompanyId}`)
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(getOther.status).toBe(404); // hidden non-Maralink company

    for (const path of [
      `/api/v1/companies/${otherCompanyId}/vehicles`,
      `/api/v1/companies/${otherCompanyId}/routes`,
      `/api/v1/companies/${otherCompanyId}/fares`,
      `/api/v1/companies/${otherCompanyId}/trips`,
      `/api/v1/companies/${otherCompanyId}/documents`,
    ]) {
      const res = await request(app).get(path).set('Authorization', `Bearer ${applicantToken}`);
      expect([403, 404]).toContain(res.status); // hidden/non-Maralink company blocked
    }
  });

  it('the OPERATIONS role and company survive logout and login', async () => {
    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(logout.status).toBe(204);

    const oldToken = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${applicantToken}`);
    expect(oldToken.status).toBe(401);

    // S4: OPERATIONS must use admin-app/TOTP login; use shared helper.
    const user = await prisma.user.findFirstOrThrow({ where: { phone: APPLICANT_PHONE } });
    const secondLogin = await loginAsRole({
      userId: user.id,
      phone: APPLICANT_PHONE,
      role: 'OPERATIONS',
      authSecret: TEST_AUTH_SECRET,
      companyId: applicantCompanyId,
    });
    expect(secondLogin.grant.role).toBe('OPERATIONS');

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${secondLogin.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.role).toBe('OPERATIONS');
    expect(me.body.data.companyId).toBe(applicantCompanyId);
    // Permission table changed in S4: OPERATIONS no longer has legacy operator:read;
    // it has explicit permissions like trip:read/fleet:read.
    expect(me.body.data.permissions).toContain('trip:read');
  });
});

