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
  cleanPhoneInput,
  extractKenyanLocalDigits,
  isValidKenyanLocalDigits,
  normalizeKenyanPhone,
  toKenyanPhoneInputValue,
  formatKenyanPhoneDisplay,
} from './phone';
