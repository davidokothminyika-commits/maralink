import { beforeAll, describe, expect, it } from 'vitest';
import { createTestPrisma } from './test-database';
import { createLocationService } from '../src/lib/location-service';
import { createSessionService } from '../src/lib/session-service';
import { resolveRoleAndPermissions } from '../src/lib/auth.service';
import type { SessionContext } from '../src/lib/auth.service';

describe('location approval guards', () => {
  const prisma = createTestPrisma();
  const svc = createLocationService({ prisma });
  const sessions = createSessionService(prisma);
  let adminCtx: SessionContext;

  beforeAll(async () => {
    await prisma.location.deleteMany({ where: { name: { startsWith: 'GuardLoc' } } });
    const user = await prisma.user.upsert({
      where: { phone: '+254700009990' },
      update: { status: 'ACTIVE' },
      create: { phone: '+254700009990', status: 'ACTIVE' },
    });
    const session = await sessions.createSession(
      user.id,
      'MARALINK_ADMIN',
      undefined,
      undefined,
      undefined,
      true,
    );
    const grant = await resolveRoleAndPermissions('MARALINK_ADMIN');
    adminCtx = {
      userId: session.userId,
      sessionId: session.id,
      role: session.role,
      companyId: session.companyId ?? undefined,
      officeId: session.officeId ?? undefined,
      tripId: session.tripId ?? undefined,
      revoked: session.revoked,
      isAdmin: session.isAdmin,
      permissions: grant.permissions,
    };
  });

  it('rejects approving a non-pending location', async () => {
    const loc = await prisma.location.create({
      data: { name: 'GuardLoc Approved', status: 'APPROVED' },
    });
    await expect(svc.approve(adminCtx, loc.id)).rejects.toMatchObject({ status: 422 });
  });

  it('rejects rejecting an already-approved location', async () => {
    const loc = await prisma.location.create({
      data: { name: 'GuardLoc Approved2', status: 'APPROVED' },
    });
    await expect(svc.reject(adminCtx, loc.id)).rejects.toMatchObject({ status: 422 });
  });

  it('approves a pending location', async () => {
    const loc = await prisma.location.create({
      data: { name: 'GuardLoc Pending', status: 'PENDING' },
    });
    const out = await svc.approve(adminCtx, loc.id);
    expect(out.status).toBe('APPROVED');
  });
});
