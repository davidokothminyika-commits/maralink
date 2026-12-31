import crypto from 'node:crypto';
import type pino from 'pino';
import { logger as defaultLogger } from './logger';

export interface InitiatePaymentInput {
  amount: string;
  currency: string;
  phone: string;
  callbackUrl: string;
  reference: string;
}

export interface InitiatePaymentResult {
  provider: 'MOCK' | 'MPESA_DARAJA';
  merchantRequestId: string;
  checkoutRequestId: string;
  responseCode: string;
  responseDescription: string;
}

export interface QueryStatusResult {
  resultCode: string;
  resultDesc: string;
  mpesaReceiptNumber?: string;
  amount?: string;
  phone?: string;
  /** True when the provider could not determine the status (for example the
   * STK push is still processing and the status query found no transaction).
   * An indeterminate result must not be treated as a failure. */
  indeterminate?: boolean;
}

export interface PaymentProviderAdapter {
  readonly name: 'MOCK' | 'MPESA_DARAJA';
  initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  queryStatus(checkoutRequestId: string): Promise<QueryStatusResult>;
}

// In-memory overrides for the mock provider, used by tests.
const mockOverrides = new Map<string, QueryStatusResult>();

/** Daraja status-query codes that mean the STK transaction is still in flight.
 * Live sandbox testing returns HTTP 200 with ResultCode 4999 and
 * ResultDesc "The transaction is still under processing" before a terminal
 * code (0 success, 1032 cancelled, 1037 timeout, ...). These are interim
 * states, not failures. */
const PROCESSING_RESULT_CODES = new Set(['4999']);
const PROCESSING_DESCRIPTION = /still under processing|transaction is still processing/i;

function providerResultCode(obj: Record<string, unknown>): string | undefined {
  const raw = obj.ResultCode ?? obj.ResponseCode;
  return raw === undefined || raw === null ? undefined : String(raw);
}

/** True when a Daraja result body reports an in-flight (non-terminal) state. */
function isProcessingResult(obj: Record<string, unknown>): boolean {
  const code = providerResultCode(obj);
  if (code && PROCESSING_RESULT_CODES.has(code)) return true;
  const description =
    typeof obj.ResultDesc === 'string'
      ? obj.ResultDesc
      : typeof obj.ResponseDescription === 'string'
        ? obj.ResponseDescription
        : '';
  return PROCESSING_DESCRIPTION.test(description);
}

/** Extract a safe error code/message from a Safaricom *error* response body.
 * Handles the shapes used by the Daraja endpoints:
 * - oauth: { error, error_description }
 * - generic Daraja error envelope: { requestId, errorCode, errorMessage }
 * - STK push: { ResponseCode, ResponseDescription }
 * - status query: { ResultCode, ResultDesc }
 * Successful responses (result code "0") and interim processing codes (4999)
 * are not errors and return no error info. Only provider error codes/messages
 * are extracted; request bodies, credentials and phone numbers are never read. */
function extractSafaricomError(data: unknown): { errorCode?: string; errorMessage?: string } {
  if (!data || typeof data !== 'object') return {};
  const obj = data as Record<string, unknown>;

  if (typeof obj.error === 'string') {
    const errorMessage =
      typeof obj.error_description === 'string' ? obj.error_description : undefined;
    return { errorCode: obj.error, ...(errorMessage ? { errorMessage } : {}) };
  }

  if (typeof obj.errorCode === 'string' || typeof obj.errorMessage === 'string') {
    return {
      ...(typeof obj.errorCode === 'string' ? { errorCode: obj.errorCode } : {}),
      ...(typeof obj.errorMessage === 'string' ? { errorMessage: obj.errorMessage } : {}),
    };
  }

  if (obj.ResponseCode !== undefined || obj.ResultCode !== undefined) {
    const code = providerResultCode(obj) ?? '';
    if (code === '0' || isProcessingResult(obj)) return {};
    const errorMessage =
      typeof obj.ResponseDescription === 'string'
        ? obj.ResponseDescription
        : typeof obj.ResultDesc === 'string'
          ? obj.ResultDesc
          : undefined;
    return { errorCode: code, ...(errorMessage ? { errorMessage } : {}) };
  }

  return {};
}

