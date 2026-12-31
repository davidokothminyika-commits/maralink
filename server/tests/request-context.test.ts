import { describe, expect, it } from 'vitest';
import { sanitizeRequestPath } from '../src/middleware/requestContext';

describe('sanitizeRequestPath', () => {
  it('redacts the unguessable callback secret segment from a real path', () => {
    expect(
      sanitizeRequestPath('/api/v1/payments/mpesa/callback/test-secret-value-abcdef0123456789'),
    ).toBe('/api/v1/payments/mpesa/callback/[redacted]');
  });

  it('redacts the route parameter placeholder as well', () => {
    expect(sanitizeRequestPath('/api/v1/payments/mpesa/callback/:callbackSecret')).toBe(
      '/api/v1/payments/mpesa/callback/[redacted]',
    );
  });

  it('leaves unrelated payment and API paths untouched', () => {
    expect(sanitizeRequestPath('/api/v1/payments/pay_123/status')).toBe(
      '/api/v1/payments/pay_123/status',
    );
    expect(sanitizeRequestPath('/api/v1/bookings?status=PENDING')).toBe(
      '/api/v1/bookings?status=PENDING',
    );
  });

  it('does not leave the secret anywhere in a serialized log entry', () => {
    const secret = 'super-secret-callback-value-9876543210';
    const loggedPath = sanitizeRequestPath(`/api/v1/payments/mpesa/callback/${secret}`);
    const entry = { method: 'POST', path: loggedPath, status: 200 };
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain(secret);
    expect(serialized).toContain('[redacted]');
  });
});
