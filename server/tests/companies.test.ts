import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';
import { ERROR_CODES } from '@maralink/shared';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    otpProvider: new MockOtpProvider(),
  });
}

describe('companies and offices (Slice 4)', () => {
  const TEST_PHONE = '+254777777777';
  const ADMIN_PHONE = '+254788888888';

  let operatorAccessToken: string;
  let adminAccessToken: string;
  let operatorUserId: string;
  let adminUserId: string;
  let companyId: string;

  function recordingProvider() {
    const base = new MockOtpProvider();
    let _recordedCode = '';
    const wrapper = {
      async send(code, to) {
        _recordedCode = code;
        await base.send(code, to);
      },
    } as import('../src/lib/otp-provider').OtpProviderAdapter;
    return wrapper;
  }

  beforeAll(async () => {
    // Create an app instance for the OTP flow in beforeAll.
    createApp({
      logger: silentLogger,
      authSecret: TEST_AUTH_SECRET,
      otpProvider: recordingProvider(),
    });

    // Clean up any leftover data from previous test suite runs.
    // This prevents data accumulation across runs while preserving
    // the shared state within a single run.
    await prisma.company.deleteMany();
    await prisma.bookingOffice.deleteMany();
    await prisma.companyDocument.deleteMany();
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.otpVerification.deleteMany();
    await prisma.auditLog.deleteMany();
  });

  beforeEach(async () => {
    // Recreate users and tokens because other test suites may clean up between runs.
    // Do not delete companies, offices, or documents because tests in this suite share state.
    const operatorUser = await prisma.user.upsert({
      where: { phone: TEST_PHONE },
      update: { status: 'ACTIVE' },
      create: {
        phone: TEST_PHONE,
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: TEST_PHONE,
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });
    operatorUserId = operatorUser.id;

    const adminUser = await prisma.user.upsert({
      where: { phone: ADMIN_PHONE },
      update: { status: 'ACTIVE' },
      create: {
        phone: ADMIN_PHONE,
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: ADMIN_PHONE,
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });
    adminUserId = adminUser.id;

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);

    const operatorCredentials = await authService.issueCredentialsForPhone(
      { userId: operatorUserId, phone: TEST_PHONE, code: 'test', requestId: undefined },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );
    operatorAccessToken = operatorCredentials.accessToken;

    const adminCredentials = await authService.issueCredentialsForPhone(
      { userId: adminUserId, phone: ADMIN_PHONE, code: 'test', requestId: undefined },
      { role: 'MARALINK_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );
    adminAccessToken = adminCredentials.accessToken;
  });

  afterEach(async () => {
    // Do not clean up data in afterEach because tests in this suite share state.
    // Data is cleaned up in beforeAll to prevent accumulation across runs.
  });

  it('POST /companies is disabled in single-company mode', async () => {
    const response = await request(testApp())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${operatorAccessToken}`)
      .send({ name: 'Test Operator' });

    expect(response.status).toBe(403);
    // Use the existing Maralink company for the rest of this suite.
    let maralink = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!maralink) {
      maralink = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status: 'DRAFT' } });
    } else {
      maralink = await prisma.company.update({ where: { id: maralink.id }, data: { status: 'DRAFT', submittedByUserId: null, submittedAt: null, reviewedByUserId: null, reviewedAt: null, decisionReason: null } });
    }
    companyId = maralink.id;
    // Ensure operator is assigned to Maralink company for suite.
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    const existing = await prisma.staffAssignment.findFirst({ where: { userId: operatorUserId, companyId, roleId: role.id } });
    if (!existing) await prisma.staffAssignment.create({ data: { userId: operatorUserId, companyId, roleId: role.id, active: true } });
    await prisma.session.updateMany({ where: { userId: operatorUserId }, data: { companyId, role: 'OPERATOR_ADMIN' } });
  });

  it('POST /companies lets a registered user apply is disabled in single-company mode', async () => {
    const user = await prisma.user.upsert({
      where: { phone: '+254799999999' },
      update: { status: 'ACTIVE' },
      create: {
        phone: '+254799999999',
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: '+254799999999',
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);
    const credentials = await authService.issueCredentialsForPhone(
      { userId: user.id, phone: '+254799999999', code: 'test', requestId: undefined },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    );

    const response = await request(testApp())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${credentials.accessToken}`)
      .send({ name: 'New Operator Application' });

    expect(response.status).toBe(403);
  });

  it("GET /companies lists the operator administrator's own company", async () => {
    const response = await request(testApp())
      .get('/api/v1/companies')
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].id).toBe(companyId);
  });

  it('GET /companies/:id returns the company', async () => {
    const response = await request(testApp())
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(companyId);
  });

  it('PATCH /companies/:id updates company details', async () => {
    const response = await request(testApp())
      .patch(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${operatorAccessToken}`)
      .send({ legalName: 'Test Operator Ltd' });

    expect(response.status).toBe(200);
    expect(response.body.data.legalName).toBe('Test Operator Ltd');
  });

  it('POST /companies/:id/submit transitions from DRAFT to SUBMITTED', async () => {
    const response = await request(testApp())
      .post(`/api/v1/companies/${companyId}/submit`)
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('SUBMITTED');
  });

  it('POST /companies/:id/review moves to UNDER_REVIEW (admin only)', async () => {
    const response = await request(testApp())
      .post(`/api/v1/companies/${companyId}/review`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('UNDER_REVIEW');
  });

  it('POST /companies/:id/approve approves a company (admin only)', async () => {
    const response = await request(testApp())
      .post(`/api/v1/companies/${companyId}/approve`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('APPROVED');
  });

  it('POST /companies/:id/offices creates a booking office', async () => {
    const response = await request(testApp())
      .post(`/api/v1/companies/${companyId}/offices`)
      .set('Authorization', `Bearer ${operatorAccessToken}`)
      .send({ name: 'Nairobi Office' });

    expect(response.status).toBe(201);
    expect(response.body.data).toMatchObject({
      name: 'Nairobi Office',
      companyId,
    });
  });

  it('GET /companies/:id/offices lists booking offices', async () => {
    const response = await request(testApp())
      .get(`/api/v1/companies/${companyId}/offices`)
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.data[0].name).toBe('Nairobi Office');
  });

  it('tenant isolation: hidden/other company is not accessible (returns 404)', async () => {
    // Create a second company for a different operator.
    const otherUser = await prisma.user.upsert({
      where: { phone: '+254766666666' },
      update: { status: 'ACTIVE' },
      create: {
        phone: '+254766666666',
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: '+254766666666',
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });

    const otherSessionService = createSessionService(prisma);
    const otherAuthService = createAuthService(otherSessionService);
    await otherAuthService.issueCredentialsForPhone(
      { userId: otherUser.id, phone: '+254766666666', code: 'test', requestId: undefined },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );

    const otherCompany = await prisma.company.create({
      data: {
        name: 'Other Operator',
        status: 'APPROVED',
        isMaralink: false,
        staffAssignments: {
          create: {
            userId: otherUser.id,
            roleId: (await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } })).id,
          },
        },
      },
    });

    const response = await request(testApp())
      .get(`/api/v1/companies/${otherCompany.id}`)
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    // Single-company mode: non-Maralink companies are hidden (not found).
    expect(response.status).toBe(404);
  });

  it("cross-office isolation: operator cannot modify another company's office", async () => {
    // Create a second company for a different operator.
    const otherUser = await prisma.user.upsert({
      where: { phone: '+254755555555' },
      update: { status: 'ACTIVE' },
      create: {
        phone: '+254755555555',
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: '+254755555555',
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });

    const otherSessionService = createSessionService(prisma);
    const otherAuthService = createAuthService(otherSessionService);
    await otherAuthService.issueCredentialsForPhone(
      { userId: otherUser.id, phone: '+254755555555', code: 'test', requestId: undefined },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
    );

    // Create a second company for the other operator.
    const otherCompany = await prisma.company.create({
      data: {
        name: 'Other Company',
        status: 'APPROVED',
        isMaralink: false,
        staffAssignments: {
          create: {
            userId: otherUser.id,
            roleId: (await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } })).id,
          },
        },
      },
    });

    // Create an office for the other company.
    const otherOffice = await prisma.bookingOffice.create({
      data: {
        companyId: otherCompany.id,
        name: 'Other Office',
      },
    });

    // Try to update the other office with the original operator's token.
    const response = await request(testApp())
      .patch(`/api/v1/companies/${otherCompany.id}/offices/${otherOffice.id}`)
      .set('Authorization', `Bearer ${operatorAccessToken}`)
      .send({ name: 'Hacked Office' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    // Verify the office was not modified.
    const officeAfter = await prisma.bookingOffice.findUnique({
      where: { id: otherOffice.id },
    });
    expect(officeAfter?.name).toBe('Other Office');
  });

  it('DELETE /companies/:id/offices/:officeId deletes a booking office', async () => {
    // Create an office to delete.
    const office = await prisma.bookingOffice.create({
      data: {
        companyId,
        name: 'To Be Deleted',
      },
    });

    const response = await request(testApp())
      .delete(`/api/v1/companies/${companyId}/offices/${office.id}`)
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    expect(response.status).toBe(204);

    const offices = await request(testApp())
      .get(`/api/v1/companies/${companyId}/offices`)
      .set('Authorization', `Bearer ${operatorAccessToken}`);

    expect(offices.body.data).not.toContainEqual(expect.objectContaining({ id: office.id }));
  });

  describe('company documents and audit (Slice 5)', () => {
    let documentId: string;

    it('POST /companies/:id/documents uploads a document for an approved company', async () => {
      const response = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents`)
        .set('Authorization', `Bearer ${operatorAccessToken}`)
        .send({ type: 'registration_certificate', reference: 'cert-123' });

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({
        type: 'registration_certificate',
        reference: 'cert-123',
        status: 'PENDING',
        companyId,
      });
      documentId = response.body.data.id;
    });

    it('POST /companies/:id/documents rejects a non-owner', async () => {
      // Create a different operator user.
      const otherUser = await prisma.user.upsert({
        where: { phone: '+254711111111' },
        update: { status: 'ACTIVE' },
        create: {
          phone: '+254711111111',
          status: 'ACTIVE',
          otpVerifications: {
            create: {
              phone: '+254711111111',
              codeHash: 'dummy',
              expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            },
          },
        },
      });

      const otherSessionService = createSessionService(prisma);
      const otherAuthService = createAuthService(otherSessionService);
      const otherCredentials = await otherAuthService.issueCredentialsForPhone(
        { userId: otherUser.id, phone: '+254711111111', code: 'test', requestId: undefined },
        { role: 'OPERATOR_ADMIN', permissions: [] },
        TEST_AUTH_SECRET,
      );

      const response = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents`)
        .set('Authorization', `Bearer ${otherCredentials.accessToken}`)
        .send({ type: 'registration_certificate' });

      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('POST /companies/:id/documents/:docId/review starts document review (admin only)', async () => {
      const response = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents/${documentId}/review`)
        .set('Authorization', `Bearer ${adminAccessToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe('UNDER_REVIEW');
    });

    it('POST /companies/:id/documents/:docId/verify verifies a document (admin only)', async () => {
      const response = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents/${documentId}/verify`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ notes: 'Document verified' });

      expect(response.status).toBe(200);
      expect(response.body.data.status).toBe('VERIFIED');
      expect(response.body.data.reviewedBy).toBe(adminUserId);
    });

    it('POST /companies/:id/documents/:docId/reject rejects a document (admin only)', async () => {
      // Upload a new document to reject.
      const upload = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents`)
        .set('Authorization', `Bearer ${operatorAccessToken}`)
        .send({ type: 'insurance_certificate' });

      const docId = upload.body.data.id;

      // First move to UNDER_REVIEW.
      await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents/${docId}/review`)
        .set('Authorization', `Bearer ${adminAccessToken}`);

      // Then reject.
      const rejectResponse = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents/${docId}/reject`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ notes: 'Document rejected' });

      expect(rejectResponse.status).toBe(200);
      expect(rejectResponse.body.data.status).toBe('REJECTED');
      expect(rejectResponse.body.data.reviewedBy).toBe(adminUserId);
    });

    it('audit events are recorded for document review actions', async () => {
      // Upload a document.
      const upload = await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents`)
        .set('Authorization', `Bearer ${operatorAccessToken}`)
        .send({ type: 'tax_certificate' });

      const docId = upload.body.data.id;

      // Start review (should record audit event).
      await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents/${docId}/review`)
        .set('Authorization', `Bearer ${adminAccessToken}`);

      // Verify (should record audit event).
      await request(testApp())
        .post(`/api/v1/companies/${companyId}/documents/${docId}/verify`)
        .set('Authorization', `Bearer ${adminAccessToken}`);

      // Check audit events.
      const auditEvents = await prisma.auditLog.findMany({
        where: {
          resourceId: docId,
          category: 'company_document',
        },
        orderBy: { occurredAt: 'asc' },
      });

      expect(auditEvents).toHaveLength(2);
      const [reviewEvent, verifyEvent] = auditEvents;
      expect(reviewEvent?.action).toBe('document_review_start');
      expect(verifyEvent?.action).toBe('document_verify');
      expect(verifyEvent?.actorUserId).toBe(adminUserId);
    });
  });
});
