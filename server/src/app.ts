import express, { type Express } from 'express';
import crypto from 'node:crypto';
import { API_BASE_PATH } from '@maralink/shared';
import type pino from 'pino';
import { createLogger } from './lib/logger';
import { checkDatabase, type DatabaseCheck, prisma } from './lib/prisma';
import { requestContext } from './middleware/requestContext';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createV1Router } from './routes/v1';
import { createDevToolsRouter } from './routes/v1/dev-tools';
import { createCorsMiddleware } from './middleware/cors';
import { MockOtpProvider } from './lib/otp-provider';
import { MockPaymentProvider, DarajaPaymentProvider } from './lib/payment-provider';
import {
  deriveTicketSigningKey,
  loadManifestSigningPrivateKey,
  manifestPublicKeyBase64,
} from './config/env';
import { seedRolesAndPermissions } from './lib/seed-roles';
import { seedInitialLocations } from './lib/seed-locations';

export const APP_VERSION = '0.1.0';

const DEFAULT_CORS_ORIGINS = ['http://127.0.0.1:5173'];

export interface CreateAppOptions {
  checkDatabase?: DatabaseCheck;
  logger?: pino.Logger;
  version?: string;
  allowedOrigins?: readonly string[];
  /** Signing secret for access tokens and refresh-token hashing. In production
   * this must be an explicit, secure value. The development default is not an
   * approved production secret. */
  authSecret?: Buffer;
  /** OTP provider to use for delivery. A mock provider is used in development
   * only; production must refuse to start with it. */
  otpProvider?: import('./lib/otp-provider').OtpProviderAdapter;
  /** Separate 32-byte key used to encrypt TOTP secrets at rest. Must come from
   * TOTP_ENCRYPTION_KEY, never from AUTH_SECRET. Required in production. */
  totpEncryptionKey?: Buffer;
  ticketSigningKey?: Buffer;
  manifestSigningPrivateKey?: crypto.KeyObject;
  manifestPublicKey?: string;
  paymentProvider?: import('./lib/payment-provider').PaymentProviderAdapter;
  /** Unguessable secret for the M-Pesa callback URL path segment. Falls back to
   * PAYMENT_CALLBACK_SECRET. Required in production; empty fails closed. */
  paymentCallbackSecret?: string;
  /** When true, the app has already asserted that it is safe to start. This is
   * used by the production start gate so the gate can be run once at bootstrap
   * and the app can be created many times in tests without re-checking. */
  startGatePassed?: boolean;
  /** Phase 6 is online-only for now. Offline manifest/scanning is deferred. */
  offlineBoardingEnabled?: boolean;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const logger = options.logger ?? createLogger();
  const databaseCheck = options.checkDatabase ?? checkDatabase;

  app.disable('x-powered-by');
  app.use(requestContext(logger));
  app.use(createCorsMiddleware(options.allowedOrigins ?? DEFAULT_CORS_ORIGINS));
  app.use(express.json({ limit: '100kb' }));

  const authSecret =
    options.authSecret ?? Buffer.from('dev-secret-do-not-use-in-production', 'utf-8');
  const devTotpKey = crypto
    .createHash('sha256')
    .update('dev-totp-key-do-not-use-in-production', 'utf8')
    .digest();
  const totpEncryptionKey =
    options.totpEncryptionKey ?? (process.env.NODE_ENV === 'production' ? undefined : devTotpKey);
  if (!totpEncryptionKey) {
    throw new Error('TOTP_ENCRYPTION_KEY is required in production');
  }

  const ticketSigningKey =
    options.ticketSigningKey ?? deriveTicketSigningKey(process.env.TICKET_SIGNING_KEY ?? '');
  const manifestSigningPrivateKey =
    options.manifestSigningPrivateKey ??
    loadManifestSigningPrivateKey(process.env.MANIFEST_SIGNING_PRIVATE_KEY ?? '');
  const manifestPublicKey =
    options.manifestPublicKey ?? manifestPublicKeyBase64(manifestSigningPrivateKey);

