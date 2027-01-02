import { Router } from 'express';
import { getPublicPhoneConfig } from '../../lib/phone-config';

export function createPublicConfigRouter(): Router {
  const router = Router();
  router.get('/config/public', (_req, res) => {
    res.json({
      data: {
        phone: getPublicPhoneConfig(),
      },
    });
  });
  return router;
}
