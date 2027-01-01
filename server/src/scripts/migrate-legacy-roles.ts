import { PrismaClient } from '@prisma/client';
import { seedRolesAndPermissions, migrateLegacyRoleNames } from '../lib/seed-roles';

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient();

(async () => {
  // Ensure new roles/permissions exist (safe/idempotent) but do NOT auto-migrate assignments.
  await seedRolesAndPermissions(prisma as any);
  const result = await migrateLegacyRoleNames(prisma as any, { apply });
  console.log(JSON.stringify(result, null, 2));
  if (!apply) {
    console.log('\nDry run only. Re-run with --apply to perform the migration.');
  } else {
    console.log('\nMigration applied.');
  }
  await prisma.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
});