  const hasDaraja = !!(
    process.env.DARAJA_CONSUMER_KEY &&
    process.env.DARAJA_CONSUMER_SECRET &&
    process.env.DARAJA_SHORTCODE &&
    process.env.DARAJA_PASSKEY
  );
  const paymentProvider =
    options.paymentProvider ??
    (hasDaraja
      ? new DarajaPaymentProvider({
          consumerKey: process.env.DARAJA_CONSUMER_KEY ?? '',
          consumerSecret: process.env.DARAJA_CONSUMER_SECRET ?? '',
          shortcode: process.env.DARAJA_SHORTCODE ?? '',
          passkey: process.env.DARAJA_PASSKEY ?? '',
          callbackUrl: process.env.DARAJA_CALLBACK_URL ?? '',
          environment: process.env.DARAJA_ENVIRONMENT === 'production' ? 'production' : 'sandbox',
          logger,
        })
      : new MockPaymentProvider());
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.TICKET_SIGNING_KEY || process.env.TICKET_SIGNING_KEY.length < 32)
  ) {
    throw new Error('TICKET_SIGNING_KEY is required in production');
  }
  if (process.env.NODE_ENV === 'production' && paymentProvider instanceof MockPaymentProvider) {
    throw new Error('Mock payment provider is not allowed in production');
  }
  if (process.env.NODE_ENV === 'production' && !process.env.MANIFEST_SIGNING_PRIVATE_KEY) {
    throw new Error('MANIFEST_SIGNING_PRIVATE_KEY is required in production');
  }

  const paymentCallbackSecret =
    options.paymentCallbackSecret ?? process.env.PAYMENT_CALLBACK_SECRET ?? '';
  if (process.env.NODE_ENV === 'production' && paymentCallbackSecret.length < 32) {
    throw new Error('PAYMENT_CALLBACK_SECRET (at least 32 characters) is required in production');
  }

  const v1 = createV1Router({
    version: options.version ?? APP_VERSION,
    checkDatabase: databaseCheck,
    prisma,
    authSecret,
    otpProvider: options.otpProvider ?? new MockOtpProvider(),
    totpEncryptionKey,
    ticketSigningKey,
    manifestSigningPrivateKey,
    manifestPublicKey,
    paymentProvider,
    callbackSecret: paymentCallbackSecret,
    offlineBoardingEnabled: options.offlineBoardingEnabled === true,
    getBoardingRealtime: () =>
      (app.locals.boardingRealtime as
        import('./lib/boarding-realtime').BoardingRealtime | undefined) ?? undefined,
  });

  const devToolsEnabled =
    process.env.NODE_ENV === 'development' && process.env.ENABLE_DEV_TOOLS === 'true';

  if (devToolsEnabled) {
    v1.use(
      '/dev',
      (req, res, next) => {
        const ip = req.ip || req.socket.remoteAddress || '';
        const isLocal =
          ip === '127.0.0.1' ||
          ip === '::1' ||
          ip === '::ffff:127.0.0.1' ||
          req.hostname === 'localhost';
        if (!isLocal) {
          return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
        }
        next();
      },
      createDevToolsRouter({
        prisma,
        authSecret:
          options.authSecret ?? Buffer.from('dev-secret-do-not-use-in-production', 'utf-8'),
      }),
    );
  }

  app.use(API_BASE_PATH, v1);

  // Ensure the baseline roles and permissions exist.
  // This is idempotent and safe to run on every startup. In production, this
  // should be done once via a migration or one-off script; the idempotent
  // seed here is a safety net for development and testing.
  seedRolesAndPermissions(prisma).catch((error) => {
    logger.warn({ err: error }, 'Failed to seed roles and permissions');
  });
  seedInitialLocations(prisma).catch((error) => {
    logger.warn({ err: error }, 'Failed to seed initial locations');
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/**
 * Assert that the platform is safe to start.
 *
 * In production, we refuse to start when:
 * - The OTP provider is the mock provider (no real delivery channel).
 * - Required configuration values are missing or insecure.
 *
 * This function is called once at bootstrap. In development and tests we skip
 * these checks by default so the platform can be exercised; production must pass
 * them explicitly.
 */
export function assertStartupSafe(options: {
  nodeEnv?: string;
  otpProvider?: import('./lib/otp-provider').OtpProviderAdapter;
  authSecret?: Buffer;
  totpEncryptionKey?: Buffer;
}): void {
  if (options.nodeEnv === 'production') {
    if (options.otpProvider instanceof MockOtpProvider) {
      throw new Error(
        'Production startup refused: OTP delivery is configured with the mock provider. Configure an approved OTP provider before starting in production.',
      );
    }

    if (!options.authSecret || options.authSecret.length < 32) {
      throw new Error(
        'Production startup refused: AUTH_SECRET must be set to a secure value of at least 32 bytes.',
      );
    }

    if (!options.totpEncryptionKey || options.totpEncryptionKey.length < 32) {
      throw new Error(
        'Production startup refused: TOTP_ENCRYPTION_KEY must be set to a secure value of at least 32 bytes.',
      );
    }
  }
}
