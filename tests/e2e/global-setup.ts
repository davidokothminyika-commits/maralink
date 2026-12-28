import { PrismaClient } from '@prisma/client';

const TEST_DATABASE_URL = 'postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public';

export default async function globalSetup() {
  if (!TEST_DATABASE_URL.includes('maralink_test')) {
    throw new Error('E2E tests must use the maralink_test database only');
  }
  const prisma = new PrismaClient({ datasources: { db: { url: TEST_DATABASE_URL } } });
  try {
    const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    `;
    if (tables.length > 0) {
      const list = tables.map((t) => `"${t.tablename}"`).join(', ');
      await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await prisma.$disconnect();
  }

  // Seed roles, permissions and the initial locations into the test database so
  // the running API has them even though the tables were just cleared.
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  const { prisma: testPrisma } = await import('../../server/src/lib/prisma');
  const { seedRolesAndPermissions } = await import('../../server/src/lib/seed-roles');
  const { seedInitialLocations } = await import('../../server/src/lib/seed-locations');
  try {
    await seedRolesAndPermissions(testPrisma);
    await seedInitialLocations(testPrisma);
    // Test-only OTP limits: short cooldown so the single worker can sign in
    // several times within one run. This affects maralink_test only.
    await testPrisma.systemConfiguration.upsert({
      where: { key: 'otp.resendCooldownMs' },
      update: { value: { value: 100 } },
      create: {
        key: 'otp.resendCooldownMs',
        value: { value: 100 },
        description: 'E2E test override: short resend cooldown (test database only)',
      },
    });
  } finally {
    await testPrisma.$disconnect();
  }
}
