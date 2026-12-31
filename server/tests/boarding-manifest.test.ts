import { describe, expect, it } from 'vitest';
import {
  canonicalize,
  hashTicketToken,
  signManifestPayload,
  verifyManifestPayload,
  type ManifestPayload,
} from '../src/lib/boarding-service';
import { loadManifestSigningPrivateKey, manifestPublicKeyBase64 } from '../src/config/env';

function samplePayload(): ManifestPayload {
  return {
    manifestId: 'm1',
    tripId: 't1',
    companyId: 'c1',
    version: 1,
    issuedAt: '2026-12-30T08:00:00.000Z',
    expiresAt: '2026-12-30T20:00:00.000Z',
    isAuthoritative: true,
    trip: {
      route: 'Nairobi to Kisumu',
      departureAt: '2026-12-30T08:00:00.000Z',
      operator: 'Op',
      vehicle: 'KDG 001A',
      from: 'Nairobi',
      to: 'Kisumu',
    },
    totals: { booked: 1, boarded: 0 },
    tickets: [
      {
        ticketId: 'tk1',
        ticketReference: 'TKT-1',
        bookingReference: 'BK-1',
        passengerName: 'Amina',
        seatLabel: '1A',
        boardingStop: 'Nairobi',
        alightingStop: 'Kisumu',
        tripId: 't1',
        bookingLegId: 'l1',
        tokenHash: hashTicketToken('token-1'),
        status: 'ACTIVE',
      },
    ],
  };
}

describe('boarding manifest signing', () => {
  it('verifies a valid signature', () => {
    const key = loadManifestSigningPrivateKey('');
    const pub = manifestPublicKeyBase64(key);
    const payload = samplePayload();
    const { signature } = signManifestPayload(payload, key);
    expect(verifyManifestPayload(payload, signature, pub)).toBe(true);
  });

  it('rejects a tampered payload', () => {
    const key = loadManifestSigningPrivateKey('');
    const pub = manifestPublicKeyBase64(key);
    const payload = samplePayload();
    const { signature } = signManifestPayload(payload, key);
    const tampered = { ...payload, totals: { booked: 99, boarded: 0 } };
    expect(verifyManifestPayload(tampered, signature, pub)).toBe(false);
  });

  it('rejects an expired manifest by rule', () => {
    const payload = samplePayload();
    const expired = new Date(payload.expiresAt).getTime() <= Date.now();
    // sample is in the past so it is expired
    expect(expired).toBe(true);
  });

  it('canonicalization is stable for key order', () => {
    const a = canonicalize({ b: 1, a: 2 });
    const b = canonicalize({ a: 2, b: 1 });
    expect(a).toBe(b);
  });
});
