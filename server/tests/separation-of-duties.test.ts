import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestPrisma, seedTestBaseline } from './test-database';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createSessionService } from '../src/lib/session-service';
import { createAuthService, resolveRoleAndPermissions } from '../src/lib/auth.service';
import { ERROR_CODES } from '@maralink/shared';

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
  let adminToken: string;
  let operatorUserId: string;
  let adminUserId: string;
  let companyId: string;
  let routeId: string;
  let fareId: string;
  let documentId: string;
  let locationId: string;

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
      where: { user: { phone: { in: ['+254700100001', '+254700100002'] } } },
    });
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.user.deleteMany({ where: { phone: { in: ['+254700100001', '+254700100002'] } } });

    const operator = await prisma.user.create({
      data: { phone: '+254700100001', status: 'ACTIVE' },
    });
    const admin = await prisma.user.create({ data: { phone: '+254700100002', status: 'ACTIVE' } });
    operatorUserId = operator.id;
    adminUserId = admin.id;

    let maralink = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralink)
      maralink = await prisma.company.create({
        data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
      });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: 'MARALINK_ADMIN' } });
    await prisma.staffAssignment.create({
      data: { userId: adminUserId, companyId: maralink.id, roleId: adminRole.id, active: true },
    });

    operatorToken = await tokenFor(operatorUserId, '+254700100001', 'OPERATOR_ADMIN');
    adminToken = await tokenFor(adminUserId, '+254700100002', 'MARALINK_ADMIN');

    // Single-company mode: use Maralink company instead of creating a new one.
    let maralinkCompany = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralinkCompany) maralinkCompany = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status: 'DRAFT' } });
    else maralinkCompany = await prisma.company.update({ where: { id: maralinkCompany.id }, data: { status: 'DRAFT', submittedByUserId: null, submittedAt: null, reviewedByUserId: null, reviewedAt: null, decisionReason: null } });
    companyId = maralinkCompany.id;
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    const existingOp = await prisma.staffAssignment.findFirst({ where: { userId: operatorUserId, companyId, roleId: opRole.id } });
    if (!existingOp) await prisma.staffAssignment.create({ data: { userId: operatorUserId, companyId, roleId: opRole.id, active: true } });
    operatorToken = await tokenFor(operatorUserId, '+254700100001', 'OPERATOR_ADMIN', companyId);
    await request(testApp())
      .post(`/api/v1/companies/${companyId}/submit`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('rejects company review by admin who is staff of that company (legacy dual-role)', async () => {
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    await prisma.staffAssignment.create({
      data: { userId: adminUserId, companyId, roleId: opRole.id, active: true },
    });
    const res = await request(testApp())
      .post(`/api/v1/companies/${companyId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    await prisma.staffAssignment.deleteMany({
      where: { userId: adminUserId, companyId, roleId: opRole.id },
    });
  });

  it('rejects company self-approval when decider is the submitter (legacy)', async () => {
    await prisma.company.update({
      where: { id: companyId },
      data: { submittedByUserId: adminUserId, status: 'SUBMITTED' },
    });
    const res = await request(testApp())
      .post(`/api/v1/companies/${companyId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(403);
    await prisma.company.update({
      where: { id: companyId },
      data: { submittedByUserId: operatorUserId },
    });
  });

  it('allows independent admin to review and approve company with attribution', async () => {
    const review = await request(testApp())
      .post(`/api/v1/companies/${companyId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(review.status).toBe(200);
    expect(review.body.data.reviewedByUserId).toBe(adminUserId);
    const approve = await request(testApp())
      .post(`/api/v1/companies/${companyId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'ok' });
    expect(approve.status).toBe(200);
    expect(approve.body.data.status).toBe('APPROVED');
    expect(approve.body.data.reviewedByUserId).toBe(adminUserId);
    expect(approve.body.data.decisionReason).toBe('ok');
  });

  it('blocks admin from creating operator routes/fares', async () => {
    const origin = await prisma.location.create({
      data: { name: 'SoD-Origin', status: 'APPROVED' },
    });
    const dest = await prisma.location.create({ data: { name: 'SoD-Dest', status: 'APPROVED' } });
    const r = await request(testApp())
      .post(`/api/v1/companies/${companyId}/routes`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ originLocationId: origin.id, destinationLocationId: dest.id, name: 'X' });
    expect(r.status).toBe(403);
    const f = await request(testApp())
      .post(`/api/v1/companies/${companyId}/fares`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        routeId: 'nope',
        originLocationId: origin.id,
        destinationLocationId: dest.id,
        amount: 100,
      });
    expect(f.status).toBe(403);
  });

  it('rejects self-review of route by submitter and allows independent decision', async () => {
    const origin = await prisma.location.findFirst({ where: { name: 'SoD-Origin' } });
    const dest = await prisma.location.findFirst({ where: { name: 'SoD-Dest' } });
    const r = await request(testApp())
      .post(`/api/v1/companies/${companyId}/routes`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ originLocationId: origin!.id, destinationLocationId: dest!.id, name: 'SoD Route' });
    expect(r.status).toBe(201);
    routeId = r.body.data.id;
    await prisma.routeStop.create({
      data: { routeId, locationId: origin!.id, sequence: 1, stopType: 'ORIGIN' },
    });
    await prisma.routeStop.create({
      data: { routeId, locationId: dest!.id, sequence: 2, stopType: 'DESTINATION' },
    });
    await request(testApp())
      .post(`/api/v1/routes/${routeId}/submit`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    await prisma.route.update({ where: { id: routeId }, data: { submittedByUserId: adminUserId } });
    const blocked = await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blocked.status).toBe(403);
    await prisma.route.update({
      where: { id: routeId },
      data: { submittedByUserId: operatorUserId },
    });
    const review = await request(testApp())
      .post(`/api/v1/routes/${routeId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(review.status).toBe(200);
    const approve = await request(testApp())
      .post(`/api/v1/routes/${routeId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'ok' });
    expect(approve.status).toBe(200);
    expect(approve.body.data.reviewedByUserId).toBe(adminUserId);
  });

  it('rejects self-review of fare by submitter and allows independent decision', async () => {
    const origin = await prisma.location.findFirst({ where: { name: 'SoD-Origin' } });
    const dest = await prisma.location.findFirst({ where: { name: 'SoD-Dest' } });
    const f = await request(testApp())
      .post(`/api/v1/companies/${companyId}/fares`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({
        routeId,
        originLocationId: origin!.id,
        destinationLocationId: dest!.id,
        amount: 500,
      });
    expect(f.status).toBe(201);
    fareId = f.body.data.id;
    await request(testApp())
      .post(`/api/v1/fares/${fareId}/submit`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    await prisma.fare.update({ where: { id: fareId }, data: { submittedByUserId: adminUserId } });
    const blocked = await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blocked.status).toBe(403);
    await prisma.fare.update({
      where: { id: fareId },
      data: { submittedByUserId: operatorUserId },
    });
    const review = await request(testApp())
      .post(`/api/v1/fares/${fareId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(review.status).toBe(200);
    const approve = await request(testApp())
      .post(`/api/v1/fares/${fareId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'ok' });
    expect(approve.status).toBe(200);
    expect(approve.body.data.reviewedByUserId).toBe(adminUserId);
  });

  it('rejects self-review of document by company staff and allows independent decision', async () => {
    const doc = await request(testApp())
      .post(`/api/v1/companies/${companyId}/documents`)
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ type: 'license', reference: 'ref1' });
    expect(doc.status).toBe(201);
    documentId = doc.body.data.id;
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    await prisma.staffAssignment.create({
      data: { userId: adminUserId, companyId, roleId: opRole.id, active: true },
    });
    const blocked = await request(testApp())
      .post(`/api/v1/companies/${companyId}/documents/${documentId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(blocked.status).toBe(403);
    await prisma.staffAssignment.deleteMany({
      where: { userId: adminUserId, companyId, roleId: opRole.id },
    });
    const review = await request(testApp())
      .post(`/api/v1/companies/${companyId}/documents/${documentId}/review`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(review.status).toBe(200);
    const verify = await request(testApp())
      .post(`/api/v1/companies/${companyId}/documents/${documentId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'ok' });
    expect(verify.status).toBe(200);
    expect(verify.body.data.reviewedBy).toBe(adminUserId);
  });

  it('rejects self-approval of stop request by requesting company staff and allows independent decision', async () => {
    const loc = await request(testApp())
      .post('/api/v1/locations/request')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ name: 'SoD-Stop', companyId });
    expect(loc.status).toBe(201);
    locationId = loc.body.data.id;
    const opRole = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    await prisma.staffAssignment.create({
      data: { userId: adminUserId, companyId, roleId: opRole.id, active: true },
    });
    const blocked = await request(testApp())
      .post(`/api/v1/locations/${locationId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'x' });
    expect(blocked.status).toBe(403);
    await prisma.staffAssignment.deleteMany({
      where: { userId: adminUserId, companyId, roleId: opRole.id },
    });
    const ok = await request(testApp())
      .post(`/api/v1/locations/${locationId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'ok' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.approvedBy).toBe(adminUserId);
  });
});
