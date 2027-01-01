import { expect, type Page } from '@playwright/test';
import { createTestPrisma } from '../../server/tests/test-database';

export async function ensureMaralinkCompanyE2E(status: 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | 'DEACTIVATED' = 'APPROVED') {
  const prisma = createTestPrisma();
  try {
    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) {
      company = await prisma.company.create({ data: { name: 'Maralink', isMaralink: true, status } });
    } else {
      company = await prisma.company.update({ where: { id: company.id }, data: { status, name: 'Maralink' } });
    }
    return company;
  } finally {
    await prisma.$disconnect();
  }
}

export async function ensureStaffE2E(phone: string, roleName: string, companyId?: string) {
  const prisma = createTestPrisma();
  try {
    const user = await prisma.user.upsert({ where: { phone }, update: { status: 'ACTIVE' }, create: { phone, status: 'ACTIVE' } });
    const company = companyId
      ? await prisma.company.findUniqueOrThrow({ where: { id: companyId } })
      : await prisma.company.findFirstOrThrow({ where: { isMaralink: true } });
    const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
    const existing = await prisma.staffAssignment.findFirst({ where: { userId: user.id, companyId: company.id, roleId: role.id, officeId: null } });
    if (existing) await prisma.staffAssignment.update({ where: { id: existing.id }, data: { active: true } });
    else await prisma.staffAssignment.create({ data: { userId: user.id, companyId: company.id, roleId: role.id, active: true } });
    await prisma.session.updateMany({ where: { userId: user.id }, data: { companyId: company.id, role: roleName } });
    return { user, company, role };
  } finally {
    await prisma.$disconnect();
  }
}

export async function apiLogin(page: Page, phone: string) {
  // Use UI login flow via existing helpers in tests; this is just a DB/token helper placeholder.
  return phone;
}
