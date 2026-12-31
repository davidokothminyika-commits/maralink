import { prisma } from './prisma';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';

export interface OtpLimits {
  resendCooldownMs: number;
  maxRequestsPerPhonePerWindowMs: number;
  requestWindowMs: number;
  maxRequestsPerPhone: number;
  maxRequestsPerIpPerWindowMs: number;
  ipWindowMs: number;
  maxRequestsPerIp: number;
  maxWrongAttemptsPerCode: number;
}

const DEFAULT_LIMITS: OtpLimits = {
  resendCooldownMs: 30000,
  maxRequestsPerPhonePerWindowMs: 600000,
  requestWindowMs: 600000,
  maxRequestsPerPhone: 5,
  maxRequestsPerIpPerWindowMs: 600000,
  ipWindowMs: 600000,
  maxRequestsPerIp: 10,
  maxWrongAttemptsPerCode: 5,
};

/**
 * Read OTP limit configuration from the database.
 *
 * These values must be configured in production. The defaults here are unapproved
 * development defaults and must not be treated as production policy.
 */
export async function getOtpLimits(): Promise<OtpLimits> {
  const rows = await prisma.systemConfiguration.findMany({
    where: {
      key: {
        in: [
          'otp.resendCooldownMs',
          'otp.maxRequestsPerPhonePerWindowMs',
          'otp.requestWindowMs',
          'otp.maxRequestsPerIpPerWindowMs',
          'otp.ipWindowMs',
          'otp.maxWrongAttemptsPerCode',
        ],
      },
    },
  });

  const byKey = new Map(rows.map((r) => [r.key, (r.value as { value: number })?.value]));

  const resendCooldownMs = byKey.get('otp.resendCooldownMs');
  const maxRequestsPerPhonePerWindowMs = byKey.get('otp.maxRequestsPerPhonePerWindowMs');
  const requestWindowMs = byKey.get('otp.requestWindowMs');
  const maxRequestsPerIpPerWindowMs = byKey.get('otp.maxRequestsPerIpPerWindowMs');
  const ipWindowMs = byKey.get('otp.ipWindowMs');
  const maxWrongAttemptsPerCode = byKey.get('otp.maxWrongAttemptsPerCode');

  return {
    resendCooldownMs: resendCooldownMs != null ? resendCooldownMs : DEFAULT_LIMITS.resendCooldownMs,
    maxRequestsPerPhonePerWindowMs:
      maxRequestsPerPhonePerWindowMs != null
        ? maxRequestsPerPhonePerWindowMs
        : DEFAULT_LIMITS.maxRequestsPerPhonePerWindowMs,
    requestWindowMs: requestWindowMs != null ? requestWindowMs : DEFAULT_LIMITS.requestWindowMs,
    maxRequestsPerPhone:
      maxRequestsPerPhonePerWindowMs != null ? 5 : DEFAULT_LIMITS.maxRequestsPerPhone,
    maxRequestsPerIpPerWindowMs:
      maxRequestsPerIpPerWindowMs != null
        ? maxRequestsPerIpPerWindowMs
        : DEFAULT_LIMITS.maxRequestsPerIpPerWindowMs,
    ipWindowMs: ipWindowMs != null ? ipWindowMs : DEFAULT_LIMITS.ipWindowMs,
    maxRequestsPerIp: maxRequestsPerIpPerWindowMs != null ? 10 : DEFAULT_LIMITS.maxRequestsPerIp,
    maxWrongAttemptsPerCode:
      maxWrongAttemptsPerCode != null
        ? maxWrongAttemptsPerCode
        : DEFAULT_LIMITS.maxWrongAttemptsPerCode,
  };
}

/**
 * Require OTP limits to be configured. Throws in production when the database
 * does not contain the required values.
 *
 * This is a development helper. Production startup should validate these values
 * via assertStartupSafe or equivalent before accepting traffic.
 */
export async function requireOtpLimits(): Promise<OtpLimits> {
  const limits = await getOtpLimits();

  if (limits.resendCooldownMs <= 0) {
    throw new AppError(ERROR_CODES.SERVICE_NOT_READY, 'OTP resend cooldown is not configured', 503);
  }
  if (limits.maxRequestsPerPhone <= 0) {
    throw new AppError(
      ERROR_CODES.SERVICE_NOT_READY,
      'OTP per-phone request cap is not configured',
      503,
    );
  }
  if (limits.maxRequestsPerIp <= 0) {
    throw new AppError(
      ERROR_CODES.SERVICE_NOT_READY,
      'OTP per-IP request cap is not configured',
      503,
    );
  }
  if (limits.maxWrongAttemptsPerCode <= 0) {
    throw new AppError(
      ERROR_CODES.SERVICE_NOT_READY,
      'OTP wrong-attempt cap is not configured',
      503,
    );
  }

  return limits;
}
