import type { PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import { type PaymentProviderAdapter, type QueryStatusResult } from './payment-provider';
import { issueTicketsForBooking } from './ticket-service';
import { createNotification } from './notification-service';
import { expireStaleBookings } from './booking-service';
import { lookupPhone } from './user.service';
import { bookingCutoffAt, boardingDepartureAt } from './departure-time';

export interface ProcessResultInput {
  paymentId: string;
  providerResult: QueryStatusResult;
  amountMatch: boolean;
  phoneMatch: boolean;
}

export async function initiatePayment(
  prisma: PrismaClient,
  userId: string,
  bookingId: string,
  provider: PaymentProviderAdapter,
  callbackUrl: string,
  phoneOverride?: string,
): Promise<unknown> {
  const booking = await prisma.booking.findFirst({ where: { id: bookingId, userId } });
  if (!booking) throw new AppError(ERROR_CODES.NOT_FOUND, 'Booking not found', 404);
  if (booking.status !== 'PENDING_PAYMENT') {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Booking is not awaiting payment', 422);
  }
  if (booking.holdExpiresAt <= new Date()) {
    await expireStaleBookings(prisma, { userId });
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Seat hold has expired', 422);
  }

  // Booking cutoff: refuse new payments for trips past the 15-minute pre-departure cutoff.
  const legs = await prisma.bookingLeg.findMany({
    where: { bookingId: booking.id },
    include: { trip: { select: { departureAt: true } } },
  });
  const now = new Date();
  for (const leg of legs) {
    const boardingStop = await prisma.tripStop.findFirst({
      where: { tripId: leg.tripId, locationId: leg.boardingLocationId },
      select: { scheduledDepartureAt: true },
    });
    const dep = boardingDepartureAt(leg.trip, boardingStop);
    if (now.getTime() >= bookingCutoffAt(dep).getTime()) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        'This trip has already departed or is too close to departure for payment',
        422,
      );
    }
  }

  // Only one payment may be pending at a time: reuse an existing pending payment.
  const pendingExisting = await prisma.payment.findFirst({
    where: { bookingId, status: { in: ['INITIATED', 'PENDING'] } },
    orderBy: { createdAt: 'desc' },
  });
  if (pendingExisting) {
    return pendingExisting;
  }

  // A succeeded payment means the booking is already confirmed; do not start another.
  const succeededExisting = await prisma.payment.findFirst({
    where: { bookingId, status: 'SUCCEEDED' },
    orderBy: { createdAt: 'desc' },
  });
  if (succeededExisting) {
    return succeededExisting;
  }

  // Retry is allowed for failed/cancelled/timed-out/unknown attempts by creating a new attempt.
  // (Failed attempts are retained for audit; a new attempt is created.)

  const amount = String(booking.totalAmount);
  const currency = booking.currency;
  let phone = '';
  if (phoneOverride !== undefined) {
    const { usable, normalized } = lookupPhone(phoneOverride);
    if (!usable) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        'Phone must be a valid international number',
        400,
      );
    }
    phone = normalized!;
  } else {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    phone = user?.phone ?? '';
  }
  const reference = booking.reference;

  const init = await provider.initiate({ amount, currency, phone, callbackUrl, reference });

  try {
    const payment = await prisma.payment.create({
      data: {
        bookingId: booking.id,
        provider: provider.name === 'MOCK' ? 'MOCK' : 'MPESA_DARAJA',
        status: 'PENDING',
        amount: booking.totalAmount,
        currency,
        phone,
        merchantRequestId: init.merchantRequestId,
        checkoutRequestId: init.checkoutRequestId,
      },
    });
    return payment;
  } catch (error) {
    // Concurrent retry may hit the partial unique index; reuse the pending payment.
    const racePending = await prisma.payment.findFirst({
      where: { bookingId, status: { in: ['INITIATED', 'PENDING'] } },
      orderBy: { createdAt: 'desc' },
    });
    if (racePending) return racePending;
    throw error;
  }
}

