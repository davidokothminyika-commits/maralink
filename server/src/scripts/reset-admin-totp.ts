import { PrismaClient } from '@prisma/client';
import { loadDotEnv } from '../config/env';
import { resetAdminTotp } from '../lib/admin-totp-reset';

async function main() {
  loadDotEnv();
  const phoneArg = process.argv[2];
  if (!phoneArg) {
    console.error('Usage: reset-admin-totp <phone>');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const { phone } = await resetAdminTotp(prisma, phoneArg);
    console.log(`TOTP reset for ${phone}. The admin must re-enrol on next login.`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
