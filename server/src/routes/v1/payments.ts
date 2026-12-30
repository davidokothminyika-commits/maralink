import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { initiatePayment, processCallback, applyProviderResult } from '../../lib/payment-service';
import type { PrismaClient } from '@prisma/client';
import type { PaymentProviderAdapter } from '../../lib/payment-provider';

export interface PaymentsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
  paymentProvider: PaymentProviderAdapter;
  ticketSigningKey: Buffer;
}

export function createPaymentsRouter(deps: PaymentsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  const initiatePaymentSchema = z.object({
    bookingId: z.string().min(1),
    phone: z.string().trim().min(1).max(32).optional(),
  });

  router.post('/payments/initiate', auth, validate({ body: initiatePaymentSchema }), async (req, res, next) => {
    try {
      const body = req.validated.body as z.infer<typeof initiatePaymentSchema>;
      const payment = await initiatePayment(deps.prisma, req.auth!.userId, body.bookingId, deps.paymentProvider, deps.paymentProvider.name === 'MOCK' ? 'http://localhost/callback' : (process.env.DARAJA_CALLBACK_URL || ''), body.phone);
      res.status(201).json({ data: { payment } });
    } catch (e) {
      next(e);
    }
  });

  // Public callback endpoint.
  router.post('/payments/mpesa/callback', async (req, res) => {
    try {
      await processCallback(deps.prisma, deps.paymentProvider, req.body, deps.ticketSigningKey);
    } catch {
      // Always acknowledge to avoid provider retries storm; errors are recorded.
    }
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  });

  router.get('/payments/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      const payment = await deps.prisma.payment.findUnique({ where: { id } });
      if (!payment) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      const booking = await deps.prisma.booking.findFirst({ where: { id: payment.bookingId, userId: req.auth!.userId } });
      if (!booking) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      res.json({ data: { payment } });
    } catch (e) {
      next(e);
    }
  });

  router.post('/payments/:id/status', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      const payment = await deps.prisma.payment.findUnique({ where: { id } });
      if (!payment) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      const booking = await deps.prisma.booking.findFirst({ where: { id: payment.bookingId, userId: req.auth!.userId } });
      if (!booking) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      if (!payment.checkoutRequestId) {
        return res.json({ data: { payment } });
      }
      const result = await deps.paymentProvider.queryStatus(payment.checkoutRequestId);
      const updated = await applyProviderResult(deps.prisma, payment.id, result, deps.ticketSigningKey);
      res.json({ data: { payment: updated } });
    } catch (e) {
      next(e);
    }
  });

  return router;
}
