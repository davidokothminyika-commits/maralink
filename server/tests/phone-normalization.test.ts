import { describe, expect, it } from 'vitest';
import { normalizeKenyanPhone, toKenyanPhoneInputValue } from '@maralink/shared';
import { lookupPhone, normalizePhone } from '../src/lib/user.service';

describe('Kenyan phone normalization', () => {
  it('normalizes local 07 numbers to +254 format', () => {
    expect(normalizeKenyanPhone('0712345678')).toEqual({
      e164: '+254712345678',
      localDigits: '712345678',
    });
  });

  it('normalizes local 01 numbers to +254 format', () => {
    expect(normalizeKenyanPhone('0112345678')).toEqual({
      e164: '+254112345678',
      localDigits: '112345678',
    });
  });

  it('normalizes 254-prefixed numbers without plus', () => {
    expect(normalizeKenyanPhone('254712345678')).toEqual({
      e164: '+254712345678',
      localDigits: '712345678',
    });
  });

  it('normalizes +254 numbers', () => {
    expect(normalizeKenyanPhone('+254712345678')).toEqual({
      e164: '+254712345678',
      localDigits: '712345678',
    });
  });

  it('ignores spaces and dashes', () => {
    expect(normalizeKenyanPhone('+254 712-345-678')).toEqual({
      e164: '+254712345678',
      localDigits: '712345678',
    });
    expect(normalizeKenyanPhone('07 1234 5678')).toEqual({
      e164: '+254712345678',
      localDigits: '712345678',
    });
  });

  it('normalizes pasted numbers with a doubled local zero', () => {
    expect(normalizeKenyanPhone('+2540712345678').e164).toBe('+254712345678');
    expect(normalizeKenyanPhone('2540712345678').e164).toBe('+254712345678');
  });

  it('rejects invalid Kenyan numbers', () => {
    expect(normalizeKenyanPhone('')).toEqual({ e164: null, localDigits: '' });
    expect(normalizeKenyanPhone('12345').e164).toBeNull();
    expect(normalizeKenyanPhone('07912').e164).toBeNull();
    expect(normalizeKenyanPhone('+254612345678').e164).toBeNull();
    expect(normalizeKenyanPhone('abcd').e164).toBeNull();
  });

  it('extracts local digits for prefilling +254 numbers', () => {
    expect(toKenyanPhoneInputValue('+254712345678')).toBe('712345678');
    expect(toKenyanPhoneInputValue('+254112345678')).toBe('112345678');
    expect(toKenyanPhoneInputValue('0712345678')).toBe('712345678');
    expect(toKenyanPhoneInputValue(null)).toBe('');
  });
});

describe('server phone lookup normalization', () => {
  it('accepts supported Kenyan formats and stores +254', () => {
    const cases = ['0712345678', '0112345678', '254712345678', '+254712345678', '+254 712 345 678'];
    for (const input of cases) {
      const result = lookupPhone(input);
      expect(result.usable).toBe(true);
      expect(result.normalized?.startsWith('+254')).toBe(true);
    }
  });

  it('normalizePhone returns canonical +254 for Kenyan inputs', () => {
    expect(normalizePhone('0712345678')).toEqual({ normalized: '+254712345678', isE164: true });
    expect(normalizePhone('254112345678')).toEqual({ normalized: '+254112345678', isE164: true });
    expect(normalizePhone('+254712345678')).toEqual({ normalized: '+254712345678', isE164: true });
  });

  it('rejects invalid numbers', () => {
    expect(lookupPhone('123').usable).toBe(false);
    expect(lookupPhone('not-a-phone').usable).toBe(false);
    expect(normalizePhone('+254612345678').isE164).toBe(false);
  });
});
