import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { TOTP, Secret } from 'otpauth';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider, type OtpProviderAdapter } from '../src/lib/otp-provider';
import { deriveTotpEncryptionKey } from '../src/config/env';
import {
  decryptSecret,
  deriveEncryptionKey,
  encryptSecret,
  generateTotpSecret,
} from '../src/lib/totp.service';
import { AdminTotpResetError, resetAdminTotp } from '../src/lib/admin-totp-reset';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('test-auth-secret-not-for-production-use-only-32b!', 'utf-8');
const TOTP_KEY_VALUE = 'separate-test-totp-encryption-key-at-least-32-chars';
const TOTP_KEY = deriveTotpEncryptionKey(TOTP_KEY_VALUE);

const ADMIN_PHONE = '+254700009001';
const PASSENGER_PHONE = '+254700009002';

let recordedCode = '';

function recordingProvider(): OtpProviderAdapter {
  const base = new MockOtpProvider();
  return {
    async send(code, to) {
      recordedCode = code;
      await base.send(code, to);
    },
  };
}

function testApp() {
  return createApp({
    logger: silentLogger,
    authSecret: TEST_AUTH_SECRET,
    totpEncryptionKey: TOTP_KEY,
    otpProvider: recordingProvider(),
  });
}

function generateTotp(secret: string): string {
  return new TOTP({
    issuer: 'Maralink',
    label: 'admin',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  }).generate();
}

async function clearOtpState(): Promise<void> {
  await prisma.otpVerification.deleteMany();
  await prisma.otpRequestLog.deleteMany();
  await prisma.otpCooldown.deleteMany();
}

async function requestAdminOtp(phone: string): Promise<string> {
  await clearOtpState();
  recordedCode = '';
  const app = testApp();
  const res = await request(app).post('/api/v1/admin/auth/otp/request').send({ phone });
  expect(res.status).toBe(200);
  expect(recordedCode).toMatch(/^\d{6}$/);
  return recordedCode;
}

async function seedAdmin(phone: string): Promise<{ userId: string; companyId: string }> {
  const user = await prisma.user.create({
    data: { phone, status: 'ACTIVE' },
  });
  let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  if (!company) {
    company = await prisma.company.create({
      data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
    });
  }
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'MARALINK_ADMIN' } });
  await prisma.staffAssignment.create({
    data: { userId: user.id, companyId: company.id, roleId: role.id, active: true },
  });
  return { userId: user.id, companyId: company.id };
}

describe('admin TOTP encryption key and authenticator reset', () => {
  beforeEach(async () => {
    await clearOtpState();
    await prisma.auditLog.deleteMany({
      where: { resourceType: 'User', action: 'admin_totp_reset' },
    });
    await prisma.user.deleteMany({ where: { phone: { in: [ADMIN_PHONE, PASSENGER_PHONE] } } });
  });

  afterAll(async () => {
    await clearOtpState();
    await prisma.auditLog.deleteMany({
      where: { resourceType: 'User', action: 'admin_totp_reset' },
    });
    await prisma.user.deleteMany({ where: { phone: { in: [ADMIN_PHONE, PASSENGER_PHONE] } } });
    await prisma.$disconnect();
  });

  it('decrypts an existing AUTH_SECRET-encrypted TOTP secret and re-encrypts it with TOTP_ENCRYPTION_KEY after login', async () => {
    const { userId } = await seedAdmin(ADMIN_PHONE);
    const secret = generateTotpSecret();
    const legacyKey = deriveEncryptionKey(TEST_AUTH_SECRET);
    await prisma.user.update({
      where: { id: userId },
      data: {
        totpSecretEncrypted: encryptSecret(secret, legacyKey),
        totpEnabled: true,
      },
    });

    const code = await requestAdminOtp(ADMIN_PHONE);
    const login = await request(testApp())
      .post('/api/v1/admin/auth/login')
      .send({ phone: ADMIN_PHONE, code, totpCode: generateTotp(secret) });
    expect(login.status).toBe(200);
    expect(login.body.data.totpEnabled).toBe(true);

    const after = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(after.totpSecretEncrypted).toBeTruthy();
    expect(decryptSecret(after.totpSecretEncrypted!, TOTP_KEY)).toBe(secret);
    // The secret is no longer readable with the legacy AUTH_SECRET-derived key.
    expect(() => decryptSecret(after.totpSecretEncrypted!, legacyKey)).toThrow();

    // A later login works with the re-encrypted secret.
    const secondCode = await requestAdminOtp(ADMIN_PHONE);
    const secondLogin = await request(testApp())
      .post('/api/v1/admin/auth/login')
      .send({ phone: ADMIN_PHONE, code: secondCode, totpCode: generateTotp(secret) });
    expect(secondLogin.status).toBe(200);
  });

  it('resetAdminTotp clears the authenticator, recovery codes and lockout, and records an audit entry', async () => {
    const { userId, companyId } = await seedAdmin(ADMIN_PHONE);
    const secret = generateTotpSecret();
    await prisma.user.update({
      where: { id: userId },
      data: {
        totpSecretEncrypted: encryptSecret(secret, TOTP_KEY),
        totpEnabled: true,
        totpRecoveryCodeHashes: ['hash-one', 'hash-two'],
        totpFailedAttempts: 5,
        totpLockedUntil: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const result = await resetAdminTotp(prisma, ADMIN_PHONE);
    expect(result).toEqual({ userId, phone: ADMIN_PHONE });

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.totpSecretEncrypted).toBeNull();
    expect(user.totpEnabled).toBe(false);
    expect(user.totpRecoveryCodeHashes).toEqual([]);
    expect(user.totpFailedAttempts).toBe(0);
    expect(user.totpLockedUntil).toBeNull();

    const entry = await prisma.auditLog.findFirst({
      where: { action: 'admin_totp_reset', resourceType: 'User', resourceId: userId },
    });
    expect(entry).not.toBeNull();
    expect(entry!.category).toBe('admin');
    expect(entry!.actorRole).toBe('SYSTEM');
    expect(entry!.companyId).toBe(companyId);
    expect(entry!.summary).toContain(ADMIN_PHONE);
  });

  it('resetAdminTotp refuses a user who is not an active Maralink admin', async () => {
    await prisma.user.create({ data: { phone: PASSENGER_PHONE, status: 'ACTIVE' } });
    await expect(resetAdminTotp(prisma, PASSENGER_PHONE)).rejects.toBeInstanceOf(
      AdminTotpResetError,
    );
    const entries = await prisma.auditLog.count({
      where: { action: 'admin_totp_reset', resourceType: 'User' },
    });
    expect(entries).toBe(0);
  });
});
