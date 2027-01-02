import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

describe('admin user management', () => {
  const ADMIN_PHONE = '+254700000000';
  const TARGET_PHONE = '+254722222222';

  let adminAccessToken: string;
  let adminUserId: string;
  let targetUserId: string;

  beforeAll(async () => {
    createApp({
      logger: silentLogger,
      authSecret: TEST_AUTH_SECRET,
      otpProvider: new MockOtpProvider(),
    });

    // Clean up any leftover data.
    await prisma.user.deleteMany();
    await prisma.staffAssignment.deleteMany();
    await prisma.session.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.otpVerification.deleteMany();
    await prisma.auditLog.deleteMany();
  });

  beforeEach(async () => {
    // Ensure admin user exists.
    const adminUser = await prisma.user.upsert({
      where: { phone: ADMIN_PHONE },
      update: { status: 'ACTIVE', totpEnabled: true },
      create: {
        phone: ADMIN_PHONE,
        status: 'ACTIVE',
        totpEnabled: true,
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

    // Ensure target user exists (do not override status to preserve test flow).
    const targetUser = await prisma.user.upsert({
      where: { phone: TARGET_PHONE },
      update: {},
      create: {
        phone: TARGET_PHONE,
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: TARGET_PHONE,
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });
    targetUserId = targetUser.id;

    // Create admin session.
    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);
    const adminCredentials = await authService.issueCredentialsForPhone(
      { userId: adminUserId, phone: ADMIN_PHONE, code: 'test', requestId: undefined },
      {
        role: 'ADMINISTRATOR',
        permissions: [
          'system:read',
          'system:write',
          'user:read',
          'user:write',
          'staff:read',
          'staff:write',
          'company_document:read',
          'company_document:write',
        ],
      },
      TEST_AUTH_SECRET,
      { isAdmin: true, totpVerifiedAt: new Date() },
    );
    adminAccessToken = adminCredentials.accessToken;
  });

  it('admin can list users', async () => {
    const response = await request(testApp())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toBeInstanceOf(Array);
    expect(response.body.data.length).toBeGreaterThanOrEqual(2); // admin + target

    // Check that sensitive data is not exposed.
    const users = response.body.data as Array<{ phone: string; email?: string; status: string }>;
    for (const user of users) {
      expect(user).toHaveProperty('id');
      expect(user).toHaveProperty('phone');
      expect(user).toHaveProperty('status');
      // Email should not be exposed unless explicitly set.
      expect(user).not.toHaveProperty('otpVerifications');
      expect(user).not.toHaveProperty('sessions');
    }

    // Check audit event.
    const [listAuditEvent] = await prisma.auditLog.findMany({
      where: {
        action: 'user_list',
        actorUserId: adminUserId,
      },
      orderBy: { occurredAt: 'desc' },
      take: 1,
    });
    expect(listAuditEvent).not.toBeNull();
    expect(listAuditEvent?.category).toBe('admin');
  });

  it('admin can view a user by ID', async () => {
    const response = await request(testApp())
      .get(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: targetUserId,
      phone: TARGET_PHONE,
      status: 'ACTIVE',
    });

    // Check audit event.
    const [viewAuditEvent] = await prisma.auditLog.findMany({
      where: {
        action: 'user_view',
        actorUserId: adminUserId,
        resourceId: targetUserId,
      },
      orderBy: { occurredAt: 'desc' },
      take: 1,
    });
    expect(viewAuditEvent).not.toBeNull();
    expect(viewAuditEvent?.category).toBe('admin');
  });

  it('admin can view own account via admin endpoint', async () => {
    const response = await request(testApp())
      .get(`/api/v1/admin/users/${adminUserId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    // The admin endpoint should allow viewing any user, including own account.
    // Only updates are restricted to encourage using the profile endpoint.
    expect(response.status).toBe(200);
    expect(response.body.data.id).toBe(adminUserId);
  });

  it('admin can update a user', async () => {
    const response = await request(testApp())
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ displayName: 'Test User' });

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: targetUserId,
      displayName: 'Test User',
    });

    // Check audit event.
    const [updateAuditEvent] = await prisma.auditLog.findMany({
      where: {
        action: 'user_update',
        actorUserId: adminUserId,
        resourceId: targetUserId,
      },
      orderBy: { occurredAt: 'desc' },
      take: 1,
    });
    expect(updateAuditEvent).not.toBeNull();
    expect(updateAuditEvent?.summary).toContain('displayName');
  });

  it('admin cannot update own account via admin endpoint', async () => {
    const response = await request(testApp())
      .patch(`/api/v1/admin/users/${adminUserId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ displayName: 'Should Fail' });

    expect(response.status).toBe(403);
  });

  it('admin can suspend a user', async () => {
    // First, ensure the target user is active.
    await prisma.user.update({
      where: { id: targetUserId },
      data: { status: 'ACTIVE' },
    });

    const response = await request(testApp())
      .post(`/api/v1/admin/users/${targetUserId}/suspend`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('SUSPENDED');

    // Check that sessions were revoked.
    const sessions = await prisma.session.findMany({
      where: { userId: targetUserId, revoked: false },
    });
    expect(sessions).toHaveLength(0);

    // Check audit event.
    const [suspendAuditEvent] = await prisma.auditLog.findMany({
      where: {
        action: 'user_suspend',
        actorUserId: adminUserId,
        resourceId: targetUserId,
      },
      orderBy: { occurredAt: 'desc' },
      take: 1,
    });
    expect(suspendAuditEvent).not.toBeNull();
    expect(suspendAuditEvent?.category).toBe('admin');
  });

  it('suspending a user immediately blocks their existing access and refresh tokens', async () => {
    // Create a target user with an active session and refresh token.
    const suspensionTargetPhone = '+254766666666';
    const suspensionTargetUser = await prisma.user.upsert({
      where: { phone: suspensionTargetPhone },
      update: { status: 'ACTIVE' },
      create: {
        phone: suspensionTargetPhone,
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: suspensionTargetPhone,
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);
    const suspensionTargetCredentials = await authService.issueCredentialsForPhone(
      {
        userId: suspensionTargetUser.id,
        phone: suspensionTargetPhone,
        code: 'test',
        requestId: undefined,
      },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    );

    const suspensionTargetAccessToken = suspensionTargetCredentials.accessToken;
    const suspensionTargetRefreshToken = suspensionTargetCredentials.refreshToken;
    const suspensionTargetSessionId = suspensionTargetCredentials.sessionId;

    // Suspend the user.
    const suspendResponse = await request(testApp())
      .post(`/api/v1/admin/users/${suspensionTargetUser.id}/suspend`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(suspendResponse.status).toBe(200);
    expect(suspendResponse.body.data.status).toBe('SUSPENDED');

    // Verify the access token is now rejected.
    const meAfterSuspend = await request(testApp())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${suspensionTargetAccessToken}`);

    expect(meAfterSuspend.status).toBe(401);

    // Verify the refresh token is now rejected.
    const refreshAfterSuspend = await request(testApp())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: suspensionTargetRefreshToken });

    expect(refreshAfterSuspend.status).toBe(401);

    // Verify the session is revoked.
    const sessionAfterSuspend = await prisma.session.findUnique({
      where: { id: suspensionTargetSessionId },
    });
    expect(sessionAfterSuspend).not.toBeNull();
    expect(sessionAfterSuspend?.revoked).toBe(true);
  });

  it('admin cannot suspend already suspended user', async () => {
    // Target user should already be suspended from previous test.
    const response = await request(testApp())
      .post(`/api/v1/admin/users/${targetUserId}/suspend`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe(ERROR_CODES.CONFLICT);
  });

  it('admin cannot suspend own account', async () => {
    // Reactivate target user first.
    await prisma.user.update({
      where: { id: targetUserId },
      data: { status: 'ACTIVE' },
    });

    const response = await request(testApp())
      .post(`/api/v1/admin/users/${adminUserId}/suspend`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(403);
  });

  it('blocks suspending the last active Administrator with TOTP', async () => {
    // Ensure the acting admin does NOT count as an active Administrator with TOTP
    // (no ADMINISTRATOR staff assignment), but keep TOTP enabled so the session passes the gate.
    await prisma.staffAssignment.deleteMany({ where: { userId: adminUserId } });
    await prisma.user.update({
      where: { id: adminUserId },
      data: { totpEnabled: true, status: 'ACTIVE' },
    });

    const company =
      (await prisma.company.findFirst({ where: { isMaralink: true } })) ??
      (await prisma.company.create({
        data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
      }));

    const adminRole = await prisma.role.upsert({
      where: { name: 'ADMINISTRATOR' },
      update: {},
      create: { name: 'ADMINISTRATOR', system: true },
    });

    const lastAdmin = await prisma.user.upsert({
      where: { phone: '+254799000001' },
      update: { status: 'ACTIVE', totpEnabled: true },
      create: { phone: '+254799000001', status: 'ACTIVE', totpEnabled: true },
    });

    await prisma.staffAssignment.deleteMany({ where: { userId: lastAdmin.id } });
    await prisma.staffAssignment.create({
      data: {
        userId: lastAdmin.id,
        companyId: company.id,
        roleId: adminRole.id,
        active: true,
      },
    });

    // Make sure no other active admin with TOTP exists.
    const otherAdmins = await prisma.user.findMany({
      where: {
        id: { not: lastAdmin.id },
        status: 'ACTIVE',
        totpEnabled: true,
        staffAssignments: { some: { active: true, role: { name: 'ADMINISTRATOR' } } },
      },
      select: { id: true },
    });
    for (const other of otherAdmins) {
      await prisma.user.update({ where: { id: other.id }, data: { totpEnabled: false } });
    }

    const response = await request(testApp())
      .post(`/api/v1/admin/users/${lastAdmin.id}/suspend`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe(ERROR_CODES.CONFLICT);
    expect(response.body.error.message).toContain('last active Administrator with TOTP');

    const persisted = await prisma.user.findUnique({ where: { id: lastAdmin.id } });
    expect(persisted?.status).toBe('ACTIVE');
  });

  it('admin can activate a suspended user', async () => {
    // Ensure target user is suspended (previous tests may have changed status).
    await prisma.user.update({
      where: { id: targetUserId },
      data: { status: 'SUSPENDED' },
    });

    const response = await request(testApp())
      .post(`/api/v1/admin/users/${targetUserId}/activate`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('ACTIVE');

    // Check audit event.
    const [activateAuditEvent] = await prisma.auditLog.findMany({
      where: {
        action: 'user_activate',
        actorUserId: adminUserId,
        resourceId: targetUserId,
      },
      orderBy: { occurredAt: 'desc' },
      take: 1,
    });
    expect(activateAuditEvent).not.toBeNull();
    expect(activateAuditEvent?.category).toBe('admin');
  });

  it('admin cannot activate a non-suspended user', async () => {
    // Target user should be active from previous test.
    const response = await request(testApp())
      .post(`/api/v1/admin/users/${targetUserId}/activate`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe(ERROR_CODES.CONFLICT);
  });

  it('non-admin cannot access user management endpoints', async () => {
    // Create a non-admin user.
    const nonAdminUser = await prisma.user.upsert({
      where: { phone: '+254733333333' },
      update: { status: 'ACTIVE' },
      create: {
        phone: '+254733333333',
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: '+254733333333',
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });

    const sessionService = createSessionService(prisma);
    const authService = createAuthService(sessionService);
    const nonAdminCredentials = await authService.issueCredentialsForPhone(
      { userId: nonAdminUser.id, phone: '+254733333333', code: 'test', requestId: undefined },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    );

    // Try to list users.
    const listResponse = await request(testApp())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${nonAdminCredentials.accessToken}`);

    expect(listResponse.status).toBe(403);
    expect(listResponse.body.error.code).toBe(ERROR_CODES.FORBIDDEN);

    // Try to view a user.
    const viewResponse = await request(testApp())
      .get(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${nonAdminCredentials.accessToken}`);

    expect(viewResponse.status).toBe(403);

    // Try to update a user.
    const updateResponse = await request(testApp())
      .patch(`/api/v1/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${nonAdminCredentials.accessToken}`)
      .send({ displayName: 'Should Fail' });

    expect(updateResponse.status).toBe(403);

    // Try to suspend a user.
    const suspendResponse = await request(testApp())
      .post(`/api/v1/admin/users/${targetUserId}/suspend`)
      .set('Authorization', `Bearer ${nonAdminCredentials.accessToken}`);

    expect(suspendResponse.status).toBe(403);

    // Try to activate a user.
    const activateResponse = await request(testApp())
      .post(`/api/v1/admin/users/${targetUserId}/activate`)
      .set('Authorization', `Bearer ${nonAdminCredentials.accessToken}`);

    expect(activateResponse.status).toBe(403);
  });

  it('admin can view user with roles', async () => {
    // Create a company and a user with a staff assignment.
    const company = await prisma.company.create({
      data: {
        name: 'Test Company',
        status: 'APPROVED',
        isMaralink: false,
      },
    });

    const staffUser = await prisma.user.upsert({
      where: { phone: '+254744444444' },
      update: { status: 'ACTIVE' },
      create: {
        phone: '+254744444444',
        status: 'ACTIVE',
        otpVerifications: {
          create: {
            phone: '+254744444444',
            codeHash: 'dummy',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
      },
    });

    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATIONS' } });
    await prisma.staffAssignment.create({
      data: {
        userId: staffUser.id,
        companyId: company.id,
        roleId: role.id,
        active: true,
      },
    });

    const response = await request(testApp())
      .get(`/api/v1/admin/users/${staffUser.id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`);

    expect(response.status).toBe(200);
    const roles = response.body.data.roles;
    expect(roles).toBeInstanceOf(Array);
    expect(roles.length).toBeGreaterThanOrEqual(1);
    const firstRole = roles[0];
    expect(firstRole).toHaveProperty('role');
    expect(firstRole).toHaveProperty('companyId');
  });
});

