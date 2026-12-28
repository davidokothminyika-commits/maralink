import express, { type Express } from 'express';
import { API_BASE_PATH } from '@maralink/shared';
import type pino from 'pino';
import { createLogger } from './lib/logger';
import { checkDatabase, type DatabaseCheck, prisma } from './lib/prisma';
import { requestContext } from './middleware/requestContext';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createV1Router } from './routes/v1';
import { createCorsMiddleware } from './middleware/cors';
import { MockOtpProvider } from './lib/otp-provider';
import { seedRolesAndPermissions } from './lib/seed-roles';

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
  /** When true, the app has already asserted that it is safe to start. This is
   * used by the production start gate so the gate can be run once at bootstrap
   * and the app can be created many times in tests without re-checking. */
  startGatePassed?: boolean;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const logger = options.logger ?? createLogger();
  const databaseCheck = options.checkDatabase ?? checkDatabase;

  app.disable('x-powered-by');
  app.use(requestContext(logger));
  app.use(createCorsMiddleware(options.allowedOrigins ?? DEFAULT_CORS_ORIGINS));
  app.use(express.json({ limit: '100kb' }));

  app.use(
    API_BASE_PATH,
    createV1Router({
      version: options.version ?? APP_VERSION,
      checkDatabase: databaseCheck,
      prisma,
      authSecret: options.authSecret ?? Buffer.from('dev-secret-do-not-use-in-production', 'utf-8'),
      otpProvider: options.otpProvider ?? new MockOtpProvider(),
    }),
  );

  // Ensure the baseline roles and permissions exist.
  // This is idempotent and safe to run on every startup. In production, this
  // should be done once via a migration or one-off script; the idempotent
  // seed here is a safety net for development and testing.
  seedRolesAndPermissions(prisma).catch((error) => {
    logger.warn({ err: error }, 'Failed to seed roles and permissions');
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
  }
}