/** Parse a JSON response body, returning null when the body is not JSON. */
async function parseJsonBody(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function setMockPaymentResult(checkoutRequestId: string, result: QueryStatusResult): void {
  mockOverrides.set(checkoutRequestId, result);
}

export function clearMockPaymentResults(): void {
  mockOverrides.clear();
}

export class MockPaymentProvider implements PaymentProviderAdapter {
  readonly name = 'MOCK' as const;

  async initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    const checkoutRequestId = `mock-checkout-${crypto.randomUUID()}`;
    const merchantRequestId = `mock-merchant-${crypto.randomUUID()}`;
    mockOverrides.set(checkoutRequestId, {
      resultCode: '0',
      resultDesc: 'The service request is processed successfully.',
      mpesaReceiptNumber: `MOCK${Date.now()}`,
      amount: input.amount,
      phone: input.phone,
    });
    return {
      provider: 'MOCK',
      merchantRequestId,
      checkoutRequestId,
      responseCode: '0',
      responseDescription: 'Success. Request accepted for processing',
    };
  }

  async queryStatus(checkoutRequestId: string): Promise<QueryStatusResult> {
    const override = mockOverrides.get(checkoutRequestId);
    if (override) return override;
    return {
      resultCode: '0',
      resultDesc: 'The service request is processed successfully.',
      mpesaReceiptNumber: `MOCK${Date.now()}`,
    };
  }
}

export interface DarajaProviderConfig {
  consumerKey: string;
  consumerSecret: string;
  shortcode: string;
  passkey: string;
  callbackUrl: string;
  environment: 'sandbox' | 'production';
  /** Logger used for Safaricom exchange logging. Defaults to the shared
   * server logger. Never log secrets; only safe metadata is logged. */
  logger?: pino.Logger;
}

export class DarajaPaymentProvider implements PaymentProviderAdapter {
  readonly name = 'MPESA_DARAJA' as const;
  private consumerKey: string;
  private consumerSecret: string;
  private shortcode: string;
  private passkey: string;
  private callbackUrl: string;
  private environment: 'sandbox' | 'production';
  private logger: pino.Logger;
  /** Cached OAuth access token with its absolute expiry time (ms epoch). */
  private cachedToken: { value: string; expiresAt: number } | null = null;
  /** Single in-flight token request so concurrent callers share one fetch. */
  private tokenInflight: Promise<string> | null = null;
  /** Refresh the token this many milliseconds before its stated expiry. */
  private static readonly TOKEN_EXPIRY_MARGIN_MS = 60_000;

  constructor(config: DarajaProviderConfig) {
    this.consumerKey = config.consumerKey;
    this.consumerSecret = config.consumerSecret;
    this.shortcode = config.shortcode;
    this.passkey = config.passkey;
    this.callbackUrl = config.callbackUrl;
    this.environment = config.environment;
    this.logger = config.logger ?? defaultLogger;
  }

  private baseUrl(): string {
    return this.environment === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';
  }

