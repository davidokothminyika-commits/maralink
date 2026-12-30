import { deriveTotpEncryptionKey, loadEnv, parseCorsOrigins } from './config/env';
import { createApp } from './app';
import { createPaymentProviderFromEnv } from './lib/payment-provider';
import { deriveTicketSigningKey } from './config/env';
import { reconcilePendingPayments } from './lib/payment-service';
import { createLogger } from './lib/logger';
import { prisma } from './lib/prisma';
import { seedRolesAndPermissions } from './lib/seed-roles';
import { seedInitialLocations } from './lib/seed-locations';

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger({ level: env.LOG_LEVEL });

  // Make sure baseline roles, permissions and locations exist before serving.
  await seedRolesAndPermissions(prisma);
  await seedInitialLocations(prisma);

  const totpKey = deriveTotpEncryptionKey(env.TOTP_ENCRYPTION_KEY);
  const ticketSigningKey = deriveTicketSigningKey(env.TICKET_SIGNING_KEY ?? '');
  const paymentProvider = createPaymentProviderFromEnv(logger);
  const app = createApp({ logger, allowedOrigins: parseCorsOrigins(env.CORS_ORIGINS), totpEncryptionKey: totpKey, ticketSigningKey, paymentProvider });

  const reconcileTimer = setInterval(() => {
    reconcilePendingPayments(prisma, paymentProvider, ticketSigningKey).catch((error) => logger.warn({ err: error }, 'payment reconciliation failed'));
  }, 30000);
  reconcileTimer.unref();

  const server = app.listen(env.PORT, env.HOST, () => {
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
