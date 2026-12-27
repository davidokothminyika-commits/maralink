import express, { type Express } from 'express';
import { API_BASE_PATH } from '@maralink/shared';
import type pino from 'pino';
import { createLogger } from './lib/logger';
import { checkDatabase, type DatabaseCheck } from './lib/prisma';
import { requestContext } from './middleware/requestContext';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createV1Router } from './routes/v1';
import { createCorsMiddleware } from './middleware/cors';

export const APP_VERSION = '0.1.0';

const DEFAULT_CORS_ORIGINS = ['http://127.0.0.1:5173'];

export interface CreateAppOptions {
  checkDatabase?: DatabaseCheck;
  logger?: pino.Logger;
  version?: string;
  allowedOrigins?: readonly string[];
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
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
