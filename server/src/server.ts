import http from 'node:http';
import {
  deriveTotpEncryptionKey,
  loadEnv,
  parseCorsOrigins,
  loadManifestSigningPrivateKey,
  manifestPublicKeyBase64,
  deriveTicketSigningKey,
} from './config/env';
import { createApp } from './app';
import { createPaymentProviderFromEnv } from './lib/payment-provider';
import { reconcilePendingPayments } from './lib/payment-service';
import { createLogger } from './lib/logger';
import { prisma } from './lib/prisma';
import { seedRolesAndPermissions } from './lib/seed-roles';
import { seedInitialLocations } from './lib/seed-locations';
import { createBoardingRealtime } from './lib/boarding-realtime';

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger({ level: env.LOG_LEVEL });

  // Make sure baseline roles, permissions and locations exist before serving.
  await seedRolesAndPermissions(prisma);
  await seedInitialLocations(prisma);

  const totpKey = deriveTotpEncryptionKey(env.TOTP_ENCRYPTION_KEY);
  const ticketSigningKey = deriveTicketSigningKey(env.TICKET_SIGNING_KEY ?? '');
  const manifestSigningPrivateKey = loadManifestSigningPrivateKey(
    env.MANIFEST_SIGNING_PRIVATE_KEY ?? '',
  );
  const manifestPublicKey = manifestPublicKeyBase64(manifestSigningPrivateKey);
  const paymentProvider = createPaymentProviderFromEnv(logger);
  const app = createApp({
    logger,
    allowedOrigins: parseCorsOrigins(env.CORS_ORIGINS),
    totpEncryptionKey: totpKey,
    ticketSigningKey,
    manifestSigningPrivateKey,
    manifestPublicKey,
    paymentProvider,
    offlineBoardingEnabled: env.OFFLINE_BOARDING_ENABLED === 'true',
  });

  const reconcileTimer = setInterval(() => {
    reconcilePendingPayments(prisma, paymentProvider, ticketSigningKey).catch((error) =>
      logger.warn({ err: error }, 'payment reconciliation failed'),
    );
  }, 30000);
  reconcileTimer.unref();

  const httpServer = http.createServer(app);
  const authSecret = Buffer.from(
    process.env.AUTH_SECRET ?? 'dev-secret-do-not-use-in-production',
    'utf-8',
  );
  const realtime = createBoardingRealtime({
    httpServer,
    prisma,
    authSecret,
    allowedOrigins: parseCorsOrigins(env.CORS_ORIGINS),
  });
  app.locals.boardingRealtime = realtime;

  const server = httpServer.listen(env.PORT, env.HOST, () => {
    logger.info(
      { host: env.HOST, port: env.PORT, nodeEnv: env.NODE_ENV },
      'Maralink API listening',
    );
  });

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(
        { host: env.HOST, port: env.PORT },
        'Port is already in use. Stop the other process or set PORT in server/.env.',
      );
    } else {
      logger.error({ err: error }, 'Server failed to start');
    }
    process.exit(1);
  });

  const shutdown = (signal: string) => {
    clearInterval(reconcileTimer);
    logger.info({ signal }, 'shutting down');
    server.close(() => {
      prisma
        .$disconnect()
        .catch((error) => logger.error({ err: error }, 'failed to disconnect database'))
        .finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  // Do not print environment values or secrets here.
  console.error(error instanceof Error ? error.message : 'Failed to start server');
  process.exit(1);
});
