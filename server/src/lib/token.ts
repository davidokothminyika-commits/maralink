import crypto from 'node:crypto';
import { SignJWT, jwtVerify, type JWTPayload } from 'jose';

export interface AccessTokenPayload extends Omit<JWTPayload, 'sub'> {
  sub: string;
  sid?: string;
  role: string;
  companyId?: string;
  officeId?: string;
  tripId?: string;
}

/**
 * Sign an access token using jose.
 *
 * This replaces the custom HMAC signer in Phase 2. Access tokens are signed
 * JWTs. They are short-lived; exact values are configuration decisions.
 */
export async function signAccessToken(
  payload: AccessTokenPayload,
  secret: Buffer,
  expiresIn: string,
): Promise<string> {
  return new SignJWT(payload as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

/**
 * Verify an access token and return the payload.
 *
 * Returns null for any bad token, expired token, or token signed with an
 * unexpected algorithm.
 */
export async function verifyAccessToken(
  token: string,
  secret: Buffer,
): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
    });
    return {
      sub: payload.sub as string,
      sid: payload.sid as string | undefined,
      role: payload.role as string,
      companyId: payload.companyId as string | undefined,
      officeId: payload.officeId as string | undefined,
      tripId: payload.tripId as string | undefined,
    } as AccessTokenPayload;
  } catch {
    return null;
  }
}

/**
 * Generate a cryptographically random refresh token value.
 *
 * Refresh tokens are high-value credentials. We store only their hash and
 * compare using constant-time comparison.
 */
export function generateRefreshTokenValue(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash a refresh token value for storage.
 */
export function hashRefreshToken(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Constant-time comparison for token hashes.
 */
export function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
