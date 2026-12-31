import { PrismaClient } from '@prisma/client';
import { loadDotEnv } from '../config/env';
import { createAuditService } from '../lib/audit-service';
import { lookupPhone } from '../lib/user.service';

async function main() {
  loadDotEnv();
  const phoneArg = process.argv[2];
  if (!phoneArg) {
    console.error('Usage: create-first-admin <phone>');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  const audit = createAuditService(prisma);
  try {
    const { usable, normalized } = lookupPhone(phoneArg);
    const nPhone = usable && normalized ? normalized : phoneArg;

    let user = await prisma.user.findUnique({ where: { phone: nPhone } });
    if (!user) {
      user = await prisma.user.create({ data: { phone: nPhone, status: 'ACTIVE' } });
      console.log(`Created user ${user.id}`);
    } else {
      await prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } });
      console.log(`Activated existing user ${user.id}`);
    }

    let company = await prisma.company.findFirst({ where: { isMaralink: true } });
    if (!company) {
      company = await prisma.company.create({
        data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
      });
    }

    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'MARALINK_ADMIN' } });

    let assignment = await prisma.staffAssignment.findFirst({
      where: { userId: user.id, roleId: role.id },
    });
    if (!assignment) {
      assignment = await prisma.staffAssignment.create({
        data: { userId: user.id, companyId: company.id, roleId: role.id, active: true },
      });
    } else {
      await prisma.staffAssignment.update({ where: { id: assignment.id }, data: { active: true } });
    }

    await audit.record({
      action: 'FIRST_ADMIN_CREATED',
      category: 'admin',
      actorUserId: user.id,
      actorRole: 'SYSTEM',
      resourceType: 'User',
      resourceId: user.id,
      companyId: company.id,
      summary: `First admin created for ${nPhone} via server CLI`,
    });

    console.log(`Admin ready: ${nPhone} (userId=${user.id}).`);
    console.log('Next: log in via the admin app; TOTP setup is required on first login.');
  } catch (e) {
    console.error(e);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
