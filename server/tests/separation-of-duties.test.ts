import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestPrisma, seedTestBaseline } from './test-database';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createSessionService } from '../src/lib/session-service';
import { createAuthService, resolveRoleAndPermissions } from '../src/lib/auth.service';

const prisma = createTestPrisma();
const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

async function tokenFor(userId: string, phone: string, role: string, companyId?: string) {
  const TOTP_REQUIRED_ROLES = new Set(['ADMINISTRATOR', 'OPERATIONS', 'FINANCE']);
  if (TOTP_REQUIRED_ROLES.has(role)) {
    await prisma.user.update({ where: { id: userId }, data: { totpEnabled: true } });
  }
  const sessionService = createSessionService(prisma);
  const authService = createAuthService(sessionService);
  const grant = await resolveRoleAndPermissions(role);
  const creds = await authService.issueCredentialsForPhone(
    { userId, phone, code: 'test', requestId: undefined, companyId },
    { role, permissions: grant.permissions },
    TEST_AUTH_SECRET,
  );
  return creds.accessToken;
}

describe('separation of duties', () => {
  let operatorToken: string;
  let operator2Token: string;
  let adminToken: string;
  let admin2Token: string;
  let operatorUserId: string;
  let operator2UserId: string;
  let adminUserId: string;
  let admin2UserId: string;
  let companyId: string;

  beforeAll(async () => {
    await prisma.$connect();
    await seedTestBaseline(prisma);
    await prisma.bookingLeg.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.ticket.deleteMany();
    await prisma.fare.deleteMany();
    await prisma.trip.deleteMany();
    await prisma.routeStop.deleteMany();
    await prisma.route.deleteMany();
    await prisma.companyDocument.deleteMany();
    await prisma.location.deleteMany({ where: { name: { startsWith: 'SoD-' } } });
    await prisma.company.deleteMany({ where: { name: { startsWith: 'SoD' } } });
    await prisma.staffAssignment.deleteMany({
      where: { user: { phone: { in: ['+254700100001', '+254700100002', '+254700100003', '+254700100004'] } } },
    });
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.user.deleteMany({ where: { phone: { in: ['+254700100001', '+254700100002', '+254700100003', '+254700100004'] } } });

    const operator = await prisma.user.create({ data: { phone: '+254700100001', status: 'ACTIVE' } });
    const operator2 = await prisma.user.create({ data: { phone: '+254700100003', status: 'ACTIVE' } });
    const admin = await prisma.user.create({ data: { phone: '+254700100002', status: 'ACTIVE' } });
    const admin2 = await prisma.user.create({ data: { phone: '+254700100004', status: 'ACTIVE' } });
    operatorUserId = operator.id;
    operator2UserId = operator2.id;
    adminUserId = admin.id;
    admin2UserId = admin2.id;

    let maralink = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralink) maralink = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' } });
    companyId = maralink.id;

    const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'ADMINISTRATOR' } });
    for (const uid of [adminUserId, admin2UserId]) {
      await prisma.staffAssignment.create({ data: { userId: uid, companyId, roleId: adminRole.id, active: true } });
    }
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
    for (const uid of [operatorUserId, operator2UserId]) {
      await prisma.staffAssignment.create({ data: { userId: uid, companyId, roleId: opRole.id, active: true } });
    }

    operatorToken = await tokenFor(operatorUserId, '+254700100001', 'OPERATIONS', companyId);
    operator2Token = await tokenFor(operator2UserId, '+254700100003', 'OPERATIONS', companyId);
    adminToken = await tokenFor(adminUserId, '+254700100002', 'ADMINISTRATOR', companyId);
    admin2Token = await tokenFor(admin2UserId, '+254700100004', 'ADMINISTRATOR', companyId);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function makeRouteDraft(name: string) {
    const origin = await prisma.location.create({ data: { name: `SoD-${name}-O-${Date.now()}`, status: 'APPROVED' } });
    const dest = await prisma.location.create({ data: { name: `SoD-${name}-D-${Date.now()}`, status: 'APPROVED' } });
    const r = await request(testApp())
      .post(`/api/v1/companies/${companyId}/routes`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ originLocationId: origin.id, destinationLocationId: dest.id, name });
    expect(r.status).toBe(201);
    const routeId = r.body.data.id as string;
    await prisma.routeStop.create({ data: { routeId, locationId: origin.id, sequence: 1, stopType: 'ORIGIN' } });
    await prisma.routeStop.create({ data: { routeId, locationId: dest.id, sequence: 2, stopType: 'DESTINATION' } });
    await request(testApp()).post(`/api/v1/routes/${routeId}/submit`).set('Authorization', `Bearer ${operatorToken}`).expect(200);
    return { routeId, originId: origin.id, destId: dest.id };
  }

  async function makeFareDraft(routeId: string, originId: string, destId: string) {
    const f = await request(testApp())
      .post(`/api/v1/companies/${companyId}/fares`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ routeId, originLocationId: originId, destinationLocationId: destId, amount: 500 });
    expect(f.status).toBe(201);
    const fareId = f.body.data.id as string;
    await request(testApp()).post(`/api/v1/fares/${fareId}/submit`).set('Authorization', `Bearer ${operatorToken}`).expect(200);
    return fareId;
  }

  async function makeLocationRequest() {
    const res = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ name: `SoD-Stop-${Date.now()}`, companyId });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  }

  async function makeDocument() {
    const doc = await request(testApp())
      .post(`/api/v1/companies/${companyId}/documents`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ type: 'license', reference: `ref-${Date.now()}` });
    expect(doc.status).toBe(201);
    return doc.body.data.id as string;
  }

  it('route approval: two-person off allows self-approval with reason (audited); on blocks', async () => {
    const { routeId } = await makeRouteDraft('R-off');
    // Force submittedBy to same actor to test self-approval.
    await prisma.route.update({ where: { id: routeId }, data: { submittedByUserId: operatorUserId } });

    process.env.TWO_PERSON_APPROVAL = 'on';
    const blocked = await request(testApp()).post(`/api/v1/routes/${routeId}/review`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self' });
    expect(blocked.status).toBe(403);

    process.env.TWO_PERSON_APPROVAL = 'off';
    const review = await request(testApp()).post(`/api/v1/routes/${routeId}/review`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self review reason' });
    expect(review.status).toBe(200);
    const approve = await request(testApp()).post(`/api/v1/routes/${routeId}/approve`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self approve reason' });
    expect(approve.status).toBe(200);

    const audits = await prisma.auditLog.findMany({ where: { resourceType: 'Route', resourceId: routeId, action: { in: ['route_review_start', 'route_approve'] } } });
    expect(audits.length).toBeGreaterThanOrEqual(2);
    for (const a of audits) expect(String(a.summary)).toContain('self-approval');
  });

  it('route approval: two-person on allows independent decision', async () => {
    const { routeId } = await makeRouteDraft('R-on');
    await prisma.route.update({ where: { id: routeId }, data: { submittedByUserId: operatorUserId } });
    process.env.TWO_PERSON_APPROVAL = 'on';
    const review = await request(testApp()).post(`/api/v1/routes/${routeId}/review`).set('Authorization', `Bearer ${operator2Token}`).send({ reason: 'independent' });
    expect(review.status).toBe(200);
    const approve = await request(testApp()).post(`/api/v1/routes/${routeId}/approve`).set('Authorization', `Bearer ${operator2Token}`).send({ reason: 'independent' });
    expect(approve.status).toBe(200);
    process.env.TWO_PERSON_APPROVAL = 'off';
  });

  it('fare approval: two-person off allows self-approval with reason (audited); on blocks', async () => {
    const { routeId, originId, destId } = await makeRouteDraft('F-off');
    await prisma.route.update({ where: { id: routeId }, data: { status: 'APPROVED' } });
    const fareId = await makeFareDraft(routeId, originId, destId);
    await prisma.fare.update({ where: { id: fareId }, data: { submittedByUserId: operatorUserId } });

    process.env.TWO_PERSON_APPROVAL = 'on';
    const blocked = await request(testApp()).post(`/api/v1/fares/${fareId}/review`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self' });
    expect(blocked.status).toBe(403);

    process.env.TWO_PERSON_APPROVAL = 'off';
    const review = await request(testApp()).post(`/api/v1/fares/${fareId}/review`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self review reason' });
    expect(review.status).toBe(200);
    const approve = await request(testApp()).post(`/api/v1/fares/${fareId}/approve`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self approve reason' });
    expect(approve.status).toBe(200);

    const audits = await prisma.auditLog.findMany({ where: { resourceType: 'Fare', resourceId: fareId, action: { in: ['fare_review_start', 'fare_approve'] } } });
    expect(audits.length).toBeGreaterThanOrEqual(2);
    for (const a of audits) expect(String(a.summary)).toContain('self-approval');
  });

  it('fare approval: two-person on allows independent decision', async () => {
    const { routeId, originId, destId } = await makeRouteDraft('F-on');
    await prisma.route.update({ where: { id: routeId }, data: { status: 'APPROVED' } });
    const fareId = await makeFareDraft(routeId, originId, destId);
    await prisma.fare.update({ where: { id: fareId }, data: { submittedByUserId: operatorUserId } });
    process.env.TWO_PERSON_APPROVAL = 'on';
    const review = await request(testApp()).post(`/api/v1/fares/${fareId}/review`).set('Authorization', `Bearer ${operator2Token}`).send({ reason: 'independent' });
    expect(review.status).toBe(200);
    const approve = await request(testApp()).post(`/api/v1/fares/${fareId}/approve`).set('Authorization', `Bearer ${operator2Token}`).send({ reason: 'independent' });
    expect(approve.status).toBe(200);
    process.env.TWO_PERSON_APPROVAL = 'off';
  });

  it('location (stop) approval: two-person off allows self-approval with reason (audited); on blocks', async () => {
    const locId = await makeLocationRequest();
    process.env.TWO_PERSON_APPROVAL = 'on';
    const blocked = await request(testApp()).post(`/api/v1/locations/${locId}/approve`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self' });
    expect(blocked.status).toBe(403);

    process.env.TWO_PERSON_APPROVAL = 'off';
    const ok = await request(testApp()).post(`/api/v1/locations/${locId}/approve`).set('Authorization', `Bearer ${operatorToken}`).send({ reason: 'self approve reason' });
    expect(ok.status).toBe(200);
    const audits = await prisma.auditLog.findMany({ where: { resourceType: 'Location', resourceId: locId, action: 'location_approve' } });
    expect(audits.length).toBeGreaterThanOrEqual(1);
    expect(String(audits[0]?.summary)).toContain('self-approval');
  });

  it('location (stop) approval: two-person on allows independent decision', async () => {
    const locId = await makeLocationRequest();
    process.env.TWO_PERSON_APPROVAL = 'on';
    const ok = await request(testApp()).post(`/api/v1/locations/${locId}/approve`).set('Authorization', `Bearer ${operator2Token}`).send({ reason: 'independent' });
    expect(ok.status).toBe(200);
    process.env.TWO_PERSON_APPROVAL = 'off';
  });

  it('company document review: two-person off allows self-approval with reason (audited); on blocks', async () => {
    // S4: documents are ADMINISTRATOR only.
    const docId = await makeDocument();

    process.env.TWO_PERSON_APPROVAL = 'on';
    const blocked = await request(testApp()).post(`/api/v1/companies/${companyId}/documents/${docId}/review`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self' });
    expect(blocked.status).toBe(403);

    process.env.TWO_PERSON_APPROVAL = 'off';
    const review = await request(testApp()).post(`/api/v1/companies/${companyId}/documents/${docId}/review`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self review reason' });
    expect(review.status).toBe(200);
    // verify also guarded
    process.env.TWO_PERSON_APPROVAL = 'on';
    const blockedVerify = await request(testApp()).post(`/api/v1/companies/${companyId}/documents/${docId}/verify`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self' });
    expect(blockedVerify.status).toBe(403);
    process.env.TWO_PERSON_APPROVAL = 'off';
    const verify = await request(testApp()).post(`/api/v1/companies/${companyId}/documents/${docId}/verify`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self verify reason', notes: 'ok' });
    expect(verify.status).toBe(200);

    const audits = await prisma.auditLog.findMany({ where: { resourceType: 'CompanyDocument', resourceId: docId, action: { in: ['document_review_start', 'document_verify'] } } });
    expect(audits.length).toBeGreaterThanOrEqual(2);
  });

  it('company document review: two-person on allows independent decision', async () => {
    const docId = await makeDocument();
    process.env.TWO_PERSON_APPROVAL = 'on';
    const review = await request(testApp()).post(`/api/v1/companies/${companyId}/documents/${docId}/review`).set('Authorization', `Bearer ${admin2Token}`).send({ reason: 'independent' });
    expect(review.status).toBe(200);
    const verify = await request(testApp()).post(`/api/v1/companies/${companyId}/documents/${docId}/verify`).set('Authorization', `Bearer ${admin2Token}`).send({ reason: 'independent', notes: 'ok' });
    expect(verify.status).toBe(200);
    process.env.TWO_PERSON_APPROVAL = 'off';
  });

  it('company review/approve: two-person off allows self-approval with reason (audited); on blocks', async () => {
    // S4: company settings/approval are ADMINISTRATOR.
    // make company SUBMITTED by admin1
    await prisma.company.update({ where: { id: companyId }, data: { status: 'SUBMITTED', submittedByUserId: adminUserId, reviewedByUserId: null, reviewedAt: null, decisionReason: null } });

    process.env.TWO_PERSON_APPROVAL = 'on';
    const blocked = await request(testApp()).post(`/api/v1/companies/${companyId}/review`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self' });
    expect(blocked.status).toBe(403);

    process.env.TWO_PERSON_APPROVAL = 'off';
    const review = await request(testApp()).post(`/api/v1/companies/${companyId}/review`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self review reason' });
    expect(review.status).toBe(200);
    process.env.TWO_PERSON_APPROVAL = 'on';
    const blockedApprove = await request(testApp()).post(`/api/v1/companies/${companyId}/approve`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self' });
    expect(blockedApprove.status).toBe(403);
    process.env.TWO_PERSON_APPROVAL = 'off';
    const approve = await request(testApp()).post(`/api/v1/companies/${companyId}/approve`).set('Authorization', `Bearer ${adminToken}`).send({ reason: 'self approve reason' });
    expect(approve.status).toBe(200);

    const audits = await prisma.auditLog.findMany({ where: { resourceType: 'Company', resourceId: companyId, action: { in: ['company_review_start', 'company_approve'] } } });
    expect(audits.length).toBeGreaterThanOrEqual(1);
  });

  it('company review/approve: two-person on allows independent decision', async () => {
    await prisma.company.update({ where: { id: companyId }, data: { status: 'SUBMITTED', submittedByUserId: adminUserId, reviewedByUserId: null, reviewedAt: null, decisionReason: null } });
    process.env.TWO_PERSON_APPROVAL = 'on';
    const review = await request(testApp()).post(`/api/v1/companies/${companyId}/review`).set('Authorization', `Bearer ${admin2Token}`).send({ reason: 'independent' });
    expect(review.status).toBe(200);
    const approve = await request(testApp()).post(`/api/v1/companies/${companyId}/approve`).set('Authorization', `Bearer ${admin2Token}`).send({ reason: 'independent' });
    expect(approve.status).toBe(200);
    process.env.TWO_PERSON_APPROVAL = 'off';
  });
});
