import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { healthResponseSchema, readinessResponseSchema, ERROR_CODES } from '@maralink/shared';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { checkDatabase, prisma } from '../src/lib/prisma';

const silentLogger = createLogger({ level: 'silent' });

describe('health and readiness endpoints', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /api/v1/health returns the liveness envelope', async () => {
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    const parsed = healthResponseSchema.parse(response.body);
    expect(parsed.data.status).toBe('ok');
    expect(parsed.data.service).toBe('maralink-api');
    expect(response.body).not.toHaveProperty('error');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('GET /api/v1/health accepts valid query input and echoes a safe request id', async () => {
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const response = await request(app)
      .get('/api/v1/health?verbose=true')
      .set('x-request-id', 'test-request-1');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBe('test-request-1');
  });

  it('rejects invalid query input with a stable validation error envelope', async () => {
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const response = await request(app).get('/api/v1/health?verbose=maybe');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(ERROR_CODES.VALIDATION_ERROR);
    expect(response.body.error.requestId).toBeTruthy();
    expect(Array.isArray(response.body.error.details)).toBe(true);
  });

  it('returns 404 with the error envelope for unknown routes', async () => {
    const app = createApp({ logger: silentLogger, checkDatabase: async () => {} });
    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe(ERROR_CODES.NOT_FOUND);
  });

  it('returns 503 SERVICE_NOT_READY when the database check fails', async () => {
    const app = createApp({
      logger: silentLogger,
      checkDatabase: async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:55432');
      },
    });
    const response = await request(app).get('/api/v1/ready');

    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe(ERROR_CODES.SERVICE_NOT_READY);
    // Internal connection details must not leak to clients.
    expect(JSON.stringify(response.body)).not.toContain('ECONNREFUSED');
  });

  it('returns ready when the real PostgreSQL database responds', async () => {
    const app = createApp({ logger: silentLogger, checkDatabase });
    const response = await request(app).get('/api/v1/ready');

    expect(response.status).toBe(200);
    const parsed = readinessResponseSchema.parse(response.body);
    expect(parsed.data.status).toBe('ready');
    expect(parsed.data.database).toBe('ok');
  });
});
