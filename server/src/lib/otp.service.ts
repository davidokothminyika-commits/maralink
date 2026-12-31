import crypto from 'node:crypto';
import { prisma } from './prisma';
import type {
  OtpProviderAdapter,
  OtpPolicy,
  OtpRequest,
  OtpIssued,
  OtpVerifyInput,
  OtpVerificationOutcome,
} from './otp-provider';
import { MockOtpProvider } from './otp-provider';
import { getOtpLimits } from './otp-config';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';

/**
 * Database-backed OTP service.
 *
 * OTP codes are generated, hashed, and stored in the `otp_verifications` table.
 * Plain-text codes are never stored. Verification compares the submitted code's
 * hash with the stored hash and marks the record used on success.
 *
 * OTP request limits are enforced against the `otp_request_log`, `otp_cooldown`,
 * and per-code wrong-attempt counters in `otp_verifications`.
 *
 * The delivery side is handled by an OtpProviderAdapter (mock in development).
 */

export interface OtpServiceOptions {
  provider: OtpProviderAdapter;
  policy?: OtpPolicy;
}

export const devOtpStore = new Map<string, string>();

export function createOtpService(options: OtpServiceOptions) {
  const provider = options.provider;
  const policy = options.policy ?? { codeLength: 6, ttlMs: 10 * 60 * 1000 };

  return {
    async requestOtp(input: OtpRequest): Promise<OtpIssued> {
      const limits = await getOtpLimits();
      const now = new Date();
      const windowStartPhone = new Date(now.getTime() - limits.requestWindowMs);
      const windowStartIp = new Date(now.getTime() - limits.ipWindowMs);

      // Resend cooldown.
      const cooldown = await prisma.otpCooldown.findUnique({
        where: { phone: input.phone },
      });
      if (cooldown && cooldown.cooldownUntil > now) {
        throw new AppError(
          ERROR_CODES.TOO_MANY_REQUESTS,
          'OTP resend is on cooldown for this phone',
          429,
        );
      }

      // Per-phone request cap.
      const phoneRequests = await prisma.otpRequestLog.count({
        where: {
          phone: input.phone,
          createdAt: { gte: windowStartPhone },
        },
      });
      if (phoneRequests >= limits.maxRequestsPerPhone) {
        throw new AppError(
          ERROR_CODES.TOO_MANY_REQUESTS,
          'Too many OTP requests for this phone',
          429,
        );
      }

      // Per-IP request cap.
      const ip = input.ip ?? '0.0.0.0';
      const ipRequests = await prisma.otpRequestLog.count({
        where: {
          ip,
          createdAt: { gte: windowStartIp },
        },
      });
      if (ipRequests >= limits.maxRequestsPerIp) {
        throw new AppError(
          ERROR_CODES.TOO_MANY_REQUESTS,
          'Too many OTP requests from this IP',
          429,
        );
      }

      const code = generateCode(policy.codeLength);

      if (process.env.NODE_ENV !== 'production') {
        devOtpStore.set(input.phone, code);
      }
      const reference = crypto.randomUUID();
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');

      await provider.send(code, input.phone);

      await prisma.otpVerification.create({
        data: {
          phone: input.phone,
          codeHash,
          providerRef: input.requestId ?? undefined,
          used: false,
          expiresAt: new Date(Date.now() + policy.ttlMs),
          issuedAt: new Date(),
          wrongAttemptCount: 0,
          maxWrongAttempts: limits.maxWrongAttemptsPerCode,
        },
      });

      await prisma.otpRequestLog.create({
        data: {
          phone: input.phone,
          ip,
          requestId: input.requestId ?? reference,
          createdAt: now,
        },
      });

      // Set resend cooldown.
      await prisma.otpCooldown.upsert({
        where: { phone: input.phone },
        update: { cooldownUntil: new Date(now.getTime() + limits.resendCooldownMs) },
        create: {
          phone: input.phone,
          cooldownUntil: new Date(now.getTime() + limits.resendCooldownMs),
        },
      });

      return { status: 'pending', reference };
    },

    async verifyOtp(input: OtpVerifyInput): Promise<OtpVerificationOutcome> {
      if (!input.code) {
        return { outcome: 'pending' };
      }

      const codeHash = crypto.createHash('sha256').update(input.code).digest('hex');

      const record = await prisma.otpVerification.findFirst({
        where: {
          phone: input.phone,
          used: false,
          expiresAt: { gt: new Date() },
        },
        orderBy: { issuedAt: 'desc' },
      });

      if (!record) {
        return { outcome: 'rejected' };
      }

      if (record.codeHash !== codeHash) {
        await prisma.otpVerification.update({
          where: { id: record.id },
          data: { wrongAttemptCount: { increment: 1 } },
        });
        return { outcome: 'rejected' };
      }

      if (record.wrongAttemptCount >= record.maxWrongAttempts) {
        await prisma.otpVerification.update({
          where: { id: record.id },
          data: { used: true },
        });
        return { outcome: 'rejected' };
      }

      await prisma.otpVerification.update({
        where: { id: record.id },
        data: {
          used: true,
          verifiedAt: new Date(),
        },
      });

      return { outcome: 'accepted', verifiedAt: new Date() };
    },

    isMock(): boolean {
      return provider instanceof MockOtpProvider;
    },
  };
}

function generateCode(length: number): string {
  const digits = '0123456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += digits[Math.floor(Math.random() * digits.length)];
  }
  return code;
}
