import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';

const silentLogger = createLogger({ level: 'silent' });

describe('dev tools gating', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('is unavailable when NODE_ENV is not development', async () => {
    const prevNode = process.env.NODE_ENV;
    const prevEnable = process.env.ENABLE_DEV_TOOLS;
    process.env.NODE_ENV = 'test';
    process.env.ENABLE_DEV_TOOLS = 'true';
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const res = await request(app)
      .post('/api/v1/dev/bootstrap-admin')
      .send({ phone: '+254700000001' });
    expect(res.status).toBe(404);
    process.env.NODE_ENV = prevNode;
    process.env.ENABLE_DEV_TOOLS = prevEnable;
  });

  it('is unavailable when ENABLE_DEV_TOOLS is not true', async () => {
    const prevNode = process.env.NODE_ENV;
    const prevEnable = process.env.ENABLE_DEV_TOOLS;
    process.env.NODE_ENV = 'development';
    delete process.env.ENABLE_DEV_TOOLS;
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const res = await request(app)
      .post('/api/v1/dev/bootstrap-admin')
      .send({ phone: '+254700000001' });
    expect(res.status).toBe(404);
    process.env.NODE_ENV = prevNode;
    if (prevEnable !== undefined) process.env.ENABLE_DEV_TOOLS = prevEnable;
  });

  it('is available when enabled and localhost', async () => {
    const prevNode = process.env.NODE_ENV;
    const prevEnable = process.env.ENABLE_DEV_TOOLS;
    process.env.NODE_ENV = 'development';
    process.env.ENABLE_DEV_TOOLS = 'true';
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const res = await request(app)
      .post('/api/v1/dev/bootstrap-admin')
      .send({ phone: '+254700000001' });
    // Either succeeds (200) or fails due to missing DB/roles; not 404.
    expect(res.status).not.toBe(404);
    process.env.NODE_ENV = prevNode;
    process.env.ENABLE_DEV_TOOLS = prevEnable;
  });
});
