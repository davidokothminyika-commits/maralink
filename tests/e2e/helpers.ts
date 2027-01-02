/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Page } from '@playwright/test';
import { TOTP, Secret } from 'otpauth';
import { createTestPrisma } from '../../server/tests/test-database';

const ADMIN_APP_ROLES = new Set(['ADMINISTRATOR', 'OPERATIONS', 'FINANCE']);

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

/** Ensure a user exists as TOTP-enabled for admin-app roles (DB-level; no UI flow). */
export async function ensureTotpEnabled(
  phone: string,
  secretBase32 = 'JBSWY3DPEHPK3PXP',
): Promise<string> {
  const prisma = createTestPrisma();
  try {
    await prisma.user.updateMany({
      where: { phone },
      data: {
        totpEnabled: true,
        totpSecretEncrypted: `plain:${secretBase32}`,
        totpConfirmedAt: new Date(),
        totpFailedAttempts: 0,
        totpLockedUntil: null,
      } as any,
    });
    return secretBase32;
  } finally {
    await prisma.$disconnect();
  }
}

export async function ensureMaralinkCompanyE2E(
  status:
    | 'DRAFT'
    | 'SUBMITTED'
    | 'UNDER_REVIEW'
    | 'APPROVED'
    | 'REJECTED'
    | 'SUSPENDED'
    | 'DEACTIVATED' = 'APPROVED',
) {
  const prisma = createTestPrisma();
  try {
    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) {
      company = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status } });
    } else {
      company = await prisma.company.update({
        where: { id: company.id },
        data: { status, name: 'Maralink' },
      });
    }
    return company;
  } finally {
    await prisma.$disconnect();
  }
}

export async function ensureStaffE2E(phone: string, roleName: string, companyId?: string) {
  const prisma = createTestPrisma();
  try {
    const user = await prisma.user.upsert({
      where: { phone },
      update: { status: 'ACTIVE' },
      create: { phone, status: 'ACTIVE' },
    });
    const company = companyId
      ? await prisma.company.findUniqueOrThrow({ where: { id: companyId } })
      : await prisma.company.findFirstOrThrow({ where: { isMaralink: true } });
    const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
    const existing = await prisma.staffAssignment.findFirst({
      where: { userId: user.id, companyId: company.id, roleId: role.id, officeId: null },
    });
    if (existing)
      await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
    else
      await prisma.staffAssignment.create({
        data: { userId: user.id, companyId: company.id, roleId: role.id, active: true },
      });
    // S4: admin-app roles require TOTP enabled for middleware.
    if (ADMIN_APP_ROLES.has(roleName)) {
      await prisma.user.update({
        where: { id: user.id },
        data: { totpEnabled: true } as any,
      });
    }
    await prisma.session.updateMany({
      where: { userId: user.id },
      data: { companyId: company.id, role: roleName },
    });
    return { user, company, role };
  } finally {
    await prisma.$disconnect();
  }
}

/** API login for main-client e2e. Assumes totpEnabled is already set for admin-app roles. */
export async function apiLoginAs(
  page: Page,
  phone: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  // clear rate limits
  const prisma = createTestPrisma();
  try {
    await prisma.otpRequestLog.deleteMany({ where: { phone } });
    await prisma.otpCooldown.deleteMany({ where: { phone } });
  } finally {
    await prisma.$disconnect();
  }
  await page.request.post('/api/v1/auth/otp/request', { data: { phone } });
  const codeRes = await page.request.get(
    `/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`,
  );
  const codeBody = await codeRes.json();
  const code = codeBody?.data?.code;
  const loginRes = await page.request.post('/api/v1/auth/login', { data: { phone, code } });
  const body = await loginRes.json();
  return { accessToken: body.data.accessToken, refreshToken: body.data.refreshToken };
}
