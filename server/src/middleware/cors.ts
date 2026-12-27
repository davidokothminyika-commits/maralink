import type { RequestHandler } from 'express';

/**
 * Allow the configured web origins to call the API from a browser.
 * Requests from other origins get no CORS headers, so the browser blocks them.
 */
export function createCorsMiddleware(allowedOrigins: readonly string[]): RequestHandler {
  const allowed = new Set(allowedOrigins);

  return (req, res, next) => {
    const origin = req.headers.origin;

    if (origin !== undefined) {
      res.setHeader('Vary', 'Origin');

      if (allowed.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-request-id');

        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      }
    }

    next();
  };
}
