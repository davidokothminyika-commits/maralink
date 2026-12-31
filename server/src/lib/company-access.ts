import type { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';

type Db = PrismaClient | Prisma.TransactionClient;

export async function assertCompanyApprovedForWork(
  prisma: Db,
  companyId: string | null | undefined,
): Promise<void> {
  if (!companyId) {
    throw new AppError(ERROR_CODES.FORBIDDEN, 'Company context is required', 403);
  }
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { id: true, status: true, isMaralink: true },
  });
  if (!company) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Company not found', 404);
  }
  // Only APPROVED companies can perform work operations (not DRAFT/SUBMITTED/SUSPENDED/REJECTED).
  if (company.status !== 'APPROVED') {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      'Company must be approved before performing this action',
      403,
    );
  }
}
