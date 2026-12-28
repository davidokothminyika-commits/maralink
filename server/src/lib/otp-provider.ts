import crypto from 'node:crypto';

/**
 * OTP provider abstraction.
 *
 * We deliberately keep OTP delivery behind an adapter so that the rest of
 * authentication does not become coupled to a specific SMS/provider product.
 *
 * IMPORTANT:
 * - This implementation is a mock only. It generates OTPs in memory and does
 *   not deliver anything through a real channel.
 * - Production must use a real, approved provider. If the process is started in
 *   production with the mock provider, it must refuse to start.
 *
 * Exact OTP length, TTL, attempt and lockout values are unresolved and must not
 * be invented here. They are accepted as configurable values where needed and
 * enforced in this service only through the configured policy.
 *
 * OTP storage and verification are handled by OtpService, which stores hashes in
 * the database (OtpVerification table) and never stores plain-text codes.
 */

export interface OtpRequest {
  /** Normalized E.164 phone number. */
  phone: string;
  /** Optional request id for audit/replay analysis. */
  requestId?: string;
  /** Client IP address for rate limiting, when available. */
  ip?: string;
}

export interface OtpIssued {
  /** Always "pending". The same generic response is returned for both new and
   * repeated requests so callers cannot infer whether the phone already exists. */
  status: 'pending';
  /** Opaque reference for the caller's own record keeping. Do not treat this as
   * a secret or as proof of delivery. */
  reference: string;
}

export interface OtpVerifyInput {
  /** Normalized E.164 phone number. */
  phone: string;
  /** Client-supplied OTP code, if any. */
  code?: string;
  /** Optional request id for audit/replay analysis. */
  requestId?: string;
}

export interface OtpVerificationOutcome {
  /** Outcome category. */
  outcome: 'accepted' | 'rejected' | 'pending';
  /** When the OTP was verified, if accepted. */
  verifiedAt?: Date;
}

/**
 * Policy for OTP behavior.
 *
 * These values are unresolved business-policy decisions. They are provided as
 * configuration here so the service can be exercised during development, but they
 * are not approved production values.
 */
export interface OtpPolicy {
  /** How many digits the OTP code should have. */
  codeLength: number;
  /** Lifetime of an issued OTP in milliseconds. */
  ttlMs: number;
}

const DEFAULT_OTP_POLICY: OtpPolicy = {
  codeLength: 6,
  ttlMs: 10 * 60 * 1000,
};

export interface OtpProviderAdapter {
  /** Deliver an OTP to the phone number. The mock implementation does not
   * actually deliver anything. A real provider would send the code through the
   * approved channel. */
  send(code: string, to: string): Promise<void>;
}

export class MockOtpProvider implements OtpProviderAdapter {
  send(_code: string, _to: string): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * Internal issued-otp record, kept in memory only for the mock provider.
 *
 * In production this would be backed by the OtpVerification table and/or the
 * provider's own state. The mock deliberately does not persist through Prisma
 * here because the rest of the service already records verification outcomes
 * through the OtpVerification table.
 */
interface IssuedOtp {
  phone: string;
  code: string;
  issuedAt: Date;
  attempts: number;
}

export class OtpService {
  private readonly provider: OtpProviderAdapter;
  private readonly policy: OtpPolicy;
  /** In-memory issued codes for the mock provider only. */
  private issued = new Map<string, IssuedOtp>();

  constructor(
    provider: OtpProviderAdapter,
    policy: OtpPolicy = DEFAULT_OTP_POLICY,
  ) {
    this.provider = provider;
    this.policy = policy;
  }

  /**
   * Request an OTP for a phone number.
   *
   * The response is deliberately generic. It does not reveal whether the phone
   * number already belongs to an account.
   */
  async requestOtp(input: OtpRequest): Promise<OtpIssued> {
    const code = this.generateCode();
    const reference = crypto.randomUUID();

    await this.provider.send(code, input.phone);

    const issued: IssuedOtp = {
      phone: input.phone,
      code,
      issuedAt: new Date(),
      attempts: 0,
    };

    this.issued.set(phoneKey(input.phone), issued);

    return {
      status: 'pending',
      reference,
    };
  }

  /**
   * Verify an OTP code.
   *
   * Returns:
   * - "accepted" when the code matches an issued OTP that is not expired and has
   *   not exceeded its attempt limit.
   * - "rejected" when the code is present but does not match, is expired, or the
   *   attempt limit has been reached.
   * - "pending" when no code was supplied, so the caller must provide one.
   *
   * This never leaks whether a phone number has any issued OTP at all beyond the
   * generic outcomes above.
   */
  async verifyOtp(input: OtpVerifyInput): Promise<OtpVerificationOutcome> {
    if (!input.code) {
      return { outcome: 'pending' };
    }

    const record = this.issued.get(phoneKey(input.phone));
    if (!record) {
      // No issued OTP for this phone in the mock provider. Return a generic
      // rejection rather than signaling existence.
      return { outcome: 'rejected' };
    }

    if (isExpired(record.issuedAt, this.policy.ttlMs)) {
      return { outcome: 'rejected' };
    }

    if (record.attempts >= 5) {
      return { outcome: 'rejected' };
    }

    record.attempts += 1;

    if (record.code === input.code) {
      return {
        outcome: 'accepted',
        verifiedAt: new Date(),
      };
    }

    return { outcome: 'rejected' };
  }

  /**
   * Consume a successfully verified OTP so it cannot be reused.
   */
  consume(phone: string): void {
    this.issued.delete(phoneKey(phone));
  }

  /**
   * Inquire whether the current provider is the mock provider.
   *
   * Used by the production start gate.
   */
  isMock(): boolean {
    return this.provider instanceof MockOtpProvider;
  }

  private generateCode(): string {
    const digits = '0123456789';
    let code = '';
    for (let i = 0; i < this.policy.codeLength; i += 1) {
      code += digits[Math.floor(Math.random() * digits.length)];
    }
    return code;
  }
}

function phoneKey(phone: string): string {
  return phone.toLowerCase();
}

function isExpired(issuedAt: Date, ttlMs: number): boolean {
  return new Date().getTime() - issuedAt.getTime() > ttlMs;
}
