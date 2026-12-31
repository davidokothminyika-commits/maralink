export type ManifestPayload = {
  manifestId: string;
  tripId: string;
  companyId: string;
  version: number;
  issuedAt: string;
  expiresAt: string;
  isAuthoritative: boolean;
  trip: {
    route: string;
    departureAt: string;
    operator: string;
    vehicle: string;
    from: string;
    to: string;
  };
  totals: { booked: number; boarded: number };
  tickets: Array<{
    ticketId: string;
    ticketReference: string;
    bookingReference: string;
    passengerName: string;
    seatLabel: string;
    boardingStop: string;
    alightingStop: string;
    tripId: string;
    bookingLegId: string;
    tokenHash: string;
    status: string;
  }>;
};

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k])).join(',') + '}';
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function verifyManifestSignature(
  payload: ManifestPayload,
  signatureB64: string,
  publicKeyB64: string,
): Promise<boolean> {
  try {
    const canonical = canonicalize(payload);
    const data = new TextEncoder().encode(canonical) as Uint8Array<ArrayBuffer>;
    const pub = await crypto.subtle.importKey(
      'spki',
      b64ToBytes(publicKeyB64) as BufferSource,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      pub,
      b64ToBytes(signatureB64) as BufferSource,
      data as BufferSource,
    );
  } catch {
    return false;
  }
}

export function isManifestExpired(payload: ManifestPayload, now = new Date()): boolean {
  const exp = new Date(payload.expiresAt);
  return Number.isNaN(exp.getTime()) || exp <= now;
}
