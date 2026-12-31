/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';
import { seedRolesAndPermissions } from '../src/lib/seed-roles';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('vehicle-layout-test-auth-secret-not-for-prod-32!', 'utf-8');

async function makeToken(userId: string, phone: string) {
  const sessionService = createSessionService(prisma);
  const authService = createAuthService(sessionService);
  const creds = await authService.issueCredentialsForPhone(
    { userId, phone, code: 'test' },
    { role: 'OPERATOR_ADMIN', permissions: [] },
    TEST_AUTH_SECRET,
  );
  return creds.accessToken;
}

describe('Vehicle seat layout generation', () => {
  let server: http.Server;
  let baseUrl: string;
  let companyId: string;
  let token: string;

  beforeAll(async () => {
    await seedRolesAndPermissions(prisma);

    const company = await prisma.company.create({
      data: { name: 'VL Test Operator', status: 'APPROVED', isMaralink: false },
    });
    companyId = company.id;

    const user = await prisma.user.create({
      data: { phone: '+254700000001', status: 'ACTIVE' },
    });
    const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
    await prisma.staffAssignment.create({
      data: { userId: user.id, companyId: company.id, roleId: role.id, active: true },
    });
    token = await makeToken(user.id, user.phone!);

    const app = createApp({
      logger: silentLogger,
      authSecret: TEST_AUTH_SECRET,
      otpProvider: new MockOtpProvider(),
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.seatLayout.deleteMany({ where: { companyId } });
    await prisma.staffAssignment.deleteMany({ where: { companyId } });
    await prisma.company.deleteMany({ where: { id: companyId } });
    await prisma.user.deleteMany({ where: { phone: '+254700000001' } });
  });

  async function postLayout(body: any) {
    const res = await fetch(`${baseUrl}/api/v1/companies/${companyId}/seat-layouts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const parsed = await res.json().catch(() => ({}));
    return { status: res.status, body: parsed };
  }

  it('accepts a valid 26-seat layout (3+2, back 6) and seat count matches total', async () => {
    const total = 26;
    const doorSide = 3;
    const driverSide = 2;
    const backRow = 6;
    const perRow = doorSide + driverSide;
    const rows = (total - backRow) / perRow;
    const seats: any[] = [
      { id: 'driver', label: 'Driver', kind: 'DRIVER' },
      { id: 'crew1', label: 'Crew', kind: 'CREW' },
      { id: 'crew2', label: 'Crew', kind: 'CREW' },
    ];
    let n = 1;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < doorSide; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
      for (let i = 0; i < driverSide; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
    }
    for (let i = 0; i < backRow; i++) {
      seats.push({ id: `s${n}`, label: `${n}` });
      n++;
    }
    const res = await postLayout({
      name: 'Bus layout',
      capacity: total,
      layout: {
        config: {
          leftCount: doorSide,
          rightCount: driverSide,
          rowCount: rows,
          backRowCount: backRow,
        },
        seats,
      },
    });
    expect(res.status).toBe(201);
    expect((res.body as any).data.capacity).toBe(total);
    expect((res.body as any).data.layout.seats).toHaveLength(total + 3);
    const passengerSeats = (res.body as any).data.layout.seats.filter(
      (s: any) => s.kind !== 'DRIVER' && s.kind !== 'CREW',
    );
    expect(passengerSeats).toHaveLength(total);
    // Labels 1..N
    expect(passengerSeats.map((s: any) => Number(s.label))).toEqual(
      Array.from({ length: total }, (_, i) => i + 1),
    );
  });

  it('accepts a valid 50-seat layout (2+2, back 6)', async () => {
    const total = 50;
    const doorSide = 2;
    const driverSide = 2;
    const backRow = 6;
    const perRow = doorSide + driverSide;
    const rows = (total - backRow) / perRow;
    const seats: any[] = [
      { id: 'driver', label: 'Driver', kind: 'DRIVER' },
      { id: 'crew1', label: 'Crew', kind: 'CREW' },
      { id: 'crew2', label: 'Crew', kind: 'CREW' },
    ];
    let n = 1;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < doorSide; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
      for (let i = 0; i < driverSide; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
    }
    for (let i = 0; i < backRow; i++) {
      seats.push({ id: `s${n}`, label: `${n}` });
      n++;
    }
    const res = await postLayout({
      name: 'Bus layout',
      capacity: total,
      layout: {
        config: {
          leftCount: doorSide,
          rightCount: driverSide,
          rowCount: rows,
          backRowCount: backRow,
        },
        seats,
      },
    });
    expect(res.status).toBe(201);
    const passengerSeats = (res.body as any).data.layout.seats.filter(
      (s: any) => s.kind !== 'DRIVER' && s.kind !== 'CREW',
    );
    expect(passengerSeats).toHaveLength(total);
  });

  it('rejects a total that does not divide into full rows', async () => {
    const total = 25;
    const doorSide = 3;
    const driverSide = 2;
    const backRow = 6;
    const perRow = doorSide + driverSide;
    const rows = Math.floor((total - backRow) / perRow);
    const seats: any[] = [
      { id: 'driver', label: 'Driver', kind: 'DRIVER' },
      { id: 'crew1', label: 'Crew', kind: 'CREW' },
      { id: 'crew2', label: 'Crew', kind: 'CREW' },
    ];
    let n = 1;
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < doorSide; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
      for (let i = 0; i < driverSide; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
    }
    // Pad to 25 passenger seats (invalid)
    while (seats.length < total + 3) {
      seats.push({ id: `s${n}`, label: `${n}` });
      n++;
    }
    const res = await postLayout({
      name: 'Bus layout',
      capacity: total,
      layout: {
        config: {
          leftCount: doorSide,
          rightCount: driverSide,
          rowCount: rows,
          backRowCount: backRow,
        },
        seats,
      },
    });
    expect(res.status).toBe(400);
    expect((res.body as any).error.message).toMatch(/does not divide|full rows/i);
  });

  it('rejects a 49-seat layout with 4 at the back (3+2) for breaking the back-row rule', async () => {
    const seats: any[] = [
      { id: 'driver', label: 'Driver', kind: 'DRIVER' },
      { id: 'crew1', label: 'Crew', kind: 'CREW' },
      { id: 'crew2', label: 'Crew', kind: 'CREW' },
    ];
    let n = 1;
    for (let r = 0; r < 9; r++) {
      for (let i = 0; i < 3; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
      for (let i = 0; i < 2; i++) {
        seats.push({ id: `s${n}`, label: `${n}` });
        n++;
      }
    }
    for (let i = 0; i < 4; i++) {
      seats.push({ id: `s${n}`, label: `${n}` });
      n++;
    }
    const res = await postLayout({
      name: 'Bus layout',
      capacity: 49,
      layout: { config: { leftCount: 3, rightCount: 2, rowCount: 9, backRowCount: 4 }, seats },
    });
    expect(res.status).toBe(400);
    expect((res.body as any).error.message).toMatch(/Back row must be/i);
  });

  it('rejects a back row that is not per-row or per-row+1', async () => {
    const res = await postLayout({
      name: 'Bus layout',
      capacity: 28,
      layout: {
        config: { leftCount: 3, rightCount: 2, rowCount: 4, backRowCount: 4 },
        seats: Array.from({ length: 28 }, (_, i) => ({ id: `s${i}`, label: `${i}` })),
      },
    });
    expect(res.status).toBe(400);
    expect((res.body as any).error.message).toMatch(/Back row must be/i);
  });
});
