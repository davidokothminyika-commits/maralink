import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';

const silentLogger = createLogger({ level: 'silent' });
const allowedOrigin = 'http://127.0.0.1:5173';

function testApp() {
  return createApp({ logger: silentLogger, checkDatabase: async () => {} });
}

describe('CORS for the web shell', () => {
  it('allows the configured web origin on the health check', async () => {
    const response = await request(testApp())
      .get('/api/v1/health')
      .set('Origin', allowedOrigin);

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);
    expect(response.headers.vary).toContain('Origin');
  });

  it('does not allow an unknown origin', async () => {
    const response = await request(testApp())
      .get('/api/v1/health')
      .set('Origin', 'http://evil.example');

    expect(response.status).toBe(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers preflight requests from the allowed origin', async () => {
    const response = await request(testApp())
      .options('/api/v1/health')
      .set('Origin', allowedOrigin)
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(allowedOrigin);
    expect(response.headers['access-control-allow-methods']).toContain('POST');
    expect(response.headers['access-control-allow-headers']).toContain('Content-Type');
  });

  it('does not answer preflight requests from an unknown origin', async () => {
    const response = await request(testApp())
      .options('/api/v1/health')
      .set('Origin', 'http://evil.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(404);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
