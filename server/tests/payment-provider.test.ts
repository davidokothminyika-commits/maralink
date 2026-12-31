import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type pino from 'pino';
import { DarajaPaymentProvider } from '../src/lib/payment-provider';

const CONSUMER_KEY = 'test-consumer-key';
const CONSUMER_SECRET = 'test-consumer-secret';
const SHORTCODE = '174379';
const PASSKEY = 'test-passkey';

interface LogEntry {
  level: 'info' | 'warn' | 'error';
  obj: Record<string, unknown>;
  msg: string;
}

function createCaptureLogger() {
  const entries: LogEntry[] = [];
  const logger = {
    info: (obj: Record<string, unknown>, msg: string) => {
      entries.push({ level: 'info', obj, msg });
    },
    warn: (obj: Record<string, unknown>, msg: string) => {
      entries.push({ level: 'warn', obj, msg });
    },
    error: (obj: Record<string, unknown>, msg: string) => {
      entries.push({ level: 'error', obj, msg });
    },
  };
  return { logger: logger as unknown as pino.Logger, entries };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFetch(handler: (url: string, init?: RequestInit) => Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => handler(input, init)),
  );
}

describe('DarajaPaymentProvider', () => {
  let provider: DarajaPaymentProvider;
  let logs: LogEntry[];

  beforeEach(() => {
    const captured = createCaptureLogger();
    logs = captured.entries;
    provider = new DarajaPaymentProvider({
      consumerKey: CONSUMER_KEY,
      consumerSecret: CONSUMER_SECRET,
      shortcode: SHORTCODE,
      passkey: PASSKEY,
      callbackUrl: 'https://example.test/callback',
      environment: 'sandbox',
      logger: captured.logger,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('query immediately after initiate is indeterminate, then succeeds', async () => {
    let queryCalls = 0;
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpush/v1/processrequest')) {
        return jsonResponse({
          MerchantRequestID: 'm-1',
          CheckoutRequestID: 'ws_CO_1',
          ResponseCode: '0',
          ResponseDescription: 'The service request is accepted for processing',
        });
      }
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        queryCalls += 1;
        if (queryCalls === 1) {
          // Real Daraja error envelope while the checkout is still processing.
          return jsonResponse(
            {
              requestId: 'req-1',
              errorCode: '500.001.1001',
              errorMessage: 'The transaction does not exist or has been processed already.',
            },
            404,
          );
        }
        return jsonResponse({
          ResultCode: '0',
          ResultDesc: 'The service request is processed successfully.',
          MpesaReceiptNumber: 'MPESA-1',
        });
      }
      throw new Error(`unexpected url ${url}`);
    });

    const init = await provider.initiate({
      amount: '1500',
      currency: 'KES',
      phone: '+254700000000',
      callbackUrl: 'https://example.test/callback',
      reference: 'ref-1',
    });
    expect(init.checkoutRequestId).toBe('ws_CO_1');

    // Status query issued while the push is still processing: the checkout
    // transaction is not visible yet, so the result must be indeterminate.
    const first = await provider.queryStatus(init.checkoutRequestId);
    expect(first.indeterminate).toBe(true);
    expect(first.resultCode).toBe('1');

    // The Safaricom HTTP status and error code/message are logged safely.
    const queryLog = logs.find((entry) => entry.obj.step === 'stk-push-query');
    expect(queryLog).toBeDefined();
    expect(queryLog!.obj.httpStatus).toBe(404);
    expect(queryLog!.obj.errorCode).toBe('500.001.1001');
    expect(queryLog!.obj.errorMessage).toContain('does not exist');

    // A later query, once the push has been processed, is definitive.
    const second = await provider.queryStatus(init.checkoutRequestId);
    expect(second.indeterminate).toBeUndefined();
    expect(second.resultCode).toBe('0');
    expect(second.mpesaReceiptNumber).toBe('MPESA-1');
    // A successful query logs no error code.
    const successLogs = logs.filter(
      (entry) => entry.obj.step === 'stk-push-query' && entry.obj.errorCode === undefined,
    );
    expect(successLogs.length).toBeGreaterThan(0);
  });

  it('status query with no result in the body is indeterminate', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpushquery/v1/query'))
        return new Response('<html>gateway error</html>', { status: 200 });
      throw new Error(`unexpected url ${url}`);
    });
    const result = await provider.queryStatus('ws_CO_1');
    expect(result.indeterminate).toBe(true);
    expect(result.resultCode).toBe('1');
  });

  it('status query with a definitive failure is not indeterminate', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({
          ResultCode: '1',
          ResultDesc: 'The service request could not be completed',
        });
      }
      throw new Error(`unexpected url ${url}`);
    });
    const result = await provider.queryStatus('ws_CO_1');
    expect(result.indeterminate).toBeUndefined();
    expect(result.resultCode).toBe('1');
    expect(result.resultDesc).toBe('The service request could not be completed');
  });

  it('network failure during the status query yields an indeterminate result', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      throw new Error('network down');
    });
    const result = await provider.queryStatus('ws_CO_1');
    expect(result.indeterminate).toBe(true);
    expect(result.resultCode).toBe('1');
    const warn = logs.find(
      (entry) => entry.level === 'warn' && entry.obj.step === 'stk-push-query',
    );
    expect(warn).toBeDefined();
    expect(warn!.obj.networkError).toBe(true);
  });

  it('auth failure during the status query is indeterminate rather than a throw', async () => {
    installFetch(() =>
      jsonResponse({ error: 'invalid_client', error_description: 'Invalid credentials' }, 401),
    );
    const result = await provider.queryStatus('ws_CO_1');
    expect(result.indeterminate).toBe(true);
    expect(result.resultCode).toBe('1');
    const authLog = logs.find((entry) => entry.obj.step === 'oauth-token');
    expect(authLog).toBeDefined();
    expect(authLog!.obj.httpStatus).toBe(401);
    expect(authLog!.obj.errorCode).toBe('invalid_client');
  });

  it('initiate fails when the STK push request is rejected and logs the Safaricom error', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpush/v1/processrequest')) {
        return jsonResponse({ ResponseCode: '1', ResponseDescription: 'Invalid shortcode' }, 400);
      }
      throw new Error(`unexpected url ${url}`);
    });
    await expect(
      provider.initiate({
        amount: '1500',
        currency: 'KES',
        phone: '+254700000000',
        callbackUrl: 'https://example.test/callback',
        reference: 'ref-1',
      }),
    ).rejects.toThrow('Daraja STK push request failed');
    const pushLog = logs.find((entry) => entry.obj.step === 'stk-push');
    expect(pushLog).toBeDefined();
    expect(pushLog!.obj.httpStatus).toBe(400);
    expect(pushLog!.obj.errorCode).toBe('1');
    expect(pushLog!.obj.errorMessage).toBe('Invalid shortcode');
  });

  it('access token failure is logged with the Safaricom HTTP status and error', async () => {
    installFetch(() =>
      jsonResponse({ error: 'invalid_client', error_description: 'Invalid credentials' }, 401),
    );
    await expect(
      provider.initiate({
        amount: '1500',
        currency: 'KES',
        phone: '+254700000000',
        callbackUrl: 'https://example.test/callback',
        reference: 'ref-1',
      }),
    ).rejects.toThrow('Daraja auth failed');
    const authLog = logs.find((entry) => entry.obj.step === 'oauth-token');
    expect(authLog).toBeDefined();
    expect(authLog!.obj.httpStatus).toBe(401);
    expect(authLog!.obj.errorCode).toBe('invalid_client');
    expect(authLog!.obj.errorMessage).toBe('Invalid credentials');
  });

  it('logs only safe metadata for Daraja exchanges', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpush/v1/processrequest')) {
        return jsonResponse({
          MerchantRequestID: 'm-1',
          CheckoutRequestID: 'ws_CO_1',
          ResponseCode: '0',
          ResponseDescription: 'The service request is accepted for processing',
        });
      }
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({
          ResultCode: '0',
          ResultDesc: 'The service request is processed successfully.',
          MpesaReceiptNumber: 'MPESA-1',
        });
      }
      throw new Error(`unexpected url ${url}`);
    });
    await provider.initiate({
      amount: '1500',
      currency: 'KES',
      phone: '+254700000000',
      callbackUrl: 'https://example.test/callback',
      reference: 'ref-1',
    });
    await provider.queryStatus('ws_CO_1');

    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain(CONSUMER_KEY);
    expect(serialized).not.toContain(CONSUMER_SECRET);
    expect(serialized).not.toContain(PASSKEY);
    expect(serialized).not.toContain('fake-access-token');
  });

  it('caches the access token across initiate and status queries', async () => {
    let oauthCalls = 0;
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate')) {
        oauthCalls += 1;
        return jsonResponse({ access_token: 'cached-token', expires_in: 3599 });
      }
      if (url.includes('/mpesa/stkpush/v1/processrequest')) {
        return jsonResponse({
          MerchantRequestID: 'm-1',
          CheckoutRequestID: 'ws_C',
          ResponseCode: '0',
        });
      }
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({ ResultCode: '0', ResultDesc: 'ok' });
      }
      throw new Error(`unexpected url ${url}`);
    });

    await provider.initiate({
      amount: '1500',
      currency: 'KES',
      phone: '+254700000000',
      callbackUrl: 'https://example.test/callback',
      reference: 'ref-cache',
    });
    await provider.queryStatus('ws_C');
    await provider.queryStatus('ws_C');
    expect(oauthCalls).toBe(1);
  });

  it('coalesces concurrent token requests into a single oauth call', async () => {
    let oauthCalls = 0;
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate')) {
        oauthCalls += 1;
        return jsonResponse({ access_token: 'cached-token', expires_in: 3599 });
      }
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({ ResultCode: '0', ResultDesc: 'ok' });
      }
      throw new Error(`unexpected url ${url}`);
    });

    await Promise.all([provider.queryStatus('ws_A'), provider.queryStatus('ws_B')]);
    expect(oauthCalls).toBe(1);
  });

  it('refreshes the token once the cached token is expired', async () => {
    let oauthCalls = 0;
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate')) {
        oauthCalls += 1;
        // First token lives 1s, which is inside the 60s refresh margin, so it
        // is treated as expired immediately; later tokens are valid an hour.
        return jsonResponse({
          access_token: `token-${oauthCalls}`,
          expires_in: oauthCalls === 1 ? 1 : 3599,
        });
      }
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({ ResultCode: '0', ResultDesc: 'ok' });
      }
      throw new Error(`unexpected url ${url}`);
    });

    await provider.queryStatus('ws_1');
    await provider.queryStatus('ws_2');
    expect(oauthCalls).toBe(2);
  });

  it('sends the STK push phone as digits-only MSISDN without a leading plus', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    installFetch((url, init) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpush/v1/processrequest')) {
        if (init?.body) bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return jsonResponse({
          MerchantRequestID: 'm-1',
          CheckoutRequestID: 'ws_1',
          ResponseCode: '0',
        });
      }
      throw new Error(`unexpected url ${url}`);
    });

    const baseInput = {
      amount: '1',
      currency: 'KES',
      callbackUrl: 'https://example.test/callback',
      reference: 'ref-msisdn',
    };
    await provider.initiate({ ...baseInput, phone: '+254700000000' });
    await provider.initiate({ ...baseInput, phone: '0712345678' });

    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.PhoneNumber).toBe('254700000000');
    expect(bodies[0]!.PartyA).toBe('254700000000');
    expect(bodies[1]!.PhoneNumber).toBe('254712345678');
    expect(bodies[1]!.PartyA).toBe('254712345678');
  });

  it('treats ResultCode 4999 "still under processing" as indeterminate', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({
          ResultCode: 4999,
          ResultDesc: 'The transaction is still under processing',
        });
      }
      throw new Error(`unexpected url ${url}`);
    });
    const result = await provider.queryStatus('ws_PROCESSING');
    expect(result.indeterminate).toBe(true);
    expect(result.resultCode).toBe('4999');
    expect(result.resultDesc).toContain('still under processing');
  });

  it('treats a processing description with an unknown code as indeterminate', async () => {
    installFetch((url) => {
      if (url.includes('/oauth/v1/generate'))
        return jsonResponse({ access_token: 'fake-access-token' });
      if (url.includes('/mpesa/stkpushquery/v1/query')) {
        return jsonResponse({ ResultCode: '9999', ResultDesc: 'Transaction is still processing' });
      }
      throw new Error(`unexpected url ${url}`);
    });
    const result = await provider.queryStatus('ws_PROCESSING_DESC');
    expect(result.indeterminate).toBe(true);
  });
});
