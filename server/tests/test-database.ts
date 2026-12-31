import { PrismaClient } from '@prisma/client';
import { seedRolesAndPermissions } from '../src/lib/seed-roles';
import { seedInitialLocations } from '../src/lib/seed-locations';

export const TEST_DATABASE_URL =
  'postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public';

export function databaseNameFromUrl(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ''));
  } catch {
    return '';
  }
}

/**
 * Only the dedicated test database may be cleared by tests. If DATABASE_URL is
 * set to anything whose database name is not exactly "maralink_test", refuse.
 */
export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) return TEST_DATABASE_URL;
  const name = databaseNameFromUrl(url);
  if (name !== 'maralink_test') {
    throw new Error(
      `Refusing to run tests against database "${name || 'unknown'}". Only the maralink_test database is allowed.`,
    );
  }
  return url;
}

export function getTestDatabaseUrl(): string {
  return assertTestDatabaseUrl(process.env.DATABASE_URL);
}

export function createTestPrisma(url: string = getTestDatabaseUrl()): PrismaClient {
  return new PrismaClient({ datasources: { db: { url } } });
}

export async function assertConnectedToTestDatabase(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<
    Array<{ current_database: string }>
  >`SELECT current_database()`;
  const name = rows[0]?.current_database;
  if (name !== 'maralink_test') {
    throw new Error(
      `Refusing to clear database "${name ?? 'unknown'}". Only the maralink_test database is allowed.`,
    );
  }
}

export async function truncateTestDatabase(prisma: PrismaClient): Promise<void> {
  await assertConnectedToTestDatabase(prisma);
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
  `;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

export async function seedTestBaseline(prisma: PrismaClient): Promise<void> {
  await seedRolesAndPermissions(prisma);
  await seedInitialLocations(prisma);
}
