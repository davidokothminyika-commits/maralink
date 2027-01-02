/**
 * Kenyan phone normalization helpers.
 *
 * Canonical stored/sent format is E.164: +254 followed by local digits.
 * Accepted local digits start with 7 or 1 (mobile numbers).
 * Digit-length limits are shared by client and server (default 9-12 after +254).
 */

export const KENYA_DIAL_CODE = '+254';
/** Default/legacy local digit count (M-Pesa). */
export const KENYA_LOCAL_DIGITS = 9;
export const KENYA_PHONE_MIN_LOCAL_DIGITS = 9;
export const KENYA_PHONE_MAX_LOCAL_DIGITS = 12;
export const KENYA_PHONE_CONFIRM_ABOVE_DIGITS = 9;

export interface KenyanPhoneLengthConfig {
  minLocalDigits: number;
  maxLocalDigits: number;
}

export const DEFAULT_KENYA_PHONE_LENGTH: KenyanPhoneLengthConfig = {
  minLocalDigits: KENYA_PHONE_MIN_LOCAL_DIGITS,
  maxLocalDigits: KENYA_PHONE_MAX_LOCAL_DIGITS,
};

/** Strip everything except digits and a leading +. */
export function cleanPhoneInput(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Extract Kenyan local digits from common input formats:
 * 7..., 07..., 2547..., +2547..., with spaces/dashes.
 * Does not silently truncate; callers validate length.
 */
export function extractKenyanLocalDigits(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';

  // Remove country code if present (with or without + already stripped).
  if (digits.startsWith('254')) {
    digits = digits.slice(3);
  }

  // Remove a single local trunk zero (07..., 01...).
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  // If someone pasted 25407... we may still have a leading 0 after stripping 254.
  if (digits.startsWith('0')) {
    digits = digits.replace(/^0+/, '');
  }

  return digits;
}

export function isValidKenyanLocalDigits(
  localDigits: string,
  config: KenyanPhoneLengthConfig = DEFAULT_KENYA_PHONE_LENGTH,
): boolean {
  const min = config.minLocalDigits;
  const max = config.maxLocalDigits;
  if (!/^\d+$/.test(localDigits)) return false;
  if (localDigits.length < min || localDigits.length > max) return false;
  return /^(?:7|1)/.test(localDigits);
}

export function normalizeKenyanPhone(
  raw: string,
  config: KenyanPhoneLengthConfig = DEFAULT_KENYA_PHONE_LENGTH,
): {
  e164: string | null;
  localDigits: string;
} {
  const localDigits = extractKenyanLocalDigits(raw);
  if (!isValidKenyanLocalDigits(localDigits, config)) {
    return { e164: null, localDigits };
  }
  return { e164: `${KENYA_DIAL_CODE}${localDigits}`, localDigits };
}

export type KenyanPhoneValidationReason = 'empty' | 'invalid_prefix' | 'too_short' | 'too_long' | null;

export function getKenyanPhoneValidationReason(
  raw: string,
  config: KenyanPhoneLengthConfig = DEFAULT_KENYA_PHONE_LENGTH,
): KenyanPhoneValidationReason {
  const localDigits = extractKenyanLocalDigits(raw);
  if (!localDigits) return 'empty';
  if (!/^\d+$/.test(localDigits)) return 'invalid_prefix';
  if (!/^(?:7|1)/.test(localDigits)) return 'invalid_prefix';
  if (localDigits.length < config.minLocalDigits) return 'too_short';
  if (localDigits.length > config.maxLocalDigits) return 'too_long';
  return null;
}

export function needsKenyanPhoneConfirmation(
  localDigits: string,
  confirmAboveDigits: number = KENYA_PHONE_CONFIRM_ABOVE_DIGITS,
): boolean {
  return /^(?:7|1)\d+$/.test(localDigits) && localDigits.length > confirmAboveDigits;
}

/** Format local digits for human confirmation (e.g. 712 345 678 or 712 345 678 901). */
export function formatKenyanLocalDigitsForDisplay(localDigits: string): string {
  const d = localDigits.replace(/\D/g, '');
  if (!d) return '';
  // group as 3-3-3-... (readable, stable)
  return d.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

export function formatKenyanPhoneForDisplay(raw: string | null | undefined): string {
  if (!raw) return '';
  const { e164, localDigits } = normalizeKenyanPhone(raw);
  if (e164) return `${KENYA_DIAL_CODE} ${formatKenyanLocalDigitsForDisplay(localDigits)}`;
  const local = extractKenyanLocalDigits(raw);
  if (local) return `${KENYA_DIAL_CODE} ${formatKenyanLocalDigitsForDisplay(local)}`;
  return raw.trim();
}

/**
 * Format a stored/entered phone for display in the fixed-prefix input.
 * Returns the local digits when the number is a Kenyan +254 number; otherwise
 * returns the original string trimmed (so non-standard existing values are still visible).
 */
export function toKenyanPhoneInputValue(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const localDigits = extractKenyanLocalDigits(trimmed);
  if (localDigits) return localDigits;
  return trimmed.replace(/\D/g, '');
}

export function formatKenyanPhoneDisplay(raw: string | null | undefined): string {
  if (!raw) return '';
  const { e164 } = normalizeKenyanPhone(raw);
  if (e164) return e164;
  return raw.trim();
}
