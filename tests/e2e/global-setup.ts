import {
  assertTestDatabaseUrl,
  createTestPrisma,
  seedTestBaseline,
  truncateTestDatabase,
} from '../../server/tests/test-database';

export default async function globalSetup() {
  // Refuse if DATABASE_URL points at any database other than maralink_test.
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  const prisma = createTestPrisma(url);
  try {
    await truncateTestDatabase(prisma);
    await seedTestBaseline(prisma);
    // Test-only OTP limits: short cooldown so the single worker can sign in
    // several times within one run. This affects maralink_test only.
    await prisma.systemConfiguration.upsert({
      where: { key: 'otp.resendCooldownMs' },
      update: { value: { value: 100 } },
      create: {
        key: 'otp.resendCooldownMs',
        value: { value: 100 },
        description: 'E2E test override: short resend cooldown (test database only)',
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}
