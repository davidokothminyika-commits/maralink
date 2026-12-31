import crypto from 'node:crypto';
import { TOTP, Secret } from 'otpauth';
import QRCode from 'qrcode';

const RECOVERY_CODE_COUNT = 10;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const TOTP_WINDOW = 1;

export function deriveEncryptionKey(authSecret: Buffer): Buffer {
  return crypto.createHash('sha256').update(authSecret).digest();
}

export function encryptSecret(plain: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ct]).toString('base64');
}

export function decryptSecret(enc: string, key: Buffer): string {
  const buf = Buffer.from(enc, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ct = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

/**
 * Decrypt with the current key, or fall back to legacy keys so existing
 * enrolments keep working after a key change. Callers should re-encrypt with
 * the current key when `usedLegacyKey` is true.
 */
export function decryptSecretWithFallback(
  enc: string,
  key: Buffer,
  legacyKeys: Buffer[],
): { plain: string; usedLegacyKey: boolean } {
  try {
    return { plain: decryptSecret(enc, key), usedLegacyKey: false };
  } catch (error) {
    for (const legacyKey of legacyKeys) {
      try {
        return { plain: decryptSecret(enc, legacyKey), usedLegacyKey: true };
      } catch {
        // Try the next legacy key.
      }
    }
    throw error;
  }
}

export function generateTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

export function buildTotpUri(secret: string, account: string, issuer = 'Maralink'): string {
  const totp = new TOTP({
    issuer,
    label: account,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  });
  return totp.toString();
}

export async function buildQrDataUrl(uri: string): Promise<string> {
  return QRCode.toDataURL(uri);
}

export function verifyTotpCode(secret: string, code: string): boolean {
  const totp = new TOTP({
    issuer: 'Maralink',
    label: 'admin',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  });
  const delta = totp.validate({ token: code, window: TOTP_WINDOW });
  return delta !== null;
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i += 1) {
    codes.push(
      crypto
        .randomBytes(5)
        .toString('hex')
        .toUpperCase()
        .match(/.{1,4}/g)!
        .join('-'),
    );
  }
  return codes;
}

export function hashRecoveryCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

export function consumeRecoveryCode(hashes: string[], code: string): number {
  const h = hashRecoveryCode(code);
  return hashes.indexOf(h);
}

export const TOTP_LIMITS = { MAX_FAILED_ATTEMPTS, LOCK_MINUTES };

export function isLocked(lockedUntil: Date | null): boolean {
  return !!lockedUntil && lockedUntil.getTime() > Date.now();
}