export async function applyProviderResult(
  prisma: PrismaClient,
  paymentId: string,
  providerResult: QueryStatusResult,
  ticketSigningKey: Buffer,
): Promise<unknown> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { booking: true },
  });
  if (!payment) throw new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found', 404);

  if (providerResult.indeterminate) {
    // The provider could not determine the status (for example the STK push
    // is still processing and the status query found no transaction). Do not
    // mark the payment failed or confirmed from an indeterminate result.
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  const amountMatch = !providerResult.amount || providerResult.amount === String(payment.amount);
  const phoneMatch = !providerResult.phone || providerResult.phone === payment.phone;

  if (providerResult.resultCode !== '0') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: { status: 'FAILED', failureReason: providerResult.resultDesc },
    });
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  if (!amountMatch || !phoneMatch) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'REQUIRES_RECONCILIATION',
        failureReason: 'Amount or phone mismatch',
        reconciliationRequired: true,
      },
    });
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Success path.
  const booking = payment.booking;
  const now = new Date();

  // Idempotent: this payment already succeeded.
  if (payment.status === 'SUCCEEDED') {
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Extra/late payment: booking already confirmed by another attempt. Flag for refund.
  if (booking.status === 'CONFIRMED') {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        latePayment: true,
        reconciliationRequired: true,
        confirmedAt: now,
        providerReceipt: providerResult.mpesaReceiptNumber,
      },
    });
    await prisma.refundRequest.create({
      data: {
        paymentId: payment.id,
        bookingId: booking.id,
        amount: payment.amount,
        currency: payment.currency,
        reason: 'Extra payment received after booking already confirmed',
        status: 'REQUESTED',
      },
    });
    await createNotification(prisma, {
      userId: booking.userId,
      bookingId: booking.id,
      type: 'PAYMENT_LATE',
      channel: 'IN_APP',
      recipient: booking.userId,
      subject: 'Duplicate payment received',
      body: 'An additional payment was received for an already confirmed booking. A refund is being processed.',
    });
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Late payment: hold expired or booking not pending.
  const late = booking.status !== 'PENDING_PAYMENT' || booking.holdExpiresAt <= now;
  if (late) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        latePayment: true,
        reconciliationRequired: true,
        confirmedAt: now,
        providerReceipt: providerResult.mpesaReceiptNumber,
      },
    });
    if (booking.status === 'PENDING_PAYMENT') {
      await prisma.booking.update({
        where: { id: booking.id },
        data: { status: 'EXPIRED', expiredAt: now },
      });
      await prisma.bookingLeg.updateMany({
        where: { bookingId: booking.id },
        data: { status: 'EXPIRED' },
      });
      await prisma.seatAllocation.updateMany({
        where: { bookingId: booking.id, status: 'HELD' },
        data: { status: 'EXPIRED', releasedAt: now },
      });
    }
    await createNotification(prisma, {
      userId: booking.userId,
      bookingId: booking.id,
      type: 'PAYMENT_LATE',
      channel: 'IN_APP',
      recipient: booking.userId,
      subject: 'Payment received after seat hold expired',
      body: 'Your payment was received, but the seat hold had expired. Our team will follow up.',
    });
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Success arrived but trip is past booking cutoff/departed: do not confirm; flag for refund.
  const confirmLegs = await prisma.bookingLeg.findMany({
    where: { bookingId: booking.id },
    include: { trip: { select: { departureAt: true } } },
  });
  let departed = false;
  for (const leg of confirmLegs) {
    const boardingStop = await prisma.tripStop.findFirst({
      where: { tripId: leg.tripId, locationId: leg.boardingLocationId },
      select: { scheduledDepartureAt: true },
    });
    if (now.getTime() >= bookingCutoffAt(boardingDepartureAt(leg.trip, boardingStop)).getTime()) {
      departed = true;
      break;
    }
  }
  if (departed) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        latePayment: true,
        reconciliationRequired: true,
        confirmedAt: now,
        providerReceipt: providerResult.mpesaReceiptNumber,
        failureReason: 'Payment succeeded after trip departure cutoff; booking not confirmed',
      },
    });
    if (booking.status === 'PENDING_PAYMENT') {
      await prisma.booking.update({ where: { id: booking.id }, data: { status: 'EXPIRED', expiredAt: now } });
      await prisma.bookingLeg.updateMany({ where: { bookingId: booking.id }, data: { status: 'EXPIRED' } });
      await prisma.seatAllocation.updateMany({ where: { bookingId: booking.id, status: 'HELD' }, data: { status: 'EXPIRED', releasedAt: now } });
    }
    await prisma.refundRequest.create({
      data: {
        paymentId: payment.id,
        bookingId: booking.id,
        amount: payment.amount,
        currency: payment.currency,
        reason: 'Payment received after trip departure cutoff; booking not confirmed',
        status: 'REQUESTED',
      },
    });
    await createNotification(prisma, {
      userId: booking.userId,
      bookingId: booking.id,
      type: 'PAYMENT_LATE',
      channel: 'IN_APP',
      recipient: booking.userId,
      subject: 'Payment received after departure',
      body: 'Your payment was received after the trip departure cutoff. The booking was not confirmed and a refund is being processed.',
    });
    return prisma.payment.findUnique({ where: { id: payment.id } });
  }

  // Confirm booking atomically.
  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: 'CONFIRMED' },
    });
    await tx.bookingLeg.updateMany({
      where: { bookingId: booking.id },
      data: { status: 'CONFIRMED' },
    });
    await tx.seatAllocation.updateMany({
      where: { bookingId: booking.id, status: 'HELD' },
      data: { status: 'CONFIRMED', confirmedAt: now, expiresAt: null },
    });
    await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: 'SUCCEEDED',
        confirmedAt: now,
        providerReceipt: providerResult.mpesaReceiptNumber,
      },
    });
    await issueTicketsForBooking(tx, booking.id, ticketSigningKey);
  });

  await createNotification(prisma, {
    userId: booking.userId,
    bookingId: booking.id,
    type: 'PAYMENT_SUCCESS',
    channel: 'IN_APP',
    recipient: booking.userId,
    subject: 'Payment confirmed',
    body: 'Your payment is confirmed. Your ticket is ready.',
  });

  return prisma.payment.findUnique({ where: { id: payment.id } });
}

