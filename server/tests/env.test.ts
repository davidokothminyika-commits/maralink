import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public',
  LOG_LEVEL: 'info',
} as NodeJS.ProcessEnv;

describe('environment configuration validation', () => {
  it('parses a valid configuration with defaults', () => {
    const env = parseEnv({ DATABASE_URL: validEnv.DATABASE_URL });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(4000);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('fails fast when DATABASE_URL is missing', () => {
    expect(() => parseEnv({ NODE_ENV: 'test' })).toThrow(/DATABASE_URL/);
  });

  it('rejects non-PostgreSQL database URLs without echoing the value', () => {
    const secret = 'mysql://user:super-secret-password@db.local/app';
    let message = '';
    try {
      parseEnv({ ...validEnv, DATABASE_URL: secret });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toContain('super-secret-password');
  });

  it('rejects an out-of-range port', () => {
    expect(() => parseEnv({ ...validEnv, PORT: '70000' })).toThrow(/PORT/);
  });
});
