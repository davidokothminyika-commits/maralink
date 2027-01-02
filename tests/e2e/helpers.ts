/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Page } from '@playwright/test';
import { TOTP, Secret } from 'otpauth';
import { createTestPrisma } from '../../server/tests/test-database';
import { ensureTotpEnrolled, generateTotp as genTotp } from './admin-helpers';

const ADMIN_APP_ROLES = new Set(['ADMINISTRATOR', 'OPERATIONS', 'FINANCE']);

export function generateTotp(secret: string): string {
  return new TOTP({ issuer: 'Maralink', label: 'admin', algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) }).generate();
}

/** Ensure a user has real TOTP enrolled (real secret, real verification). */
export async function ensureTotpEnabled(phone: string): Promise<string> {
  return ensureTotpEnrolled(phone);
}

export async function ensureMaralinkCompanyE2E(
  status: 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'DEACTIVATED' = 'APPROVED',
) {
  const prisma = createTestPrisma();
  try {
    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) company = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status } });
    else company = await prisma.company.update({ where: { id: company.id }, data: { status, name: 'Maralink' } });
    return company;
  } finally {
    await prisma.$disconnect();
  }
}

export async function ensureStaffE2E(phone: string, roleName: string, companyId?: string) {
  const prisma = createTestPrisma();
  try {
    const user = await prisma.user.upsert({ where: { phone }, update: { status: 'ACTIVE' }, create: { phone, status: 'ACTIVE' } });
    const company = companyId ? await prisma.company.findUniqueOrThrow({ where: { id: companyId } }) : await prisma.company.findFirstOrThrow({ where: { isMaralink: true } });
    const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
    const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id, officeId: null } });
    if (existing) await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
    else await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
    if (ADMIN_APP_ROLES.has(roleName)) {
      await ensureTotpEnrolled(phone);
    }
    await prisma.session.updateMany({ where: { userId: user.id }, data: { companyId: company.id, role: roleName } });
    return { user, company, role };
  } finally {
    await prisma.$disconnect();
  }
}

/** API login for main-client e2e. Uses real TOTP for admin-app roles. */
export async function apiLoginAs(page: Page, phone: string): Promise<{ accessToken: string; refreshToken: string }> {
  const prisma = createTestPrisma();
  let isAdminApp = false;
  try {
    await prisma.otpRequestLog.deleteMany({ where: { phone } });
    await prisma.otpCooldown.deleteMany({ where: { phone } });
    const u = await prisma.user.findUnique({ where: { phone }, include: { staffAssignments: { where: { active: true }, include: { role: true } } } });
    isAdminApp = !!u?.staffAssignments.some((a: any) => ADMIN_APP_ROLES.has(a.role?.name));
  } finally { await prisma.$disconnect(); }
  const otpPath = isAdminApp ? '/api/v1/admin/auth/otp/request' : '/api/v1/auth/otp/request';
  const loginPath = isAdminApp ? '/api/v1/admin/auth/login' : '/api/v1/auth/login';
  await page.request.post(otpPath, { data: { phone } });
  const codeRes = await page.request.get(`/api/v1/dev/otp/latest?phone=${encodeURIComponent(phone)}`);
  const codeBody = await codeRes.json();
  const code = codeBody?.data?.code;
  const payload: any = { phone, code };
  if (isAdminApp) { const secret = await ensureTotpEnrolled(phone); payload.totpCode = genTotp(secret); }
  const loginRes = await page.request.post(loginPath, { data: payload });
  const body = await loginRes.json();
  return { accessToken: body.data.accessToken, refreshToken: body.data.refreshToken };
}