export async function processCallback(
  prisma: PrismaClient,
  provider: PaymentProviderAdapter,
  input: unknown,
  ticketSigningKey: Buffer,
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const payload = input as any;
  // Parse checkout request id from Daraja or direct payload.
  let checkoutRequestId = '';
  let resultCode = '';
  let resultDesc = '';
  let amount: string | undefined;
  let phone: string | undefined;
  let mpesaReceipt: string | undefined;
  let providerEventId: string | undefined;

  if (payload?.Body?.stkCallback) {
    const cb = payload.Body.stkCallback;
    checkoutRequestId = cb.CheckoutRequestID ?? '';
    resultCode = String(cb.ResultCode ?? '');
    resultDesc = cb.ResultDesc ?? '';
    providerEventId = `${checkoutRequestId}:${cb.ResultCode}:${cb.MerchantRequestID ?? ''}`;
    const items = cb.CallbackMetadata?.Item ?? [];
    for (const item of items) {
      if (item.Name === 'Amount') amount = String(item.Value);
      if (item.Name === 'MpesaReceiptNumber') mpesaReceipt = String(item.Value);
      if (item.Name === 'PhoneNumber') phone = String(item.Value);
    }
  } else {
    checkoutRequestId = payload?.checkoutRequestId ?? payload?.CheckoutRequestID ?? '';
    resultCode = String(payload?.resultCode ?? payload?.ResultCode ?? '');
    resultDesc = payload?.resultDesc ?? payload?.ResultDesc ?? '';
    amount = payload?.amount !== undefined ? String(payload.amount) : undefined;
    phone = payload?.phone !== undefined ? String(payload.phone) : undefined;
    mpesaReceipt = payload?.mpesaReceiptNumber;
    providerEventId = payload?.providerEventId ?? checkoutRequestId;
  }

  if (!checkoutRequestId) return;

  const payment = await prisma.payment.findUnique({ where: { checkoutRequestId } });
  if (!payment) return;

  // Persist event evidence (idempotent by providerEventId).
  if (providerEventId) {
    const existing = await prisma.paymentProviderEvent.findUnique({ where: { providerEventId } });
    if (existing?.processed) return;
    if (!existing) {
      await prisma.paymentProviderEvent.create({
        data: {
          paymentId: payment.id,
          provider: payment.provider,
          eventType: 'STK_CALLBACK',
          providerEventId,
          payload,
          processed: false,
        },
      });
    }
  }

  // The provider status query is the authoritative check. A null or
  // indeterminate statusResult means the query could not determine the
  // outcome (for example the STK push is still processing); that is never
  // treated as proof of success or failure on its own.
  let statusResult: QueryStatusResult | null = null;
  try {
    statusResult = await provider.queryStatus(checkoutRequestId);
  } catch {
    statusResult = null;
  }

  if (statusResult && !statusResult.indeterminate) {
    // Definitive provider result. Prefer callback amount/phone/receipt when
    // the query omits them.
    if (amount && !statusResult.amount) statusResult.amount = amount;
    if (phone && !statusResult.phone) statusResult.phone = phone;
    if (mpesaReceipt && !statusResult.mpesaReceiptNumber)
      statusResult.mpesaReceiptNumber = mpesaReceipt;
    // An explicit failure callback forces failure even when the query would
    // otherwise report success (for example a user-cancellation callback).
    if (resultCode !== '' && resultCode !== '0') {
      statusResult = {
        ...statusResult,
        resultCode,
        resultDesc: resultDesc || statusResult.resultDesc,
      };
    }
  } else if (resultCode !== '' && resultCode !== '0') {
    // The query is indeterminate, but the callback carries an explicit
    // FAILURE result. Failure never confirms a booking or issues tickets, so
    // it is safe to record the failed attempt.
    statusResult = {
      resultCode,
      resultDesc: resultDesc || 'Payment failed',
      amount,
      phone,
      mpesaReceiptNumber: mpesaReceipt,
    };
  } else {
    // The query is indeterminate (or failed) and the callback is absent or
    // claims SUCCESS. Never confirm a booking from a callback alone: a forged
    // or early success callback must not issue tickets. Leave the payment
    // PENDING and the event unprocessed; the client status poll and the
    // reconciliation job re-query the provider and resolve the payment once
    // the provider returns a definitive result.
    return;
  }

  if (!statusResult) return;

  await applyProviderResult(prisma, payment.id, statusResult, ticketSigningKey);

  // Only a definitive result reaches this point; mark the event processed.
  if (providerEventId && !statusResult.indeterminate) {
    await prisma.paymentProviderEvent.updateMany({
      where: { providerEventId },
      data: { processed: true },
    });
  }
}

export async function reconcilePendingPayments(
  prisma: PrismaClient,
  provider: PaymentProviderAdapter,
  ticketSigningKey: Buffer,
): Promise<void> {
  const pending = await prisma.payment.findMany({
    where: { status: { in: ['PENDING', 'INITIATED'] }, checkoutRequestId: { not: null } },
    take: 50,
  });
  for (const payment of pending) {
    if (!payment.checkoutRequestId) continue;
    try {
      const result = await provider.queryStatus(payment.checkoutRequestId);
      await applyProviderResult(prisma, payment.id, result, ticketSigningKey);
    } catch {
      // Leave for next run.
    }
  }
}
