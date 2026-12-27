import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

export type DatabaseCheck = () => Promise<void>;

export const checkDatabase: DatabaseCheck = async () => {
  await prisma.$queryRaw`SELECT 1`;
};