  /** Convert a stored E.164 / local Kenyan number to the digits-only MSISDN
   * Daraja requires for PartyA and PhoneNumber: `+254700000000` and
   * `0700000000` both become `254700000000`. A leading '+' is rejected by
   * Daraja with HTTP 400 / errorCode 400.002.02 "Invalid PhoneNumber". */
  private toDarajaMsisdn(phone: string): string {
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('0') && digits.length === 10) return `254${digits.slice(1)}`;
    return digits;
  }

  /** Log a Safaricom exchange using only safe metadata: the step, the HTTP
   * status (when known) and, for error responses, the error code and message.
   * Never log credentials, tokens, passwords, phone numbers or request bodies. */
  private logSafaricomExchange(step: string, res: Response | null, data: unknown): void {
    const entry: Record<string, unknown> = { step };
    if (res) entry.httpStatus = res.status;
    const err = extractSafaricomError(data);
    if (err.errorCode !== undefined) entry.errorCode = err.errorCode;
    if (err.errorMessage !== undefined) entry.errorMessage = err.errorMessage;
    this.logger.info(entry, `Safaricom ${step} response`);
  }

  /** Log a transport-level failure where no Safaricom response was received.
   * Only safe, non-secret error metadata (error name / low-level cause code)
   * is recorded; the raw error message is not logged because fetch errors can
   * embed the request URL. */
  private logSafaricomNetworkError(step: string, error: unknown): void {
    const err = error as { name?: unknown; cause?: unknown } | null | undefined;
    const entry: Record<string, unknown> = { step, networkError: true };
    if (typeof err?.name === 'string') entry.errorName = err.name;
    const causeCode =
      err?.cause && typeof err.cause === 'object'
        ? (err.cause as { code?: unknown }).code
        : undefined;
    if (typeof causeCode === 'string') entry.errorCode = causeCode;
    this.logger.warn(entry, `Safaricom ${step} network error`);
  }

  /** Return a valid access token, reusing the cached token until it is close
   * to expiry and coalescing concurrent requests into one OAuth call. */
  private async accessToken(): Promise<string> {
    const now = Date.now();
    if (
      this.cachedToken &&
      this.cachedToken.expiresAt - DarajaPaymentProvider.TOKEN_EXPIRY_MARGIN_MS > now
    ) {
      return this.cachedToken.value;
    }
    if (this.tokenInflight) return this.tokenInflight;

    this.tokenInflight = this.requestAccessToken()
      .then((token) => {
        this.cachedToken = token;
        return token.value;
      })
      .finally(() => {
        this.tokenInflight = null;
      });
    return this.tokenInflight;
  }

  private async requestAccessToken(): Promise<{ value: string; expiresAt: number }> {
    const auth = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
        headers: { Authorization: `Basic ${auth}` },
      });
    } catch (error) {
      this.logSafaricomNetworkError('oauth-token', error);
      throw new Error('Daraja auth failed');
    }
    const data = await parseJsonBody(res);
    this.logSafaricomExchange('oauth-token', res, data);
    if (!res.ok) throw new Error('Daraja auth failed');
    const parsed = (data ?? {}) as { access_token?: string; expires_in?: string | number };
    if (!parsed.access_token) {
      this.logger.warn(
        { step: 'oauth-token', httpStatus: res.status, errorCode: 'missing_access_token' },
        'Safaricom oauth-token response did not include an access token',
      );
      throw new Error('Daraja auth failed');
    }
    // Daraja returns expires_in in seconds (often as a string). Default to the
    // documented 1-hour lifetime when absent or unparseable.
    const expiresInSeconds = Number(parsed.expires_in);
    const ttlMs =
      Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
        ? expiresInSeconds * 1000
        : 3_600_000;
    return { value: parsed.access_token, expiresAt: Date.now() + ttlMs };
  }

  async initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    const token = await this.accessToken();
    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const password = Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
    const msisdn = this.toDarajaMsisdn(input.phone);
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl()}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: this.shortcode,
          Password: password,
          Timestamp: timestamp,
          TransactionType: 'CustomerPayBillOnline',
          Amount: Number(input.amount),
          PartyA: msisdn,
          PartyB: this.shortcode,
          PhoneNumber: msisdn,
          CallBackURL: input.callbackUrl,
          AccountReference: input.reference,
          TransactionDesc: 'Maralink booking payment',
        }),
      });
    } catch (error) {
      this.logSafaricomNetworkError('stk-push', error);
      throw new Error('Daraja STK push request failed');
    }
    const data = await parseJsonBody(res);
    this.logSafaricomExchange('stk-push', res, data);
    if (!res.ok) throw new Error('Daraja STK push request failed');
    if (!data || typeof data !== 'object') throw new Error('Daraja STK push returned no result');
    const parsed = data as {
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      ResponseCode?: string;
      ResponseDescription?: string;
    };
    if (parsed.ResponseCode && parsed.ResponseCode !== '0') {
      throw new Error('Daraja STK push request failed');
    }
    if (!parsed.CheckoutRequestID) {
      this.logger.warn(
        { step: 'stk-push', httpStatus: res.status, errorCode: 'missing_checkout_request_id' },
        'Safaricom stk-push response did not include a CheckoutRequestID',
      );
      throw new Error('Daraja STK push returned no checkout request id');
    }
    return {
      provider: 'MPESA_DARAJA',
      merchantRequestId: parsed.MerchantRequestID ?? '',
      checkoutRequestId: parsed.CheckoutRequestID,
      responseCode: parsed.ResponseCode ?? '0',
      responseDescription: parsed.ResponseDescription ?? 'Success',
    };
  }

  async queryStatus(checkoutRequestId: string): Promise<QueryStatusResult> {
    let token: string;
    try {
      token = await this.accessToken();
    } catch {
      // Auth/transport failure while obtaining the token: the status is
      // undetermined, not failed. accessToken already logged the cause.
      return { resultCode: '1', resultDesc: 'Status query failed', indeterminate: true };
    }
    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const password = Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl()}/mpesa/stkpushquery/v1/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: this.shortcode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: checkoutRequestId,
        }),
      });
    } catch (error) {
      this.logSafaricomNetworkError('stk-push-query', error);
      // The query could not be completed at all; the status is undetermined.
      return { resultCode: '1', resultDesc: 'Status query failed', indeterminate: true };
    }
    const data = await parseJsonBody(res);
    this.logSafaricomExchange('stk-push-query', res, data);
    // A non-OK response or an unparseable body means the query could not
    // determine the status (for example the checkout request is not visible
    // yet because the STK push is still processing). This is indeterminate,
    // not a failure.
    if (!res.ok || !data || typeof data !== 'object') {
      return { resultCode: '1', resultDesc: 'Status query failed', indeterminate: true };
    }
    const parsed = data as {
      ResultCode?: string | number;
      ResultDesc?: string;
      MpesaReceiptNumber?: string;
    };
    if (parsed.ResultCode === undefined && parsed.ResultDesc === undefined) {
      return {
        resultCode: '1',
        resultDesc: 'Status query returned no result',
        indeterminate: true,
      };
    }
    const resultCode = parsed.ResultCode === undefined ? '' : String(parsed.ResultCode);
    const resultDesc = parsed.ResultDesc ?? 'The service request is processed successfully.';
    // HTTP 200 with ResultCode 4999 ("still under processing") is an interim
    // state, not a terminal failure. Keep the payment pending and re-query.
    if (isProcessingResult(parsed as unknown as Record<string, unknown>)) {
      return { resultCode: resultCode || '4999', resultDesc, indeterminate: true };
    }
    return {
      resultCode,
      resultDesc,
      mpesaReceiptNumber: parsed.MpesaReceiptNumber,
    };
  }
}

export function createPaymentProviderFromEnv(logger?: pino.Logger): PaymentProviderAdapter {
  const hasDaraja = !!(
    process.env.DARAJA_CONSUMER_KEY &&
    process.env.DARAJA_CONSUMER_SECRET &&
    process.env.DARAJA_SHORTCODE &&
    process.env.DARAJA_PASSKEY
  );
  if (hasDaraja) {
    return new DarajaPaymentProvider({
      consumerKey: process.env.DARAJA_CONSUMER_KEY ?? '',
      consumerSecret: process.env.DARAJA_CONSUMER_SECRET ?? '',
      shortcode: process.env.DARAJA_SHORTCODE ?? '',
      passkey: process.env.DARAJA_PASSKEY ?? '',
      callbackUrl: process.env.DARAJA_CALLBACK_URL ?? '',
      environment: process.env.DARAJA_ENVIRONMENT === 'production' ? 'production' : 'sandbox',
      logger,
    });
  }
  return new MockPaymentProvider();
}
