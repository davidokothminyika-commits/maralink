/**
 * Kenyan phone normalization helpers.
 *
 * Canonical stored/sent format is E.164: +254XXXXXXXXX (9 local digits after +254).
 * Accepted local digits start with 7 or 1 (mobile numbers) as used by the product flows.
 */

export const KENYA_DIAL_CODE = '+254';
export const KENYA_LOCAL_DIGITS = 9;

/** Strip everything except digits and a leading +. */
export function cleanPhoneInput(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Extract the Kenyan local digits (the 9 digits after country code) from common
 * input formats: 7XXXXXXXX, 07XXXXXXXX, 2547XXXXXXXX, +2547XXXXXXXX, with spaces/dashes.
 *
 * Also tolerates a doubled local zero (25407... / +25407...) by stripping the extra 0.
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

export function isValidKenyanLocalDigits(localDigits: string): boolean {
  return /^(?:7|1)\d{8}$/.test(localDigits);
}

export function normalizeKenyanPhone(raw: string): {
  e164: string | null;
  localDigits: string;
} {
  const localDigits = extractKenyanLocalDigits(raw);
  if (!isValidKenyanLocalDigits(localDigits)) {
    return { e164: null, localDigits };
  }
  return { e164: `${KENYA_DIAL_CODE}${localDigits}`, localDigits };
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
  const { e164, localDigits } = normalizeKenyanPhone(trimmed);
  if (e164) return localDigits;
  // Fallback: show digits without a leading 254/0 so the user can correct it.
  const digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('254')) return digits.slice(3);
  if (digits.startsWith('0')) return digits.slice(1);
  return digits;
}

export function formatKenyanPhoneDisplay(raw: string | null | undefined): string {
  if (!raw) return '';
  const { e164 } = normalizeKenyanPhone(raw);
  if (e164) return e164;
  return raw.trim();
}
