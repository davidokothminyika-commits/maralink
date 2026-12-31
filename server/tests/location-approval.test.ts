import { beforeAll, describe, expect, it } from 'vitest';
import { createTestPrisma } from './test-database';
import { createLocationService } from '../src/lib/location-service';
import type { SessionContext } from '../src/lib/auth.service';

describe('location approval guards', () => {
  const prisma = createTestPrisma();
  const svc = createLocationService({ prisma });
  const adminCtx: SessionContext = { userId: 'admin-user', role: 'MARALINK_ADMIN', companyId: null, sessionId: 's1' };

  beforeAll(async () => {
    await prisma.location.deleteMany({ where: { name: { startsWith: 'GuardLoc' } } });
  });

  it('rejects approving a non-pending location', async () => {
    const loc = await prisma.location.create({ data: { name: 'GuardLoc Approved', status: 'APPROVED' } });
    await expect(svc.approve(adminCtx, loc.id)).rejects.toMatchObject({ status: 422 });
  });

  it('rejects rejecting an already-approved location', async () => {
    const loc = await prisma.location.create({ data: { name: 'GuardLoc Approved2', status: 'APPROVED' } });
    await expect(svc.reject(adminCtx, loc.id)).rejects.toMatchObject({ status: 422 });
  });

  it('approves a pending location', async () => {
    const loc = await prisma.location.create({ data: { name: 'GuardLoc Pending', status: 'PENDING' } });
    const out = await svc.approve(adminCtx, loc.id);
    expect(out.status).toBe('APPROVED');
  });
});
