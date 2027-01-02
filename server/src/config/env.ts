import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

/** Load server/.env (package cwd) and root .env without printing values. */
export function loadDotEnv(): void {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().min(1).default('127.0.0.1'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine((value) => value.startsWith('postgresql://') || value.startsWith('postgres://'), {
      message: 'DATABASE_URL must be a PostgreSQL connection string',
    }),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Comma-separated list of browser origins allowed to call the API.
  CORS_ORIGINS: z.string().min(1).default('http://127.0.0.1:5173'),
  // Separate key used to encrypt TOTP secrets at rest. Required and must not
  // reuse AUTH_SECRET.
  TOTP_ENCRYPTION_KEY: z.string().min(32, 'TOTP_ENCRYPTION_KEY must be at least 32 characters'),
  DARAJA_CONSUMER_KEY: z.string().default(''),
  DARAJA_CONSUMER_SECRET: z.string().default(''),
  DARAJA_SHORTCODE: z.string().default(''),
  DARAJA_PASSKEY: z.string().default(''),
  DARAJA_CALLBACK_URL: z.string().default(''),
  DARAJA_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),
  TICKET_SIGNING_KEY: z.string().default(''),
  // Ed25519 PKCS8 private key (base64). Dev default is deterministic and NOT approved for production.
  MANIFEST_SIGNING_PRIVATE_KEY: z.string().default(''),
  OFFLINE_BOARDING_ENABLED: z.enum(['true', 'false']).default('false'),
  // S4: when on, a different person must approve changes they did not make.
  // When off (default), self-approval is allowed but requires reason and is audited.
  TWO_PERSON_APPROVAL: z.enum(['on', 'off']).default('off'),
  // Configurable Kenyan phone local-digit limits (after +254). Default 9-12.
  PHONE_MIN_LOCAL_DIGITS: z.coerce.number().int().min(7).max(15).default(9),
  PHONE_MAX_LOCAL_DIGITS: z.coerce.number().int().min(7).max(15).default(12),
  // Booking cutoff: passengers cannot book/hold/pay this many minutes before departure. Default 15.
  BOOKING_CUTOFF_MINUTES: z.coerce.number().int().min(0).max(1440).default(15),
  // Boarding scan stop: staff cannot scan tickets this many hours after departure. Default 2.
  BOARDING_SCAN_CUTOFF_HOURS: z.coerce.number().int().min(0).max(72).default(2),
});

const envSchemaChecked = envSchema.superRefine((v, ctx) => {
  if (v.PHONE_MIN_LOCAL_DIGITS > v.PHONE_MAX_LOCAL_DIGITS) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['PHONE_MIN_LOCAL_DIGITS'], message: 'PHONE_MIN_LOCAL_DIGITS must be <= PHONE_MAX_LOCAL_DIGITS' });
  }
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validate configuration at startup. Error messages name the invalid variables only;
 * values are never included so secrets cannot leak into logs.
 */
export function parseEnv(raw: NodeJS.ProcessEnv): Env {
  const result = envSchemaChecked.safeParse(raw);
  if (!result.success) {
    const variables = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${variables}`);
  }
  return result.data;
}

export function loadEnv(): Env {
  loadDotEnv();
  return parseEnv(process.env);
}

/** Derive a fixed 32-byte AES-256 key from the separate TOTP_ENCRYPTION_KEY value. */
export function deriveTotpEncryptionKey(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

/** Split the comma-separated CORS_ORIGINS value into a clean list of origins. */
export function parseCorsOrigins(value: string): string[] {
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function deriveTicketSigningKey(value: string): Buffer {
  if (value && value.length >= 32) return Buffer.from(value, 'utf8');
  return crypto
    .createHash('sha256')
    .update('dev-ticket-signing-key-do-not-use-in-production', 'utf8')
    .digest();
}

/** Dev-only fallback Ed25519 key (generated per process). NOT approved for production. */
let devManifestKey: crypto.KeyObject | null = null;

export function loadManifestSigningPrivateKey(value: string): crypto.KeyObject {
  if (value && value.trim()) {
    const buf = Buffer.from(value.trim(), 'base64');
    return crypto.createPrivateKey({ key: buf, format: 'der', type: 'pkcs8' });
  }
  if (!devManifestKey) devManifestKey = crypto.generateKeyPairSync('ed25519').privateKey;
  return devManifestKey;
}

export function manifestPublicKeyBase64(privateKey: crypto.KeyObject): string {
  const pub = crypto.createPublicKey(privateKey);
  return pub.export({ format: 'der', type: 'spki' }).toString('base64');
}
