import type { PrismaClient } from '@prisma/client';

const INITIAL_LOCATIONS = [
  'Nairobi',
  'Mombasa',
  'Kakamega',
  'Bungoma',
  'Kisumu',
  'Eldoret',
  'Homa Bay',
  'Kisii',
  'Busia',
  'Migori',
  'Nyamira',
  'Vihiga',
  'Siaya',
];

export async function seedInitialLocations(prisma: PrismaClient): Promise<void> {
  for (const name of INITIAL_LOCATIONS) {
    const existing = await prisma.location.findFirst({ where: { name } });
    if (!existing) {
      await prisma.location.create({
        data: { name, status: 'APPROVED', country: 'Kenya' },
      });
    }
  }
}
