import { DEFAULT_KENYA_PHONE_LENGTH, type KenyanPhoneLengthConfig } from '@maralink/shared';

function readInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 20) return fallback;
  return n;
}

export function getPhoneConfig(): KenyanPhoneLengthConfig {
  const minLocalDigits = readInt('PHONE_MIN_LOCAL_DIGITS', DEFAULT_KENYA_PHONE_LENGTH.minLocalDigits);
  const maxLocalDigits = readInt('PHONE_MAX_LOCAL_DIGITS', DEFAULT_KENYA_PHONE_LENGTH.maxLocalDigits);
  if (minLocalDigits > maxLocalDigits) return { ...DEFAULT_KENYA_PHONE_LENGTH };
  return { minLocalDigits, maxLocalDigits };
}

export function getPublicPhoneConfig() {
  return {
    ...getPhoneConfig(),
    // M-Pesa stays fixed at 9 local digits by product rule.
    mpesaLocalDigits: 9,
    confirmAboveDigits: 9,
  };
}
