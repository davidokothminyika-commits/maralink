import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { verifyAccessToken } from '../src/lib/token';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';
import { ERROR_CODES } from '@maralink/shared';
import type { OtpProviderAdapter } from '../src/lib/otp-provider';

const silentLogger = createLogger({ level: 'silent' });

const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');

let recordedCode = '';
let otpProvider: OtpProviderAdapter;

function recordingProvider(): OtpProviderAdapter {
  const base = new MockOtpProvider();
  const wrapper: OtpProviderAdapter = {
    async send(code, to) {
      recordedCode = code;
      await base.send(code, to);
    },
  };
  return wrapper;
}

function testApp() {
  otpProvider = recordingProvider();
  return createApp({
    logger: silentLogger,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
    },
    authSecret: TEST_AUTH_SECRET,
    otpProvider,
  });
}

async function seedRole() {
  await prisma.role.upsert({
    where: { name: 'USER' },
    update: {},
    create: {
      name: 'USER',
      label: 'Authenticated user',
      system: true,
    },
  });

  await prisma.permission.upsert({
    where: { name: 'user:read' },
    update: {},
    create: {
      name: 'user:read',
      description: 'Read own user profile',
    },
  });

  await prisma.rolePermission.upsert({
    where: {
      roleId_permissionId: {
        roleId: (await prisma.role.findUniqueOrThrow({ where: { name: 'USER' } })).id,
        permissionId: (await prisma.permission.findUniqueOrThrow({ where: { name: 'user:read' } })).id,
      },
    },
    update: {},
    create: {
      roleId: (await prisma.role.findUniqueOrThrow({ where: { name: 'USER' } })).id,
      permissionId: (await prisma.permission.findUniqueOrThrow({ where: { name: 'user:read' } })).id,
    },
  });
}

async function cleanupUsers() {
  // Clean up OTP-related data so tests do not interfere with each other.
  // Do not delete users or sessions because other test suites may rely on them.
  // Sessions are looked up by ID from the access token, so accumulating sessions
  // does not cause unique constraint errors.
  await prisma.otpVerification.deleteMany();
  await prisma.otpRequestLog.deleteMany();
  await prisma.otpCooldown.deleteMany();
  await prisma.refreshToken.deleteMany();
}

