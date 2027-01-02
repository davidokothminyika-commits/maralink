import { expect, type Page } from '@playwright/test';
import { TOTP, Secret } from 'otpauth';
import { createTestPrisma } from '../../server/tests/test-database';
import crypto from 'node:crypto';

export const ADMIN_BASE = 'http://127.0.0.1:5174';

/** Generate a current 6-digit TOTP code from a base32 secret. */
export function generateTotp(secret: string): string {
  const totp = new TOTP({
    issuer: 'Maralink',
    label: 'admin',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  });
  return totp.generate();
}

/** Clear OTP rate-limit state in the test database so repeated logins work. */
export async function clearOtpRateLimits(): Promise<void> {
  const prisma = createTestPrisma();
  try {
    await prisma.otpRequestLog.deleteMany();
    await prisma.otpCooldown.deleteMany();
  } finally {
    await prisma.$disconnect();
  }
}

async function fetchDevCode(page: Page, phone: string): Promise<string> {
  let code: string | null = null;
  await expect
    .poll(
      async () => {
        const res = await page.request.get(
          `/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`,
        );
        const body = await res.json();
        code = body?.data?.code ?? null;
        return code;
      },
      { timeout: 10000 },
    )
    .toBeTruthy();
  return code as unknown as string;
}

async function requestAdminOtp(page: Page, phone: string): Promise<void> {
  await clearOtpRateLimits();
  await page.goto(`${ADMIN_BASE}/login`);
  await page.getByLabel('Phone number / Nambari ya simu').fill(phone);
  await page.getByRole('button', { name: 'Request OTP' }).click();
  await expect(page.getByText('Enter the code sent to')).toBeVisible();
  const code = await fetchDevCode(page, phone);
  await page.getByPlaceholder('OTP code').fill(code);
}

/** First admin login: complete TOTP setup and return the secret and recovery codes. */
export async function loginAdminWithTotpSetup(
  page: Page,
  phone: string,
): Promise<{ secret: string; recoveryCodes: string[] }> {
  await requestAdminOtp(page, phone);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).toHaveURL(`${ADMIN_BASE}/totp/setup`);

  const secretLocator = page.getByText(/^Secret: /);
  await expect(secretLocator).toBeVisible();
  const secret = (await secretLocator.textContent())!.replace('Secret:', '').trim();
  const recoveryCodes = (await page.locator('ul.grid li').allTextContents()).map((c) => c.trim());

  await page.getByPlaceholder('Authenticator code').fill(generateTotp(secret));
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: 'TOTP enabled' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(`${ADMIN_BASE}/admin/users`);
  await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();

  return { secret, recoveryCodes };
}

/** Admin login with an existing TOTP secret. */
export async function loginAdminWithTotp(page: Page, phone: string, secret: string): Promise<void> {
  await requestAdminOtp(page, phone);
  await page.getByPlaceholder('Authenticator code').fill(generateTotp(secret));
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page).toHaveURL(`${ADMIN_BASE}/admin/users`);
  await expect(page.getByRole('heading', { name: 'Admin Users' })).toBeVisible();
}

/** Submit one admin login attempt with a given TOTP code (may be invalid). */
export async function attemptAdminTotpLogin(
  page: Page,
  phone: string,
  totpCode: string,
): Promise<void> {
  await requestAdminOtp(page, phone);
  await page.getByPlaceholder('Authenticator code').fill(totpCode);
  await page.getByRole('button', { name: 'Login' }).click();
}

/** Submit an admin login attempt using a recovery code. */
export async function loginAdminWithRecoveryCode(
  page: Page,
  phone: string,
  recoveryCode: string,
): Promise<void> {
  await requestAdminOtp(page, phone);
  await page.getByRole('checkbox', { name: 'Use a recovery code instead of TOTP' }).check();
  await page.getByPlaceholder('Recovery code').fill(recoveryCode);
  await page.getByRole('button', { name: 'Login' }).click();
}

const E2E_TOTP_KEY = crypto.createHash('sha256').update('playwright-e2e-totp-encryption-key-not-for-production', 'utf8').digest();
function encryptTotpSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', E2E_TOTP_KEY, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}
function deterministicSecret(phone: string): string {
  const hex = crypto.createHash('sha256').update('maralink-e2e-totp:' + phone).digest('hex').slice(0, 40);
  return Secret.fromHex(hex).base32;
}

/** Ensure user has a known real TOTP secret enrolled (real codes, real verification). */
export async function ensureTotpEnrolled(phone: string): Promise<string> {
  const secret = deterministicSecret(phone);
  const prisma = createTestPrisma();
  try {
    await prisma.user.updateMany({ where: { phone }, data: { totpSecretEncrypted: encryptTotpSecret(secret), totpEnabled: true, totpFailedAttempts: 0, totpLockedUntil: null, totpRecoveryCodeHashes: [] } });
  } finally { await prisma.$disconnect(); }
  return secret;
}

/** Programmatic TOTP setup via API (avoids flaky UI setup screen). Returns the secret. */
export async function setupTotpViaApi(page: Page, phone: string): Promise<string> {
  await clearOtpRateLimits();
  // S4: admin-app roles must use admin auth login endpoint.
  await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone } });
  const code = await fetchDevCode(page, phone);
  const loginRes = await page.request.post('/api/v1/admin/auth/login', { data: { phone, code } });
  const loginBody = await loginRes.json();
  const accessToken = loginBody?.data?.accessToken as string;
  expect(accessToken).toBeTruthy();

  const setupRes = await page.request.post('/api/v1/admin/auth/totp/setup', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const setupBody = await setupRes.json();
  const secret = setupBody?.data?.secret as string;
  expect(secret).toBeTruthy();

  const confirmRes = await page.request.post('/api/v1/admin/auth/totp/confirm', {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { code: generateTotp(secret) },
  });
  expect(confirmRes.ok()).toBeTruthy();
  return secret;
}

export async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('link', { name: 'Login' })).toBeVisible();
}


/**
 * API login for admin-app role with real TOTP verification.
 * Ensures a known TOTP secret is enrolled, then logs in via OTP + real TOTP code.
 * Returns a TOTP-verified session token.
 */
export async function loginAdminApi(page: Page, phone: string): Promise<{ accessToken: string; refreshToken: string; secret: string }> {
  const secret = await ensureTotpEnrolled(phone);
  await clearOtpRateLimits();
  await page.request.post('/api/v1/admin/auth/otp/request', { data: { phone } });
  const code = await fetchDevCode(page, phone);
  const loginRes = await page.request.post('/api/v1/admin/auth/login', { data: { phone, code, totpCode: generateTotp(secret) } });
  const body = await loginRes.json();
  const accessToken = body?.data?.accessToken as string;
  const refreshToken = body?.data?.refreshToken as string;
  expect(accessToken, 'admin login: ' + JSON.stringify(body)).toBeTruthy();
  return { accessToken, refreshToken, secret };
}

/** API login for normal (passenger/boarding) client role. */
export async function loginClientApi(page: Page, phone: string): Promise<{ accessToken: string; refreshToken: string }> {
  await clearOtpRateLimits();
  await page.request.post('/api/v1/auth/otp/request', { data: { phone } });
  const code = await fetchDevCode(page, phone);
  const loginRes = await page.request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await loginRes.json();
  const accessToken = body?.data?.accessToken as string;
  const refreshToken = body?.data?.refreshToken as string;
  expect(accessToken, 'login: ' + JSON.stringify(body)).toBeTruthy();
  return { accessToken, refreshToken };
}
