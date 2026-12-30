import crypto from 'node:crypto';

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
}

export interface PaymentProviderAdapter {
  readonly name: 'MOCK' | 'MPESA_DARAJA';
  initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult>;
  queryStatus(checkoutRequestId: string): Promise<QueryStatusResult>;
}

// In-memory overrides for the mock provider, used by tests.
const mockOverrides = new Map<string, QueryStatusResult>();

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

export class DarajaPaymentProvider implements PaymentProviderAdapter {
  readonly name = 'MPESA_DARAJA' as const;
  private consumerKey: string;
  private consumerSecret: string;
  private shortcode: string;
  private passkey: string;
  private callbackUrl: string;
  private environment: 'sandbox' | 'production';

  constructor(config: {
    consumerKey: string;
    consumerSecret: string;
    shortcode: string;
    passkey: string;
    callbackUrl: string;
    environment: 'sandbox' | 'production';
  }) {
    this.consumerKey = config.consumerKey;
    this.consumerSecret = config.consumerSecret;
    this.shortcode = config.shortcode;
    this.passkey = config.passkey;
    this.callbackUrl = config.callbackUrl;
    this.environment = config.environment;
  }

  private baseUrl(): string {
    return this.environment === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';
  }

  private async accessToken(): Promise<string> {
    const auth = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`).toString('base64');
    const res = await fetch(`${this.baseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (!res.ok) throw new Error('Daraja auth failed');
    const data = (await res.json()) as { access_token?: string };
    if (!data.access_token) throw new Error('Daraja auth failed');
    return data.access_token;
  }

  async initiate(input: InitiatePaymentInput): Promise<InitiatePaymentResult> {
    const token = await this.accessToken();
    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const password = Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
    const res = await fetch(`${this.baseUrl()}/mpesa/stkpush/v1/processrequest`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: this.shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Number(input.amount),
        PartyA: input.phone,
        PartyB: this.shortcode,
        PhoneNumber: input.phone,
        CallBackURL: input.callbackUrl,
        AccountReference: input.reference,
        TransactionDesc: 'Maralink booking payment',
      }),
    });
    const data = (await res.json()) as {
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      ResponseCode?: string;
      ResponseDescription?: string;
    };
    return {
      provider: 'MPESA_DARAJA',
      merchantRequestId: data.MerchantRequestID ?? '',
      checkoutRequestId: data.CheckoutRequestID ?? '',
      responseCode: data.ResponseCode ?? (res.ok ? '0' : '1'),
      responseDescription: data.ResponseDescription ?? (res.ok ? 'Success' : 'Failed'),
    };
  }

  async queryStatus(checkoutRequestId: string): Promise<QueryStatusResult> {
    const token = await this.accessToken();
    const timestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const password = Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
    const res = await fetch(`${this.baseUrl()}/mpesa/stkpushquery/v1/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BusinessShortCode: this.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
    });
    const data = (await res.json()) as {
      ResultCode?: string;
      ResultDesc?: string;
      MpesaReceiptNumber?: string;
    };
    return {
      resultCode: data.ResultCode ?? (res.ok ? '0' : '1'),
      resultDesc: data.ResultDesc ?? (res.ok ? 'Success' : 'Failed'),
      mpesaReceiptNumber: data.MpesaReceiptNumber,
    };
  }
}

export function createPaymentProviderFromEnv(): PaymentProviderAdapter {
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
    });
  }
  return new MockPaymentProvider();
}