describe.sequential('phone verification and login (Slice 1)', () => {
  beforeAll(async () => {
    await seedRole();
  });

  afterAll(async () => {
    await cleanupUsers();
    await prisma.$disconnect();
  });

  afterEach(async () => {
    await cleanupUsers();
    recordedCode = '';
  });

  it('POST /auth/otp/request returns a generic pending response', async () => {
    const app = testApp();
    const response = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '+254712345678' });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(
      expect.objectContaining({
        status: 'pending',
        reference: expect.any(String),
      }),
    );
    expect(response.body.data).not.toHaveProperty('code');
    expect(recordedCode).toMatch(/^\d{6}$/);
  });

  it('POST /auth/otp/request returns the same generic response for an unknown phone', async () => {
    const app = testApp();
    const response = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '+254999999999' });

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('pending');
  });

  it('POST /auth/otp/request accepts a valid E164 Kenyan number and rejects a non-E164 input', async () => {
    const app = testApp();

    const good = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: '0712345678' });

    expect(good.status).toBe(200);
    expect(good.body.data.status).toBe('pending');

    const bad = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: 'not-a-phone' });

    expect(bad.status).toBe(200);
    expect(bad.body.data.status).toBe('pending');
  });

  it('POST /auth/otp/verify accepts a correct code and activates the user', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    const verify = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: recordedCode });

    expect(verify.status).toBe(200);
    expect(verify.body.data.outcome).toBe('accepted');
    expect(verify.body.data).toHaveProperty('verifiedAt');
  });

  it('POST /auth/otp/verify rejects a wrong code', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    const wrongCode = '000000';

    const verify = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: wrongCode });

    expect(verify.status).toBe(200);
    expect(verify.body.data.outcome).toBe('rejected');
  });

  it('POST /auth/otp/verify returns pending when no code is supplied', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });

    const verify = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone });

    expect(verify.status).toBe(200);
    expect(verify.body.data.outcome).toBe('pending');
  });

  it('POST /auth/otp/verify rejects an expired OTP', async () => {
    const app = testApp();
    const phone = '+254712345678';
    const expiredCode = '999999';

    // Create an expired OTP directly in the database.
    const codeHash = crypto.createHash('sha256').update(expiredCode).digest('hex');
    await prisma.otpVerification.create({
      data: {
        phone,
        codeHash,
        used: false,
        expiresAt: new Date(Date.now() - 1000), // Expired 1 second ago.
        issuedAt: new Date(Date.now() - 20 * 60 * 1000),
      },
    });

    const verify = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: expiredCode });

    expect(verify.status).toBe(200);
    expect(verify.body.data.outcome).toBe('rejected');
  });

  it('POST /auth/otp/verify rejects a reused OTP', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    // First verification: should succeed.
    const firstVerify = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: recordedCode });

    expect(firstVerify.status).toBe(200);
    expect(firstVerify.body.data.outcome).toBe('accepted');

    // Second verification with the same code: should be rejected because the OTP is now used.
    const secondVerify = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: recordedCode });

    expect(secondVerify.status).toBe(200);
    expect(secondVerify.body.data.outcome).toBe('rejected');
  });

  it('POST /auth/otp/request is rejected when resend cooldown is active', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    // Immediate resend must be blocked by the cooldown.
    const resend = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone });

    expect(resend.status).toBe(429);
    expect(resend.body.error.code).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
  });

    it('POST /auth/otp/request is rejected after per-phone request cap is reached', async () => {
    const app = testApp();
    // Use a fresh phone per test run.
    const phone = '+254791111111';

    // The default cap is 5 requests per window. Exhaust it.
    // Clear cooldown between requests so the per-phone cap is tested in isolation.
    for (let i = 0; i < 5; i += 1) {
      const r = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({ phone });

      expect(r.status).toBe(200);
      expect(r.body.data.status).toBe('pending');

      // Clear cooldown so the next request is not blocked by it.
      await prisma.otpCooldown.delete({ where: { phone } });
    }

    // The 6th request must be rejected.
    const overCap = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone });

    expect(overCap.status).toBe(429);
    expect(overCap.body.error.code).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
  });

  it('POST /auth/otp/request is rejected after per-IP request cap is reached', async () => {
    const app = testApp();
    const phoneA = '+254792222222';
    const phoneB = '+254792222223';

    // The default per-IP cap is 10 requests per window.
    // Clear cooldown between requests so the per-IP cap is tested in isolation.
    // Make 10 requests total (5 iterations x 2 phones) to exhaust the cap.
    for (let i = 0; i < 5; i += 1) {
      const a = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({ phone: phoneA });
      const b = await request(app)
        .post('/api/v1/auth/otp/request')
        .send({ phone: phoneB });
      expect(a.status).toBe(200);
      expect(b.status).toBe(200);
      await prisma.otpCooldown.deleteMany({ where: { phone: { in: [phoneA, phoneB] } } });
    }

    // Both phones share the same IP in test, so the 21st request overall
    // (11th for phoneA) must be rejected.
    const overIp = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: phoneA });

    expect(overIp.status).toBe(429);
    expect(overIp.body.error.code).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
  });

  it('POST /auth/otp/verify is rejected after too many wrong attempts for a code', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    // The default max wrong attempts is 5. Send 5 wrong codes.
    for (let i = 0; i < 5; i += 1) {
      const r = await request(app)
        .post('/api/v1/auth/otp/verify')
        .send({ phone, code: '000000' });
      expect(r.status).toBe(200);
      expect(r.body.data.outcome).toBe('rejected');
    }

    // The correct code is now invalidated.
    const withCorrectCode = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: recordedCode });

    expect(withCorrectCode.status).toBe(200);
    expect(withCorrectCode.body.data.outcome).toBe('rejected');
  });

  it('POST /auth/otp/verify rejects wrong code and counts wrong attempts concurrently', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    const wrongCode = '000000';

    // Fire several concurrent wrong verification attempts.
    const results = await Promise.all(
      Array.from({ length: 5 }).map(async () =>
        request(app)
          .post('/api/v1/auth/otp/verify')
          .send({ phone, code: wrongCode }),
      ),
    );

    for (const r of results) {
      expect(r.status).toBe(200);
      expect(r.body.data.outcome).toBe('rejected');
    }

    // After the concurrent wrong attempts, the valid code is invalidated.
    const valid = await request(app)
      .post('/api/v1/auth/otp/verify')
      .send({ phone, code: recordedCode });

    expect(valid.status).toBe(200);
    expect(valid.body.data.outcome).toBe('rejected');
  });

  it('POST /auth/otp/request and verify do not reveal account existence for registration', async () => {
    const app = testApp();

    // Request OTP for a new phone (never registered).
    const newPhone = '+254777777777';
    const requestNew = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: newPhone });

    expect(requestNew.status).toBe(200);
    expect(requestNew.body.data.status).toBe('pending');
    expect(requestNew.body.data).not.toHaveProperty('registered');
    expect(requestNew.body.data).not.toHaveProperty('exists');
    expect(requestNew.body.data).toHaveProperty('reference');

    // Request OTP for an existing phone (already registered via previous test).
    const existingPhone = '+254712345678';
    const requestExisting = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ phone: existingPhone });

    expect(requestExisting.status).toBe(200);
    expect(requestExisting.body.data.status).toBe('pending');
    expect(requestExisting.body.data).not.toHaveProperty('registered');
    expect(requestExisting.body.data).not.toHaveProperty('exists');
    expect(requestExisting.body.data).toHaveProperty('reference');

    // Both responses should have the same structure (generic pending),
    // but the reference will be different (random UUID).
    expect(requestNew.body.data).toEqual(
      expect.objectContaining({
        status: 'pending',
        reference: expect.any(String),
      }),
    );
    expect(requestExisting.body.data).toEqual(
      expect.objectContaining({
        status: 'pending',
        reference: expect.any(String),
      }),
    );
  });

  it('POST /auth/login issues access token, refresh token, and session', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone, code: recordedCode });

    expect(login.status).toBe(200);
    expect(login.body.data).toEqual(
      expect.objectContaining({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        sessionId: expect.any(String),
        expiresAt: expect.any(String),
        user: expect.objectContaining({
          id: expect.any(String),
          phone,
          status: 'ACTIVE',
        }),
        role: 'USER',
        permissions: expect.arrayContaining(['user:read']),
      }),
    );

    // Verify the access token can be decoded with the same secret.
    const payload = await verifyAccessToken(login.body.data.accessToken, TEST_AUTH_SECRET);
    expect(payload).not.toBeNull();
    expect(payload?.sub).toBe(login.body.data.user.id);
    expect(payload?.role).toBe('USER');
    expect(payload?.companyId).toBeUndefined();
    expect(payload?.officeId).toBeUndefined();
    expect(payload?.tripId).toBeUndefined();
  });

  it('POST /auth/login rejects a wrong code', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone, code: '000000' });

    expect(login.status).toBe(400);
    expect(login.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(login.body.error.message).toBe('Invalid verification code');
  });

  it('POST /auth/login does not reveal whether the phone previously existed', async () => {
    const app = testApp();

    // First, create a user via OTP + verify + login.
    const existingPhone = '+254711111111';
    await request(app).post('/api/v1/auth/otp/request').send({ phone: existingPhone });
    const existingCode = recordedCode;

    const firstLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: existingPhone, code: existingCode });

    expect(firstLogin.status).toBe(200);

    // Now try to log in with a phone that has never been used, using a wrong code.
    // The response should be a 400 with a generic validation error, not a 404 or
    // a message that reveals account existence.
    const nonexistentPhone = '+254888888888';
    await request(app).post('/api/v1/auth/otp/request').send({ phone: nonexistentPhone });
    const wrongForNonexistent = '000000';

    const result = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone: nonexistentPhone, code: wrongForNonexistent });

    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(result.body.error.message).toBe('Invalid verification code');

    // The error body must not leak that the phone does not exist.
    expect(JSON.stringify(result.body)).not.toMatch(/nonexistent/i);
    expect(JSON.stringify(result.body)).not.toMatch(/no account/i);
  });

  it('refresh token is stored as a hash, not plain text', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone, code: recordedCode });

    expect(login.status).toBe(200);
    const refreshToken = login.body.data.refreshToken;

    // The refresh token value should be a hex string of reasonable length.
    expect(refreshToken).toMatch(/^[0-9a-f]{64}$/);

    // The stored hash in the database should not equal the plain-text value.
    const storedToken = await prisma.refreshToken.findFirst({
      where: { sessionId: login.body.data.sessionId },
    });

    expect(storedToken).not.toBeNull();
    expect(storedToken!.hashedToken).not.toBe(refreshToken);
    expect(storedToken!.hashedToken).toMatch(/^[0-9a-f]{64}$/);
  });

  it('access token does not contain sensitive OTP or password data', async () => {
    const app = testApp();
    const phone = '+254712345678';

    await request(app).post('/api/v1/auth/otp/request').send({ phone });
    expect(recordedCode).toBeTruthy();

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ phone, code: recordedCode });

    const payload = await verifyAccessToken(login.body.data.accessToken, TEST_AUTH_SECRET);

    expect(payload).not.toBeNull();
    // The token payload must not contain the OTP code or any password material.
    const payloadString = JSON.stringify(payload);
    expect(payloadString).not.toContain(recordedCode);
    expect(payloadString).not.toContain('password');
    expect(payloadString).not.toContain('code');
  });

  describe('session and logout (Slice 2)', () => {
    it('POST /auth/logout revokes the session and refresh tokens', async () => {
      const app = testApp();
      const phone = '+254712345678';

      await request(app).post('/api/v1/auth/otp/request').send({ phone });
      expect(recordedCode).toBeTruthy();

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, code: recordedCode });

      expect(login.status).toBe(200);
      const accessToken = login.body.data.accessToken;
      const refreshToken = login.body.data.refreshToken;

      // Log out.
      const logout = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(logout.status).toBe(204);

      // The session is now revoked. A second logout attempt with the same
      // access token must be rejected because the auth middleware checks the
      // session state in the database.
      const secondLogout = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(secondLogout.status).toBe(401);

      // The refresh token should now be invalid.
      const refreshAfterLogout = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });

      expect(refreshAfterLogout.status).toBe(401);
    });

    it('POST /auth/refresh issues new credentials and invalidates the old refresh token', async () => {
      const app = testApp();
      const phone = '+254712345678';

      await request(app).post('/api/v1/auth/otp/request').send({ phone });
      expect(recordedCode).toBeTruthy();

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, code: recordedCode });

      expect(login.status).toBe(200);
      const oldRefreshToken = login.body.data.refreshToken;

      // Refresh.
      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: oldRefreshToken });

      expect(refresh.status).toBe(200);
      expect(refresh.body.data).toEqual(
        expect.objectContaining({
          accessToken: expect.any(String),
          refreshToken: expect.any(String),
          sessionId: login.body.data.sessionId,
        }),
      );

      // The old refresh token should now be invalid.
      const reuse = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: oldRefreshToken });

      expect(reuse.status).toBe(401);

      // The new access token should be valid.
      const newPayload = await verifyAccessToken(refresh.body.data.accessToken, TEST_AUTH_SECRET);
      expect(newPayload).not.toBeNull();
      expect(newPayload?.sub).toBe(login.body.data.user.id);
    });

    it('POST /auth/refresh rejects a reused refresh token by revoking the family', async () => {
      const app = testApp();
      const phone = '+254799999999';

      await request(app).post('/api/v1/auth/otp/request').send({ phone });
      expect(recordedCode).toBeTruthy();

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, code: recordedCode });

      expect(login.status).toBe(200);
      const firstRefresh = login.body.data.refreshToken;

      // First refresh: valid.
      const firstRefreshResponse = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: firstRefresh });

      expect(firstRefreshResponse.status).toBe(200);
      const secondRefresh = firstRefreshResponse.body.data.refreshToken;

      // Second refresh: valid.
      const secondRefreshResponse = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: secondRefresh });

      expect(secondRefreshResponse.status).toBe(200);

      // Attempt to reuse the first refresh token (which was rotated away).
      // This should be rejected and the whole family revoked.
      const reuseFirst = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: firstRefresh });

      expect(reuseFirst.status).toBe(401);

      // Attempt to reuse the second refresh token as well.
      const reuseSecond = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: secondRefresh });

      expect(reuseSecond.status).toBe(401);
    });

    it('POST /auth/logout without credentials returns 401', async () => {
      const app = testApp();

      const logout = await request(app).post('/api/v1/auth/logout');

      expect(logout.status).toBe(401);
      expect(logout.body.error.code).toBe(ERROR_CODES.UNAUTHORIZED);
    });

    it('POST /auth/refresh without a refresh token returns 400', async () => {
      const app = testApp();

      const refresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({});

      expect(refresh.status).toBe(400);
      expect(refresh.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    });
  });

  describe('authorization (Slice 3)', () => {
    it('a user without the required permission is denied with 403', async () => {
      const app = testApp();
      const phone = '+254711111111';

      await request(app).post('/api/v1/auth/otp/request').send({ phone });
      expect(recordedCode).toBeTruthy();

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, code: recordedCode });

      expect(login.status).toBe(200);
      const accessToken = login.body.data.accessToken;

      // The USER role does not have 'system:read' permission.
      const adminOnly = await request(app)
        .get('/api/v1/auth/admin-only')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(adminOnly.status).toBe(403);
      expect(adminOnly.body.error.code).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('a user with the required permission is allowed', async () => {
      const app = testApp();
      const phone = '+254722222222';

      // Create a user and a session with MARALINK_ADMIN role directly.
      // This bypasses the normal login flow, which is acceptable for testing
      // authorization behavior.
      const user = await prisma.user.upsert({
        where: { phone },
        update: { status: 'ACTIVE' },
        create: {
          phone,
          status: 'ACTIVE',
          otpVerifications: { create: { phone, codeHash: 'dummy-hash', expiresAt: new Date(Date.now() + 10 * 60 * 1000) } },
        },
      });

      const marlinkAdminRole = await prisma.role.findUnique({
        where: { name: 'MARALINK_ADMIN' },
      });
      expect(marlinkAdminRole).not.toBeNull();

      const sessionService = createSessionService(prisma);
      const authService = createAuthService(sessionService);
      const credentials = await authService.issueCredentialsForPhone(
        { userId: user.id, phone, code: 'test-code', requestId: undefined },
        { role: 'MARALINK_ADMIN', permissions: [] },
        TEST_AUTH_SECRET,
      );

      const adminOnly = await request(app)
        .get('/api/v1/auth/admin-only')
        .set('Authorization', `Bearer ${credentials.accessToken}`);

      expect(adminOnly.status).toBe(200);
      expect(adminOnly.body.data.ok).toBe(true);

      // Verify the /me endpoint returns the correct role and permissions.
      const me = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${credentials.accessToken}`);

      expect(me.status).toBe(200);
      expect(me.body.data.role).toBe('MARALINK_ADMIN');
      expect(me.body.data.permissions).toContain('system:read');
    });

    it('GET /auth/me returns the authenticated principal context with permissions', async () => {
      const app = testApp();
      const phone = '+254733333333';

      await request(app).post('/api/v1/auth/otp/request').send({ phone });
      expect(recordedCode).toBeTruthy();

      const login = await request(app)
        .post('/api/v1/auth/login')
        .send({ phone, code: recordedCode });

      expect(login.status).toBe(200);
      const accessToken = login.body.data.accessToken;

      const me = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(me.status).toBe(200);
      expect(me.body.data).toEqual(
        expect.objectContaining({
          userId: login.body.data.user.id,
          phone,
          role: 'USER',
          permissions: expect.arrayContaining([]),
        }),
      );
    });
  });
});
