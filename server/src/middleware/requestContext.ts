import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type pino from 'pino';
import { createLogger } from '../lib/logger';

const SAFE_REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** Matches the M-Pesa callback path with its unguessable secret segment. */
const CALLBACK_SECRET_PATH = /(\/payments\/mpesa\/callback)\/[^/?#]+/i;

/**
 * Remove the unguessable callback secret from any path before it is logged.
 * The route pattern (`.../callback/:callbackSecret`) is also normalized so
 * logs never contain the real secret value, even on the "request started"
 * line which logs the raw request path.
 */
export function sanitizeRequestPath(pathname: string): string {
  return pathname.replace(CALLBACK_SECRET_PATH, '$1/[redacted]');
}

export function requestContext(logger: pino.Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incoming = req.header('x-request-id');
    req.requestId = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    req.log = logger.child({ requestId: req.requestId });
    req.validated = {};
    res.setHeader('x-request-id', req.requestId);

    const startedAt = process.hrtime.bigint();
    req.log.info({ method: req.method, path: sanitizeRequestPath(req.path) }, 'request started');

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const loggedPath = req.route ? req.baseUrl + req.route.path : req.path;
      req.log.info(
        {
          method: req.method,
          path: sanitizeRequestPath(loggedPath),
          status: res.statusCode,
          durationMs: Math.round(durationMs * 100) / 100,
        },
        'request completed',
      );
    });

    next();
  };
}

export { createLogger };
