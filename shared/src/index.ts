export { API_VERSION, API_BASE_PATH } from './api';
export type { ApiSuccess, ApiErrorBody } from './api';
export { ERROR_CODES } from './errors';
export type { ErrorCode } from './errors';
export { SUPPORTED_LOCALES, DEFAULT_LOCALE, isSupportedLocale } from './locales';
export type { Locale } from './locales';
export { healthResponseSchema, readinessResponseSchema, healthQuerySchema } from './health';
export type { HealthResponse, ReadinessResponse } from './health';
export {
  KENYA_DIAL_CODE,
  KENYA_LOCAL_DIGITS,
  KENYA_PHONE_MIN_LOCAL_DIGITS,
  KENYA_PHONE_MAX_LOCAL_DIGITS,
  KENYA_PHONE_CONFIRM_ABOVE_DIGITS,
  DEFAULT_KENYA_PHONE_LENGTH,
  cleanPhoneInput,
  extractKenyanLocalDigits,
  isValidKenyanLocalDigits,
  normalizeKenyanPhone,
  getKenyanPhoneValidationReason,
  needsKenyanPhoneConfirmation,
  formatKenyanLocalDigitsForDisplay,
  formatKenyanPhoneForDisplay,
  toKenyanPhoneInputValue,
  formatKenyanPhoneDisplay,
} from './phone';
export type { KenyanPhoneLengthConfig, KenyanPhoneValidationReason } from './phone';
