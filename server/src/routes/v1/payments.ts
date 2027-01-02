import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES, normalizeKenyanPhone } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { initiatePayment, processCallback, applyProviderResult } from '../../lib/payment-service';
import type { PrismaClient } from '@prisma/client';
import type { PaymentProviderAdapter, QueryStatusResult } from '../../lib/payment-provider';

export interface PaymentsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
  paymentProvider: PaymentProviderAdapter;
  ticketSigningKey: Buffer;
  /** Unguessable secret required as the final path segment of the M-Pesa
   * callback URL. An empty value fails closed: every callback is rejected. */
  callbackSecret: string;
}

/** Constant-time comparison of the presented callback secret. Both values are
 * hashed first so the comparison length is fixed and no length leaks. */
export function isCallbackSecretValid(presented: string, expected: string): boolean {
  if (!expected || !presented) return false;
  const presentedHash = crypto.createHash('sha256').update(presented).digest();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(presentedHash, expectedHash);
}

export function createPaymentsRouter(deps: PaymentsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  const initiatePaymentSchema = z.object({
    bookingId: z.string().min(1),
    phone: z
      .string()
      .trim()
      .min(1)
      .max(32)
      .optional()
      .superRefine((value, ctx) => {
        if (!value) return;
        const normalized = normalizeKenyanPhone(value);
        if (!normalized.e164) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid Kenyan phone number.' });
          return;
        }
        // M-Pesa requires 9 local digits after +254.
        if (normalized.localDigits.length !== 9) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'M-Pesa payment requires 9 digits after +254. Enter a different paying number.',
          });
        }
      }),
  });

  router.post(
    '/payments/initiate',
    auth,
    validate({ body: initiatePaymentSchema }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as z.infer<typeof initiatePaymentSchema>;
        const normalizedPhone = body.phone ? normalizeKenyanPhone(body.phone).e164 ?? undefined : undefined;
        const payment = await initiatePayment(
          deps.prisma,
          req.auth!.userId,
          body.bookingId,
          deps.paymentProvider,
          deps.paymentProvider.name === 'MOCK'
            ? 'http://localhost/callback'
            : process.env.DARAJA_CALLBACK_URL || '',
          normalizedPhone,
        );
        res.status(201).json({ data: { payment } });
      } catch (e) {
        next(e);
      }
    },
  );

  // Public provider callback endpoint. The URL contains an unguessable secret
  // path segment (PAYMENT_CALLBACK_SECRET); without it the route is invisible
  // (404). This is the Phase 5 callback authentication control — it is not a
  // substitute for provider signature verification where Daraja provides one.
  router.post('/payments/mpesa/callback/:callbackSecret', async (req, res) => {
    const presentedSecret =
      typeof req.params.callbackSecret === 'string' ? req.params.callbackSecret : '';
    if (!isCallbackSecretValid(presentedSecret, deps.callbackSecret)) {
      // Do not reveal whether the callback endpoint exists or why it failed.
      res.status(404).json({ error: { code: ERROR_CODES.NOT_FOUND, message: 'Not found' } });
      return;
    }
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
      const booking = await deps.prisma.booking.findFirst({
        where: { id: payment.bookingId, userId: req.auth!.userId },
      });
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
      const booking = await deps.prisma.booking.findFirst({
        where: { id: payment.bookingId, userId: req.auth!.userId },
      });
      if (!booking) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404));
      if (!payment.checkoutRequestId) {
        return res.json({ data: { payment } });
      }
      let result: QueryStatusResult;
      try {
        result = await deps.paymentProvider.queryStatus(payment.checkoutRequestId);
      } catch {
        // The provider status could not be determined (for example the STK
        // push is still processing); keep the payment as-is.
        return res.json({ data: { payment } });
      }
      const updated = await applyProviderResult(
        deps.prisma,
        payment.id,
        result,
        deps.ticketSigningKey,
      );
      res.json({ data: { payment: updated } });
    } catch (e) {
      next(e);
    }
  });

  return router;
}
