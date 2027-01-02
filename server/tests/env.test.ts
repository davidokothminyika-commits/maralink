import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env';

const TOTP_KEY = 'test-totp-encryption-key-at-least-32-chars';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  HOST: '127.0.0.1',
  DATABASE_URL: 'postgresql://postgres@127.0.0.1:55432/maralink_test?schema=public',
  LOG_LEVEL: 'info',
  TOTP_ENCRYPTION_KEY: TOTP_KEY,
} as NodeJS.ProcessEnv;

describe('environment configuration validation', () => {
  it('parses a valid configuration with defaults', () => {
    const env = parseEnv({ DATABASE_URL: validEnv.DATABASE_URL, TOTP_ENCRYPTION_KEY: TOTP_KEY });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(4000);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.TOTP_ENCRYPTION_KEY).toBe(TOTP_KEY);
  });

  it('fails fast when TOTP_ENCRYPTION_KEY is missing', () => {
    expect(() => parseEnv({ DATABASE_URL: validEnv.DATABASE_URL })).toThrow(/TOTP_ENCRYPTION_KEY/);
  });

  it('rejects a short TOTP_ENCRYPTION_KEY without echoing the value', () => {
    const shortKey = 'too-short-secret';
    let message = '';
    try {
      parseEnv({ ...validEnv, TOTP_ENCRYPTION_KEY: shortKey });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/TOTP_ENCRYPTION_KEY/);
    expect(message).not.toContain(shortKey);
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

  it('rejects phone length config where min is greater than max', () => {
    expect(() =>
      parseEnv({ ...validEnv, PHONE_MIN_LOCAL_DIGITS: '12', PHONE_MAX_LOCAL_DIGITS: '9' }),
    ).toThrow(/PHONE_MIN_LOCAL_DIGITS/);
  });
});
