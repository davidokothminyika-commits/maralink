import {
  assertTestDatabaseUrl,
  createTestPrisma,
  seedTestBaseline,
  truncateTestDatabase,
} from './test-database';

export default async function globalSetup() {
  // Refuse if DATABASE_URL points at any database other than maralink_test.
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  process.env.DATABASE_URL = url;

  const prisma = createTestPrisma(url);
  try {
    await truncateTestDatabase(prisma);
    await seedTestBaseline(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
