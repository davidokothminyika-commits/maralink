/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../src/app';
import { createLogger } from '../src/lib/logger';
import { prisma } from '../src/lib/prisma';
import { MockOtpProvider } from '../src/lib/otp-provider';
import { MockPaymentProvider } from '../src/lib/payment-provider';
import { createAuthService } from '../src/lib/auth.service';
import { createSessionService } from '../src/lib/session-service';
import { seedRolesAndPermissions } from '../src/lib/seed-roles';
import { seedInitialLocations } from '../src/lib/seed-locations';
import { clearMockPaymentResults } from '../src/lib/payment-provider';

const silentLogger = createLogger({ level: 'silent' });
const TEST_AUTH_SECRET = Buffer.from('phase5-test-auth-secret-not-for-production-32b!', 'utf-8');
// Must match PAYMENT_CALLBACK_SECRET in vitest.config.ts.
const CALLBACK_SECRET =
  process.env.PAYMENT_CALLBACK_SECRET ?? 'test-payment-callback-secret-0123456789abcdef';
const CALLBACK_URL_PATH = `/api/v1/payments/mpesa/callback/${CALLBACK_SECRET}`;

async function createFixtures() {
  await seedRolesAndPermissions(prisma);
  await seedInitialLocations(prisma);
  const locations = await prisma.location.findMany();
  const loc = (name: string) => locations.find((l) => l.name === name)!;
  const nairobi = loc('Nairobi');
  const kisumu = loc('Kisumu');

  const user = await prisma.user.upsert({
    where: { phone: '+254799000099' },
    update: { status: 'ACTIVE' },
    create: { phone: '+254799000099', status: 'ACTIVE' },
  });
  const sessionService = createSessionService(prisma);
  const authService = createAuthService(sessionService);
  const token = (
    await authService.issueCredentialsForPhone(
      { userId: user.id, phone: user.phone!, code: 'test' },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    )
  ).accessToken;

  const otherUser = await prisma.user.upsert({
    where: { phone: '+254799000098' },
    update: { status: 'ACTIVE' },
    create: { phone: '+254799000098', status: 'ACTIVE' },
  });
  const otherToken = (
    await authService.issueCredentialsForPhone(
      { userId: otherUser.id, phone: otherUser.phone!, code: 'test' },
      { role: 'USER', permissions: [] },
      TEST_AUTH_SECRET,
    )
  ).accessToken;

  let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  if (!company) company = await prisma.company.create({ data: { name: 'Maralink', status: 'APPROVED', isMaralink: true } });
  else company = await prisma.company.update({ where: { id: company.id }, data: { status: 'APPROVED', isMaralink: true } });
  const adminRole = await prisma.role.findUnique({ where: { name: 'OPERATOR_ADMIN' } });
  if (!adminRole) throw new Error('OPERATOR_ADMIN role missing');
  const adminUser = await prisma.user.upsert({
    where: { phone: '+254799000097' },
    update: { status: 'ACTIVE' },
    create: { phone: '+254799000097', status: 'ACTIVE' },
  });
  await prisma.staffAssignment
    .create({
      data: { userId: adminUser.id, companyId: company.id, roleId: adminRole.id, active: true },
    })
    .catch(() => undefined);
  const adminToken = (
    await authService.issueCredentialsForPhone(
      { userId: adminUser.id, phone: adminUser.phone!, code: 'test', companyId: company.id },
      { role: 'OPERATOR_ADMIN', permissions: [] },
      TEST_AUTH_SECRET,
      { accessTokenLifetime: '15m' },
    )
  ).accessToken;
  const seats = [
    { id: 's1', label: '1A' },
    { id: 's2', label: '1B' },
  ];
  const layout = await prisma.seatLayout.create({
    data: { companyId: company.id, name: 'P5 layout', capacity: 2, layout: { seats } },
  });
  const vehicle = await prisma.vehicle.create({
    data: { companyId: company.id, registrationNumber: 'P5-001', capacity: 2, status: 'ACTIVE' },
  });
  const route = await prisma.route.create({
    data: {
      companyId: company.id,
      originLocationId: nairobi.id,
      destinationLocationId: kisumu.id,
      status: 'APPROVED',
      segmentSalesEnabled: true,
    },
  });
  await prisma.routeStop.createMany({
    data: [
      { routeId: route.id, locationId: nairobi.id, sequence: 1, stopType: 'ORIGIN' },
      { routeId: route.id, locationId: kisumu.id, sequence: 2, stopType: 'DESTINATION' },
    ],
  });
  await prisma.fare.create({
    data: {
      companyId: company.id,
      routeId: route.id,
      originLocationId: nairobi.id,
      destinationLocationId: kisumu.id,
      amount: 1500,
      currency: 'KES',
      status: 'APPROVED',
    },
  });
  const trip = await prisma.trip.create({
    data: {
      companyId: company.id,
      routeId: route.id,
      vehicleId: vehicle.id,
      seatLayoutId: layout.id,
      departureAt: new Date('2027-02-01T08:00:00.000Z'),
      status: 'PUBLISHED',
    },
  });
  await prisma.tripStop.createMany({
    data: [
      { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
      { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
    ],
  });

  return { user, token, otherUser, otherToken, adminToken, company, layout, trip, nairobi, kisumu };
}

describe('Phase 5 — payments, tickets, notifications', () => {
  let fixtures: any;
  let server: http.Server;
  let baseUrl: string;

  const api = async (method: string, path: string, token?: string, body?: unknown) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const parsed = await res.json().catch(() => ({}));
    return { status: res.status, body: parsed };
  };

  beforeAll(async () => {
    fixtures = await createFixtures();
    const app = createApp({
      logger: silentLogger,
      authSecret: TEST_AUTH_SECRET,
      otpProvider: new MockOtpProvider(),
      paymentProvider: new MockPaymentProvider(),
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('no port');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (server) await new Promise<void>((r) => server.close(() => r()));
    await prisma.ticket.deleteMany();
    await prisma.notificationDelivery.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.refundRequest.deleteMany();
    await prisma.paymentProviderEvent.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.bookingLink.deleteMany();
  });

  beforeEach(async () => {
    clearMockPaymentResults();
    await prisma.ticket.deleteMany();
    await prisma.notificationDelivery.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.refundRequest.deleteMany();
    await prisma.paymentProviderEvent.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.seatAllocation.deleteMany();
    await prisma.bookingPassenger.deleteMany();
    await prisma.bookingLeg.deleteMany();
    await prisma.booking.deleteMany();
    await prisma.bookingLink.deleteMany();
  });

  async function createBooking() {
    const res = await api('POST', '/bookings', fixtures.token, {
      idempotencyKey: crypto.randomUUID(),
      passengers: [{ fullName: 'Passenger One' }],
      legs: [
        {
          tripId: fixtures.trip.id,
          boardingLocationId: fixtures.nairobi.id,
          alightingLocationId: fixtures.kisumu.id,
          seatIds: ['s1'],
        },
      ],
    });
    expect(res.status).toBe(201);
    return (res.body as any).data.booking;
  }

  it('double-tap payment returns the same payment', async () => {
    const booking = await createBooking();
    const first = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
    });
    expect(first.status).toBe(201);
    const second = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
    });
    expect(second.status).toBe(201);
    expect((second.body as any).data.payment.id).toBe((first.body as any).data.payment.id);
    const payments = await prisma.payment.findMany({ where: { bookingId: booking.id } });
    expect(payments).toHaveLength(1);
  });

  it('accepts and normalizes a passenger-supplied payment phone number', async () => {
    const booking = await createBooking();
    const res = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
      phone: '0712345678',
    });
    expect(res.status).toBe(201);
    const payment = (res.body as any).data.payment;
    expect(payment.phone).toBe('+254712345678');

    const status = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(status.status).toBe(200);
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('CONFIRMED');
  });

  it('rejects an invalid supplied payment phone number', async () => {
    const booking = await createBooking();
    const res = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
      phone: 'not-a-phone',
    });
    expect(res.status).toBe(400);
    expect((res.body as any).error.code).toBe('VALIDATION_ERROR');
  });

  it('does not start a payment after the hold expires', async () => {
    const booking = await createBooking();
    await prisma.booking.update({
      where: { id: booking.id },
      data: { holdExpiresAt: new Date(Date.now() - 1000) },
    });
    await prisma.seatAllocation.updateMany({
      where: { bookingId: booking.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const res = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    expect(res.status).toBe(422);
  });

  it('confirms a booking and issues one ticket per passenger per leg on verified payment', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const checkoutRequestId = payment.checkoutRequestId;

    // Simulate callback with matching amount and phone.
    const cb = await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    expect(cb.status).toBe(200);

    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('CONFIRMED');

    const tickets = await prisma.ticket.findMany({ where: { bookingId: booking.id } });
    expect(tickets).toHaveLength(1);
    expect(tickets[0]!.status).toBe('ACTIVE');

    // Verify QR (requires auth + ticket:verify permission).
    const verify = await api('POST', '/tickets/verify', fixtures.adminToken, {
      token: tickets[0]!.qrPayload,
    });
    expect((verify.body as any).data.valid).toBe(true);
  });

  it('duplicate callback is idempotent and does not duplicate tickets', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const payload = {
      checkoutRequestId: payment.checkoutRequestId,
      resultCode: 0,
      amount: 1500,
      phone: fixtures.user.phone,
    };
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const tickets = await prisma.ticket.findMany({ where: { bookingId: booking.id } });
    expect(tickets).toHaveLength(1);
  });

  it('forged callback with wrong amount does not confirm', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '0',
      resultDesc: 'ok',
      amount: '9999',
      phone: fixtures.user.phone,
    });
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 0,
        amount: 9999,
        phone: fixtures.user.phone,
      }),
    });
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('PENDING_PAYMENT');
    // Force amount mismatch to be recorded.
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(['REQUIRES_RECONCILIATION', 'PENDING', 'FAILED']).toContain(p?.status);
  });

  it('late payment after expiry is flagged and does not confirm', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    // Expire hold.
    await prisma.booking.update({
      where: { id: booking.id },
      data: { holdExpiresAt: new Date(Date.now() - 1000) },
    });
    await prisma.seatAllocation.updateMany({
      where: { bookingId: booking.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expireHold();
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).not.toBe('CONFIRMED');
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.latePayment).toBe(true);
    expect(p?.reconciliationRequired).toBe(true);
  });

  it('missing callback can be resolved via status query', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    // No callback; query status.
    const res = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(res.status).toBe(200);
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('CONFIRMED');
  });

  it('status query that cannot determine the result does not fail the payment', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    // Simulate a status query issued while the STK push is still processing:
    // Safaricom has no transaction for the checkout request yet.
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '1',
      resultDesc: 'Status query failed',
      indeterminate: true,
    });
    const status = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(status.status).toBe(200);
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('PENDING_PAYMENT');
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('PENDING');
  });

  it('status query returning Daraja 4999 "still processing" keeps the payment pending', async () => {
    // Live sandbox shape: HTTP 200 with ResultCode 4999 / "The transaction is
    // still under processing". The Daraja provider classifies this as
    // indeterminate (see payment-provider.test.ts); the payment state machine
    // must then leave the payment and booking pending rather than fail them.
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '4999',
      resultDesc: 'The transaction is still under processing',
      indeterminate: true,
    });
    const status = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(status.status).toBe(200);
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('PENDING_PAYMENT');
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('PENDING');
  });

  it('status query with a definitive failure marks the payment failed', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '1',
      resultDesc: 'Payment rejected by provider',
    });
    const status = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(status.status).toBe(200);
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('FAILED');
    expect(p?.failureReason).toBe('Payment rejected by provider');
  });

  it('callback without a result code while the query is indeterminate leaves the payment pending', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    // The push is still processing: the query cannot see the transaction yet.
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '1',
      resultDesc: 'Status query failed',
      indeterminate: true,
    });

    const cb = await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Partial/unparseable callback with no result code.
      body: JSON.stringify({ checkoutRequestId: payment.checkoutRequestId }),
    });
    expect(cb.status).toBe(200);

    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('PENDING');
    const event = await prisma.paymentProviderEvent.findFirst({ where: { paymentId: payment.id } });
    expect(event?.processed).toBe(false);
  });

  it('callback with an explicit failure code while the query is indeterminate marks the payment failed', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    // Query cannot see the transaction yet (push still processing)...
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '1',
      resultDesc: 'Status query failed',
      indeterminate: true,
    });

    // ...but the callback itself carries the definitive cancellation result.
    const cb = await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 1032,
        resultDesc: 'Request cancelled by user',
      }),
    });
    expect(cb.status).toBe(200);

    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('FAILED');
    expect(p?.failureReason).toBe('Request cancelled by user');
    const event = await prisma.paymentProviderEvent.findFirst({ where: { paymentId: payment.id } });
    expect(event?.processed).toBe(true);
  });

  it('never confirms a booking from a success callback alone; a later provider re-check confirms', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    // The provider has no successful transaction yet (push still processing,
    // or the success callback is forged).
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '1',
      resultDesc: 'Status query failed',
      indeterminate: true,
    });

    // A forged/early success callback claiming payment with a fake receipt.
    const forged = await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 0,
        resultDesc: 'The service request is processed successfully.',
        amount: 1500,
        phone: fixtures.user.phone,
        mpesaReceiptNumber: 'FORGED-RECEIPT-0001',
      }),
    });
    expect(forged.status).toBe(200);

    // No confirmation and no ticket may be created from the callback alone.
    let detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('PENDING_PAYMENT');
    let p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('PENDING');
    expect(await prisma.ticket.count({ where: { bookingId: booking.id } })).toBe(0);
    const event = await prisma.paymentProviderEvent.findFirst({ where: { paymentId: payment.id } });
    expect(event?.processed).toBe(false);

    // The client polls again while the provider is still unsure: stays pending.
    const pendingPoll = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(pendingPoll.status).toBe(200);
    p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('PENDING');

    // Later the provider query returns definitive success (the real STK push
    // completed, or reconciliation/polling re-checked it).
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '0',
      resultDesc: 'The service request is processed successfully.',
      amount: '1500',
      phone: fixtures.user.phone,
      mpesaReceiptNumber: 'REAL-RECEIPT-0001',
    });
    const recheck = await api('POST', `/payments/${payment.id}/status`, fixtures.token);
    expect(recheck.status).toBe(200);
    detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('CONFIRMED');
    p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('SUCCEEDED');
    expect(await prisma.ticket.count({ where: { bookingId: booking.id } })).toBe(1);
  });

  it('rejects callbacks without the correct unguessable secret path segment', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;

    // Bare callback path (no secret segment) matches no route.
    const bare = await fetch(`${baseUrl}/api/v1/payments/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkoutRequestId: payment.checkoutRequestId, resultCode: 0 }),
    });
    expect(bare.status).toBe(404);

    // Wrong secret segment is rejected by the route.
    const wrong = await fetch(`${baseUrl}/api/v1/payments/mpesa/callback/wrong-secret-value`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ checkoutRequestId: payment.checkoutRequestId, resultCode: 0 }),
    });
    expect(wrong.status).toBe(404);

    // Nothing was processed and no event/ticket was created.
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.status).toBe('PENDING');
    expect(await prisma.paymentProviderEvent.count({ where: { paymentId: payment.id } })).toBe(0);
    expect(await prisma.ticket.count({ where: { bookingId: booking.id } })).toBe(0);
  });

  it('forged callback with wrong phone does not confirm', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const { setMockPaymentResult } = await import('../src/lib/payment-provider');
    setMockPaymentResult(payment.checkoutRequestId, {
      resultCode: '0',
      resultDesc: 'ok',
      amount: '1500',
      phone: '+254700000000',
    });
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('PENDING_PAYMENT');
    const p2 = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p2?.reconciliationRequired).toBe(true);
  });

  it('seat already resold: a confirmed seat cannot be booked again', async () => {
    const first = await createBooking();
    const init1 = await api('POST', '/payments/initiate', fixtures.token, { bookingId: first.id });
    const pay1 = (init1.body as any).data.payment;
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: pay1.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const firstDetail = await api('GET', `/bookings/${first.id}`, fixtures.token);
    expect((firstDetail.body as any).data.status).toBe('CONFIRMED');

    const res = await api('POST', '/bookings', fixtures.token, {
      idempotencyKey: crypto.randomUUID(),
      passengers: [{ fullName: 'Passenger Two' }],
      legs: [
        {
          tripId: fixtures.trip.id,
          boardingLocationId: fixtures.nairobi.id,
          alightingLocationId: fixtures.kisumu.id,
          seatIds: ['s1'],
        },
      ],
    });
    expect(res.status).toBe(409);
  });

  it("another user cannot read another user's ticket or payment", async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    // Confirm to issue a ticket.
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const ticket = await prisma.ticket.findFirst({ where: { bookingId: booking.id } });
    const otherPayment = await api('GET', `/payments/${payment.id}`, fixtures.otherToken);
    expect(otherPayment.status).toBe(404);
    const otherTicket = await api('GET', `/tickets/${ticket!.id}`, fixtures.otherToken);
    expect(otherTicket.status).toBe(404);
  });

  it('production refusing the mock payment provider', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevKey = process.env.TICKET_SIGNING_KEY;
    process.env.NODE_ENV = 'production';
    process.env.TICKET_SIGNING_KEY = 'a'.repeat(32);
    const { createApp } = await import('../src/app');
    const { MockPaymentProvider } = await import('../src/lib/payment-provider');
    let threw = false;
    try {
      createApp({
        authSecret: TEST_AUTH_SECRET,
        paymentProvider: new MockPaymentProvider(),
        ticketSigningKey: Buffer.from('a'.repeat(32)),
      });
    } catch {
      threw = true;
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.TICKET_SIGNING_KEY = prevKey;
    }
    expect(threw).toBe(true);
  });

  it('production requires TICKET_SIGNING_KEY', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevKey = process.env.TICKET_SIGNING_KEY;
    process.env.NODE_ENV = 'production';
    delete process.env.TICKET_SIGNING_KEY;
    const { createApp } = await import('../src/app');
    let threw = false;
    try {
      createApp({ authSecret: TEST_AUTH_SECRET, ticketSigningKey: undefined });
    } catch {
      threw = true;
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevKey !== undefined) process.env.TICKET_SIGNING_KEY = prevKey;
    }
    expect(threw).toBe(true);
  });

  it('can retry after a failed payment while the hold is active', async () => {
    const booking = await createBooking();
    const init1 = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
    });
    expect(init1.status).toBe(201);
    const payment1 = (init1.body as any).data.payment;
    // Force the first attempt to fail.
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment1.checkoutRequestId,
        resultCode: 1,
        resultDesc: 'failed',
      }),
    });
    const failed = await prisma.payment.findUnique({ where: { id: payment1.id } });
    expect(failed?.status).toBe('FAILED');

    // Retry while the hold is still active creates a new attempt.
    const init2 = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
    });
    expect(init2.status).toBe(201);
    const payment2 = (init2.body as any).data.payment;
    expect(payment2.id).not.toBe(payment1.id);

    // Only one payment may be pending at a time.
    const pending = await prisma.payment.findMany({
      where: { bookingId: booking.id, status: { in: ['INITIATED', 'PENDING'] } },
    });
    expect(pending).toHaveLength(1);
    expect(pending[0]!.id).toBe(payment2.id);
  });

  it('flags an extra payment for refund when an earlier attempt succeeds after a retry', async () => {
    const booking = await createBooking();
    const init1 = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
    });
    const payment1 = (init1.body as any).data.payment;
    // Simulate the first attempt becoming timed-out/unknown.
    await prisma.payment.update({ where: { id: payment1.id }, data: { status: 'UNKNOWN' } });

    const init2 = await api('POST', '/payments/initiate', fixtures.token, {
      bookingId: booking.id,
    });
    const payment2 = (init2.body as any).data.payment;

    // Retry succeeds and confirms the booking.
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment2.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('CONFIRMED');

    // The earlier attempt now succeeds late -> flagged for refund.
    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment1.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const p1 = await prisma.payment.findUnique({ where: { id: payment1.id } });
    expect(p1?.status).toBe('SUCCEEDED');
    expect(p1?.reconciliationRequired).toBe(true);
    const refunds = await prisma.refundRequest.findMany({ where: { paymentId: payment1.id } });
    expect(refunds.length).toBe(1);
  });

  it('handles a simultaneous callback and status check without duplicating tickets', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    const payload = {
      checkoutRequestId: payment.checkoutRequestId,
      resultCode: 0,
      amount: 1500,
      phone: fixtures.user.phone,
    };
    await Promise.all([
      fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
      api('POST', `/payments/${payment.id}/status`, fixtures.token),
    ]);
    const tickets = await prisma.ticket.findMany({ where: { bookingId: booking.id } });
    expect(tickets).toHaveLength(1);
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).toBe('CONFIRMED');
  });

  it('late payment where another user took the seat is flagged and does not confirm', async () => {
    const booking = await createBooking();
    const init = await api('POST', '/payments/initiate', fixtures.token, { bookingId: booking.id });
    const payment = (init.body as any).data.payment;
    // Expire the hold so another user can take the seat.
    await prisma.booking.update({
      where: { id: booking.id },
      data: { holdExpiresAt: new Date(Date.now() - 1000) },
    });
    await prisma.seatAllocation.updateMany({
      where: { bookingId: booking.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const otherBookingRes = await api('POST', '/bookings', fixtures.otherToken, {
      idempotencyKey: crypto.randomUUID(),
      passengers: [{ fullName: 'Other Passenger' }],
      legs: [
        {
          tripId: fixtures.trip.id,
          boardingLocationId: fixtures.nairobi.id,
          alightingLocationId: fixtures.kisumu.id,
          seatIds: ['s1'],
        },
      ],
    });
    expect(otherBookingRes.status).toBe(201);

    await fetch(`${baseUrl}${CALLBACK_URL_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: payment.checkoutRequestId,
        resultCode: 0,
        amount: 1500,
        phone: fixtures.user.phone,
      }),
    });
    const detail = await api('GET', `/bookings/${booking.id}`, fixtures.token);
    expect((detail.body as any).data.status).not.toBe('CONFIRMED');
    const p = await prisma.payment.findUnique({ where: { id: payment.id } });
    expect(p?.latePayment).toBe(true);
    expect(p?.reconciliationRequired).toBe(true);
  });
});

async function expireHold() {
  // no-op placeholder; expiry handled by timestamps
}
