import crypto from 'node:crypto';
import { prisma } from './prisma';
import type { OtpVerificationOutcome } from './otp-provider';
import type { Prisma } from '@prisma/client';

/**
 * User account service.
 *
 * IMPORTANT:
 * - Account existence must not be leaked before the required verification step
 *   completes. This service does not expose whether a phone/email is already
 *   registered in a way that enables enumeration.
 * - Phone numbers are normalized to E.164 where possible. We store the normalized
 *   form and compare normalized forms. Malformed input is rejected with a stable
 *   validation error rather than a 404.
 */

export interface NormalizePhoneResult {
  normalized: string;
  /** Whether this looks like an E.164 phone number after normalization. */
  isE164: boolean;
}

/**
 * Attempt to normalize a phone string to E.164.
 *
 * We do simple normalization here: strip spaces/punctuation, ensure a leading
 * '+', and reject obviously empty input. This is intentionally conservative
 * rather than claiming full international phone validation.
 */
export function normalizePhone(raw: string): NormalizePhoneResult {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (cleaned.length === 0) {
    return { normalized: raw, isE164: false };
  }

  // If there's no leading '+', add the likely national prefix for Kenya (+254)
  // only when the number starts with a known local pattern. We avoid guessing for
  // arbitrary inputs.
  let normalized = cleaned;
  if (!normalized.startsWith('+') && normalized.startsWith('0')) {
    // Kenyan local format 07xx/01xx -> +254...
    normalized = '+254' + normalized.slice(1);
  } else if (!normalized.startsWith('+')) {
    // If it does not start with '+' and is not obviously Kenyan local, return as
    // provided but marked non-E164 so callers reject it where E164 is required.
    return { normalized: raw.trim(), isE164: false };
  }

  // Ensure digits only after the leading '+'
  const afterPlus = normalized.slice(1);
  if (!/^\d+$/.test(afterPlus)) {
    return { normalized: raw.trim(), isE164: false };
  }

  // Reasonable E164 length check: country code + subscriber number.
  if (afterPlus.length < 7 || afterPlus.length > 15) {
    return { normalized: raw.trim(), isE164: false };
  }

  return { normalized, isE164: true };
}

export interface LookupPhoneResult {
  /** Whether we treat the phone as usable for OTP (normalized E164). */
  usable: boolean;
  normalized?: string;
}

export function lookupPhone(raw: string): LookupPhoneResult {
  const { normalized, isE164 } = normalizePhone(raw);
  if (!isE164) {
    return { usable: false };
  }
  return { usable: true, normalized };
}

/**
 * Hash an OTP code for storage.
 */
export function hashOtpCode(code: string): string {
  return crypto.createHash('sha256').update(code).digest('hex');
}

/**
 * Create an inactive/active user record with a verified phone.
 *
 * This is called only after a valid OTP verification and does not reveal
 * whether the phone previously existed.
 */
export async function activateUserForPhone(phone: string): Promise<UserRecord> {
  const existing = await prisma.user.findUnique({
    where: { phone },
    select: { id: true },
  });

  if (existing) {
    // Already exists: activate if pending, otherwise leave it. Do not leak which
    // happened; the caller gets a successful activation regardless.
    await prisma.user.update({
      where: { id: existing.id },
      data: { status: 'ACTIVE', lastSignedInAt: new Date() },
    });

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: existing.id },
      select: userSelectFields,
    });

    return toUserRecord(user);
  }

  const user = await prisma.user.create({
    data: {
      phone,
      status: 'ACTIVE',
      lastSignedInAt: new Date(),
    },
    select: userSelectFields,
  });

  return toUserRecord(user);
}

export interface UserRecord {
  id: string;
  phone?: string;
  status: string;
  lastSignedInAt?: Date;
}

const userSelectFields: Prisma.UserSelect = {
  id: true,
  phone: true,
  status: true,
  lastSignedInAt: true,
};

function toUserRecord(
  user: Prisma.UserGetPayload<{ select: typeof userSelectFields }>,
): UserRecord {
  return {
    id: user.id,
    phone: user.phone ?? undefined,
    status: user.status,
    lastSignedInAt: user.lastSignedInAt ?? undefined,
  };
}

/**
 * Record OTP verification in the database.
 *
 * We store the hash of the code, not the code itself.
 */
export async function recordOtpVerification(params: {
  phone: string;
  codeHash: string;
  requestId?: string;
  outcome: OtpVerificationOutcome;
}): Promise<void> {
  if (params.outcome.outcome !== 'accepted') {
    return;
  }

  await prisma.otpVerification.create({
    data: {
      phone: params.phone,
      codeHash: params.codeHash,
      providerRef: params.requestId ?? undefined,
      used: true,
      expiresAt: new Date(),
      issuedAt: new Date(),
      verifiedAt: params.outcome.verifiedAt,
    },
  });
}
