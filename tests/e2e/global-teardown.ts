import {
  assertTestDatabaseUrl,
  createTestPrisma,
  truncateTestDatabase,
} from '../../server/tests/test-database';

export default async function globalTeardown() {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL);
  const prisma = createTestPrisma(url);
  try {
    // Leave the test database clean so unit tests always start from zero.
    await truncateTestDatabase(prisma);
  } finally {
    await prisma.$disconnect();
  }
}
