import type { RequestHandler } from 'express';

/**
 * Allow the configured web origins to call the API from a browser.
 * Requests from other origins get no CORS headers and do not pass preflight.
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

        // Allowed origin: continue to the route.
        next();
        return;
      }

      // Unknown origin: do not add CORS headers and do not evaluate preflight.
      if (req.method === 'OPTIONS') {
        res.status(404).end();
        return;
      }

      next();
      return;
    }

    next();
  };
}
