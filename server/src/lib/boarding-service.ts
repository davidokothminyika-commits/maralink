/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import { assertCompanyApprovedForWork } from './company-access';

type Db = PrismaClient | Prisma.TransactionClient;

export interface ManifestTicketEntry {
  ticketId: string;
  ticketReference: string;
  bookingReference: string;
  passengerName: string;
  seatLabel: string;
  boardingStop: string;
  alightingStop: string;
  tripId: string;
  bookingLegId: string;
  tokenHash: string;
  status: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
}

export interface ManifestPayload {
  manifestId: string;
  tripId: string;
  companyId: string;
  version: number;
  issuedAt: string;
  expiresAt: string;
  isAuthoritative: boolean;
  trip: {
    route: string;
    departureAt: string;
    operator: string;
    vehicle: string;
    from: string;
    to: string;
  };
  totals: { booked: number; boarded: number };
  tickets: ManifestTicketEntry[];
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function hashTicketToken(token: string): string {
  return sha256Hex(token);
}

export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalize(obj[k])).join(',') + '}';
}

export function signManifestPayload(
  payload: ManifestPayload,
  privateKey: crypto.KeyObject,
): { signature: string; payloadHash: string } {
  const canonical = canonicalize(payload);
  const payloadHash = sha256Hex(canonical);
  const signature = crypto
    .sign(null, Buffer.from(canonical, 'utf8'), privateKey)
    .toString('base64');
  return { signature, payloadHash };
}

export function verifyManifestPayload(
  payload: ManifestPayload,
  signature: string,
  publicKeyBase64: string,
): boolean {
  try {
    const canonical = canonicalize(payload);
    const pub = crypto.createPublicKey({
      key: Buffer.from(publicKeyBase64, 'base64'),
      format: 'der',
      type: 'spki',
    });
    return crypto.verify(
      null,
      Buffer.from(canonical, 'utf8'),
      pub,
      Buffer.from(signature, 'base64'),
    );
  } catch {
    return false;
  }
}

async function getTripOrThrow(prisma: Db, tripId: string) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      company: true,
      route: { include: { originLocation: true, destinationLocation: true } },
      vehicle: true,
      stops: { include: { location: true }, orderBy: { sequence: 'asc' } },
    },
  });
  if (!trip) throw new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404);
  return trip as any;
}

async function assertTripAccess(
  prisma: Db,
  ctx: { userId: string; role: string; companyId?: string },
  trip: any,
  action: 'scan' | 'issue' | 'view',
) {
  if (ctx.role === 'ADMINISTRATOR') {
    if (action === 'view') return;
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      'Maralink administrators may view boarding data but may not scan',
      403,
    );
  }
  if (!ctx.companyId || ctx.companyId !== trip.companyId) {
    throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not have access to this trip', 403);
  }
  await assertCompanyApprovedForWork(prisma, ctx.companyId);
  if (ctx.role === 'OPERATIONS') return;
  if (ctx.role === 'BOARDING') {
    if (action === 'issue')
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        'Only an operator administrator may issue a manifest',
        403,
      );
    const assignment = await prisma.tripAssignment.findFirst({
      where: { tripId: trip.id, userId: ctx.userId, active: true, role: 'BOARDING' },
    });
    if (!assignment)
      throw new AppError(ERROR_CODES.FORBIDDEN, 'You are not assigned to this trip', 403);
    return;
  }
  throw new AppError(
    ERROR_CODES.FORBIDDEN,
    'You do not have permission to perform this action',
    403,
  );
}

function getBoardingScanCutoffHours(): number {
  const raw = process.env.BOARDING_SCAN_CUTOFF_HOURS;
  if (raw === undefined || raw === '') return 2;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 2;
  return Math.floor(n);
}

async function getManifestConfigHours(prisma: Db): Promise<number> {
  // UNAPPROVED DEFAULT: 12 hours after departure.
  const cfg = await (prisma as any).systemConfiguration
    .findUnique({ where: { key: 'boarding_manifest_validity_hours' } })
    .catch(() => null);
  const raw = (cfg?.value as any)?.hours;
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0 && n <= 168) return n;
  return 12;
}

function computeManifestExpiry(tripDepartureAt: Date, configHours: number): Date {
  return new Date(tripDepartureAt.getTime() + configHours * 60 * 60 * 1000);
}

export async function buildManifestPayload(
  prisma: Db,
  tripId: string,
  manifestId: string,
  version: number,
  isAuthoritative: boolean,
  expiresAt: Date,
): Promise<ManifestPayload> {
  const trip = await getTripOrThrow(prisma, tripId);
  const tickets = await (prisma as any).ticket.findMany({
    where: { tripId, status: { in: ['ACTIVE', 'REVOKED', 'EXPIRED'] } },
    include: {
      booking: { select: { reference: true, status: true } },
      bookingLeg: {
        include: { boardingLocation: true, alightingLocation: true, allocations: true },
      },
      bookingPassenger: true,
    },
    orderBy: { createdAt: 'asc' },
  });
  const boarded = await (prisma as any).boardingEvent.count({
    where: { tripId, result: 'BOARDED' },
  });
  const activeTickets = tickets.filter((t: any) => t.booking?.status === 'CONFIRMED');
  return {
    manifestId,
    tripId: trip.id,
    companyId: trip.companyId,
    version,
    issuedAt: new Date().toISOString(),
    expiresAt: expiresAt.toISOString(),
    isAuthoritative,
    trip: {
      route: `${trip.route.originLocation.name} to ${trip.route.destinationLocation.name}`,
      departureAt: trip.departureAt.toISOString(),
      operator: trip.company.name,
      vehicle:
        trip.vehicle?.registrationNumber ??
        trip.vehicle?.plateNumber ??
        trip.vehicle?.label ??
        String(trip.vehicleId),
      from: trip.route.originLocation.name,
      to: trip.route.destinationLocation.name,
    },
    totals: { booked: activeTickets.length, boarded },
    tickets: activeTickets.map((t: any) => {
      const alloc =
        (t.bookingLeg?.allocations ?? []).find(
          (a: any) => a.bookingPassengerId === t.bookingPassengerId,
        ) ?? (t.bookingLeg?.allocations ?? [])[0];
      return {
        ticketId: t.id,
        ticketReference: t.reference,
        bookingReference: t.booking.reference,
        passengerName: t.bookingPassenger?.fullName ?? 'Passenger',
        seatLabel: alloc?.seatLabel ?? '',
        boardingStop: t.bookingLeg?.boardingLocation?.name ?? '',
        alightingStop: t.bookingLeg?.alightingLocation?.name ?? '',
        tripId: t.tripId,
        bookingLegId: t.bookingLegId,
        tokenHash: hashTicketToken(t.qrPayload),
        status: t.status,
      };
    }),
  };
}

export async function issueManifest(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  input: {
    tripId: string;
    deviceId?: string;
    devicePublicId?: string;
    isAuthoritative: boolean;
    handover?: boolean;
    handoverReason?: string;
  },
  privateKey: crypto.KeyObject,
  publicKeyBase64: string,
) {
  const trip = await getTripOrThrow(prisma, input.tripId);
  await assertTripAccess(prisma, ctx, trip, 'issue');

  const hours = await getManifestConfigHours(prisma);
  const expiresAt = computeManifestExpiry(trip.departureAt, hours);

  return prisma.$transaction(async (tx) => {
    let deviceId = input.deviceId ?? null;
    if (!deviceId && input.devicePublicId) {
      const device = await (tx as any).boardingDevice.upsert({
        where: {
          userId_devicePublicId: { userId: ctx.userId, devicePublicId: input.devicePublicId },
        },
        update: { active: true, lastSeenAt: new Date(), companyId: trip.companyId },
        create: {
          companyId: trip.companyId,
          userId: ctx.userId,
          devicePublicId: input.devicePublicId,
          active: true,
          lastSeenAt: new Date(),
        },
      });
      deviceId = device.id;
    }

    if (input.isAuthoritative) {
      const existing = await (tx as any).boardingManifest.findFirst({
        where: { tripId: trip.id, status: 'ACTIVE', isAuthoritative: true },
        orderBy: { version: 'desc' },
      });
      if (existing) {
        if (!input.handover) {
          throw new AppError(
            ERROR_CODES.CONFLICT,
            'An authoritative offline scanner is already active for this trip. Handover is required.',
            409,
          );
        }
        await (tx as any).boardingManifest.update({
          where: { id: existing.id },
          data: {
            status: 'REVOKED',
            revokedAt: new Date(),
            revokedByUserId: ctx.userId,
            revokeReason: input.handoverReason || 'Handover to another device',
          },
        });
      }
    }

    const last = await (tx as any).boardingManifest.findFirst({
      where: { tripId: trip.id },
      orderBy: { version: 'desc' },
    });
    const version = (last?.version ?? 0) + 1;
    const manifestId = crypto.randomUUID();
    const payload = await buildManifestPayload(
      tx,
      trip.id,
      manifestId,
      version,
      input.isAuthoritative,
      expiresAt,
    );
    const { signature, payloadHash } = signManifestPayload(payload, privateKey);

    const manifest = await (tx as any).boardingManifest.create({
      data: {
        id: manifestId,
        companyId: trip.companyId,
        tripId: trip.id,
        version,
        status: 'ACTIVE',
        isAuthoritative: input.isAuthoritative,
        issuedToUserId: ctx.userId,
        issuedByUserId: ctx.userId,
        deviceId,
        payload,
        payloadHash,
        signature,
        publicKey: publicKeyBase64,
        expiresAt,
      },
    });

    return { manifest, payload, signature, publicKey: publicKeyBase64 };
  });
}

export async function getLatestManifest(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  tripId: string,
) {
  const trip = await getTripOrThrow(prisma, tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  const manifest = await (prisma as any).boardingManifest.findFirst({
    where: { tripId },
    orderBy: { version: 'desc' },
  });
  if (!manifest) throw new AppError(ERROR_CODES.NOT_FOUND, 'Manifest not found', 404);
  return manifest;
}

export async function listTripManifests(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  tripId: string,
) {
  const trip = await getTripOrThrow(prisma, tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  return (prisma as any).boardingManifest.findMany({
    where: { tripId },
    orderBy: { version: 'desc' },
  });
}

function resultFromTicket(ticket: any, tripId: string): { result: any; reasonCode: string } | null {
  if (!ticket) return { result: 'TICKET_NOT_FOUND', reasonCode: 'TICKET_NOT_FOUND' };
  if (ticket.tripId !== tripId) return { result: 'WRONG_TRIP', reasonCode: 'WRONG_TRIP' };
  if (ticket.status === 'REVOKED') return { result: 'REVOKED', reasonCode: 'REVOKED' };
  if (ticket.status === 'EXPIRED')
    return { result: 'EXPIRED_MANIFEST', reasonCode: 'TICKET_EXPIRED' };
  if (ticket.booking?.status !== 'CONFIRMED')
    return { result: 'CANCELLED', reasonCode: 'BOOKING_NOT_CONFIRMED' };
  return null;
}

export async function scanTicketOnline(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  input: {
    tripId: string;
    mode: 'qr' | 'reference';
    token?: string;
    ticketReference?: string;
    deviceId?: string;
    localEventId?: string;
    scannedAt?: Date;
  },
  ticketSigningKey: Buffer,
) {
  const trip = await getTripOrThrow(prisma, input.tripId);
  await assertTripAccess(prisma, ctx, trip, 'scan');
  let resolvedDeviceId: string | null = null;
  if (input.deviceId) {
    const dev = await (prisma as any).boardingDevice.findUnique({
      where: { userId_devicePublicId: { userId: ctx.userId, devicePublicId: input.deviceId } },
    });
    resolvedDeviceId = dev?.id ?? null;
  }

  // Find ticket by reference (manual entry) or token.
  let ticket: any = null;
  let invalidToken = false;
  if (input.mode === 'reference') {
    if (!input.ticketReference)
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'ticketReference is required', 400);
    if (input.token)
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        'token is not allowed for manual reference entry',
        400,
      );
    ticket = await (prisma as any).ticket.findUnique({
      where: { reference: input.ticketReference.trim() },
      include: {
        booking: true,
        bookingPassenger: true,
        bookingLeg: { include: { allocations: true } },
      },
    });
  } else {
    if (!input.token)
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'token is required for QR scans', 400);
    if (input.ticketReference)
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        'ticketReference is not allowed for QR scans',
        400,
      );
    try {
      const { jwtVerify } = await import('jose');
      await jwtVerify(input.token, new Uint8Array(ticketSigningKey));
      ticket = await (prisma as any).ticket.findFirst({
        where: { qrPayload: input.token },
        include: {
          booking: true,
          bookingPassenger: true,
          bookingLeg: { include: { allocations: true } },
        },
      });
      if (!ticket) invalidToken = true;
    } catch {
      invalidToken = true;
    }
  }

  const now = new Date();
  const scannedAt = input.scannedAt ?? now;

  const scanCutoffHours = getBoardingScanCutoffHours();
  const scanCutoffAt = new Date(trip.departureAt.getTime() + scanCutoffHours * 60 * 60 * 1000);
  if (now.getTime() > scanCutoffAt.getTime()) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      `Boarding scans are closed for this trip (${scanCutoffHours} hour(s) after departure)`,
      422,
    );
  }

  if (input.localEventId && resolvedDeviceId) {
    const existingEvent = await (prisma as any).boardingEvent.findUnique({
      where: {
        deviceId_localEventId: { deviceId: resolvedDeviceId, localEventId: input.localEventId },
      },
    });
    if (existingEvent) return existingEvent;
  }

  const invalid = invalidToken
    ? { result: 'INVALID_TOKEN', reasonCode: 'INVALID_TOKEN' }
    : resultFromTicket(ticket, trip.id);
  if (invalid) {
    return (prisma as any).boardingEvent.create({
      data: {
        companyId: trip.companyId,
        tripId: trip.id,
        ticketId: ticket?.id ?? null,
        bookingId: ticket?.bookingId ?? null,
        bookingLegId: ticket?.bookingLegId ?? null,
        localEventId: input.localEventId ?? null,
        deviceId: resolvedDeviceId,
        staffUserId: ctx.userId,
        ticketReference: ticket?.reference ?? input.ticketReference ?? null,
        seatLabel:
          ticket?.bookingLeg?.allocations?.find(
            (a: any) => a.bookingPassengerId === ticket.bookingPassengerId,
          )?.seatLabel ?? null,
        passengerName: ticket?.bookingPassenger?.fullName ?? null,
        result: invalid.result,
        reasonCode: invalid.reasonCode,
        source: 'ONLINE',
        scannedAt,
        syncedAt: now,
      },
    });
  }

  return prisma.$transaction(async (tx) => {
    if (input.localEventId && input.deviceId) {
      const existingEvent = await (tx as any).boardingEvent.findUnique({
        where: {
          deviceId_localEventId: { deviceId: input.deviceId, localEventId: input.localEventId },
        },
      });
      if (existingEvent) return existingEvent;
    }
    const already = await (tx as any).boardingEvent.findFirst({
      where: { ticketId: ticket.id, result: 'BOARDED' },
    });
    const result = already ? 'ALREADY_BOARDED' : 'BOARDED';
    const reasonCode = already ? 'ALREADY_BOARDED' : 'BOARDED';
    return (tx as any).boardingEvent.create({
      data: {
        companyId: trip.companyId,
        tripId: trip.id,
        ticketId: ticket.id,
        bookingId: ticket.bookingId,
        bookingLegId: ticket.bookingLegId,
        localEventId: input.localEventId ?? null,
        deviceId: resolvedDeviceId,
        staffUserId: ctx.userId,
        ticketReference: ticket.reference,
        seatLabel:
          ticket.bookingLeg?.allocations?.find(
            (a: any) => a.bookingPassengerId === ticket.bookingPassengerId,
          )?.seatLabel ?? null,
        passengerName: ticket.bookingPassenger?.fullName ?? null,
        result,
        reasonCode,
        source: 'ONLINE',
        scannedAt,
        syncedAt: now,
      },
    });
  });
}

export async function syncOfflineEvents(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  input: {
    tripId: string;
    deviceId?: string;
    events: Array<{
      localEventId: string;
      tokenHash?: string;
      ticketReference?: string;
      scannedAt: string;
      result?: string;
    }>;
  },
) {
  const trip = await getTripOrThrow(prisma, input.tripId);
  await assertTripAccess(prisma, ctx, trip, 'scan');
  const results: any[] = [];
  let resolvedDeviceId: string | null = null;
  if (input.deviceId) {
    const dev = await (prisma as any).boardingDevice.findUnique({
      where: { userId_devicePublicId: { userId: ctx.userId, devicePublicId: input.deviceId } },
    });
    resolvedDeviceId = dev?.id ?? null;
  }

  for (const ev of input.events) {
    if (resolvedDeviceId) {
      const existing = await (prisma as any).boardingEvent.findUnique({
        where: {
          deviceId_localEventId: { deviceId: resolvedDeviceId, localEventId: ev.localEventId },
        },
      });
      if (existing) {
        results.push(existing);
        continue;
      }
    }

    let ticket: any = null;
    if (ev.ticketReference) {
      ticket = await (prisma as any).ticket.findUnique({
        where: { reference: ev.ticketReference },
        include: {
          booking: true,
          bookingPassenger: true,
          bookingLeg: { include: { allocations: true } },
        },
      });
    } else if (ev.tokenHash) {
      // find by hash - scan tickets for trip
      const tickets = await (prisma as any).ticket.findMany({
        where: { tripId: trip.id },
        include: {
          booking: true,
          bookingPassenger: true,
          bookingLeg: { include: { allocations: true } },
        },
      });
      ticket = tickets.find((t: any) => hashTicketToken(t.qrPayload) === ev.tokenHash) ?? null;
    }

    const invalid = resultFromTicket(ticket, trip.id);
    const now = new Date();
    const scannedAt = new Date(ev.scannedAt);

    if (invalid) {
      const created = await (prisma as any).boardingEvent
        .create({
          data: {
            companyId: trip.companyId,
            tripId: trip.id,
            ticketId: ticket?.id ?? null,
            bookingId: ticket?.bookingId ?? null,
            bookingLegId: ticket?.bookingLegId ?? null,
            localEventId: ev.localEventId,
            deviceId: resolvedDeviceId,
            staffUserId: ctx.userId,
            ticketReference: ticket?.reference ?? ev.ticketReference ?? null,
            seatLabel:
              ticket?.bookingLeg?.allocations?.find(
                (a: any) => a.bookingPassengerId === ticket.bookingPassengerId,
              )?.seatLabel ?? null,
            passengerName: ticket?.bookingPassenger?.fullName ?? null,
            result: invalid.result,
            reasonCode: invalid.reasonCode,
            source: 'OFFLINE_SYNC',
            scannedAt,
            syncedAt: now,
          },
        })
        .catch(async (e: any) => {
          if (e?.code === 'P2002' && resolvedDeviceId)
            return (prisma as any).boardingEvent.findUnique({
              where: {
                deviceId_localEventId: {
                  deviceId: resolvedDeviceId,
                  localEventId: ev.localEventId,
                },
              },
            });
          throw e;
        });
      results.push(created);
      continue;
    }

    const created = await prisma
      .$transaction(async (tx) => {
        if (resolvedDeviceId) {
          const existing = await (tx as any).boardingEvent.findUnique({
            where: {
              deviceId_localEventId: { deviceId: resolvedDeviceId, localEventId: ev.localEventId },
            },
          });
          if (existing) return existing;
        }
        const already = await (tx as any).boardingEvent.findFirst({
          where: { ticketId: ticket.id, result: 'BOARDED' },
        });
        const result = already ? 'DUPLICATE_CONFLICT' : 'BOARDED';
        const reasonCode = already ? 'ALREADY_BOARDED_BY_ANOTHER_DEVICE' : 'BOARDED';
        return (tx as any).boardingEvent.create({
          data: {
            companyId: trip.companyId,
            tripId: trip.id,
            ticketId: ticket.id,
            bookingId: ticket.bookingId,
            bookingLegId: ticket.bookingLegId,
            localEventId: ev.localEventId,
            deviceId: resolvedDeviceId,
            staffUserId: ctx.userId,
            ticketReference: ticket.reference,
            seatLabel:
              ticket.bookingLeg?.allocations?.find(
                (a: any) => a.bookingPassengerId === ticket.bookingPassengerId,
              )?.seatLabel ?? null,
            passengerName: ticket.bookingPassenger?.fullName ?? null,
            result,
            reasonCode,
            source: 'OFFLINE_SYNC',
            scannedAt,
            syncedAt: now,
          },
        });
      })
      .catch(async (e: any) => {
        if (e?.code === 'P2002' && resolvedDeviceId)
          return (prisma as any).boardingEvent.findUnique({
            where: {
              deviceId_localEventId: { deviceId: resolvedDeviceId, localEventId: ev.localEventId },
            },
          });
        throw e;
      });
    results.push(created);
  }

  return results;
}

export async function listBoardingEvents(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  tripId: string,
) {
  const trip = await getTripOrThrow(prisma, tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  return (prisma as any).boardingEvent.findMany({
    where: { tripId },
    orderBy: { scannedAt: 'desc' },
    take: 200,
  });
}

export async function listTripPassengers(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  tripId: string,
) {
  const trip = await getTripOrThrow(prisma, tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  const tickets = await (prisma as any).ticket.findMany({
    where: { tripId },
    include: {
      booking: { include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } } },
      bookingPassenger: true,
      bookingLeg: { include: { allocations: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
  const boarded = await (prisma as any).boardingEvent.findMany({
    where: { tripId, result: 'BOARDED' },
    select: { ticketId: true },
  });
  const boardedSet = new Set(boarded.map((b: any) => b.ticketId));
  return tickets.map((t: any) => {
    const seatLabel =
      t.bookingLeg?.allocations?.find((a: any) => a.bookingPassengerId === t.bookingPassengerId)
        ?.seatLabel ?? null;
    return {
      ticketId: t.id,
      ticketReference: t.reference,
      passengerName: t.bookingPassenger?.fullName ?? null,
      seatLabel,
      paymentStatus:
        t.booking?.payments?.[0]?.status ??
        (t.booking?.status === 'CONFIRMED' ? 'PAID' : 'UNKNOWN'),
      bookingStatus: t.booking?.status ?? null,
      boarded: boardedSet.has(t.id),
    };
  });
}

export async function resolveConflict(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  input: { eventId: string; resolutionNote: string },
) {
  const event = await (prisma as any).boardingEvent.findUnique({ where: { id: input.eventId } });
  if (!event) throw new AppError(ERROR_CODES.NOT_FOUND, 'Boarding event not found', 404);
  const trip = await getTripOrThrow(prisma, event.tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  if (ctx.role !== 'OPERATIONS')
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      'Only an operator administrator may resolve conflicts',
      403,
    );
  return (prisma as any).boardingEvent.update({
    where: { id: input.eventId },
    data: {
      conflictResolvedAt: new Date(),
      conflictResolvedByUserId: ctx.userId,
      resolutionNote: input.resolutionNote,
    },
  });
}

export async function getBoardingSummary(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  tripId: string,
) {
  const trip = await getTripOrThrow(prisma, tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  const [total, boarded, conflicts] = await Promise.all([
    (prisma as any).ticket.count({
      where: { tripId, status: 'ACTIVE', booking: { status: 'CONFIRMED' } },
    }),
    (prisma as any).boardingEvent.count({ where: { tripId, result: 'BOARDED' } }),
    (prisma as any).boardingEvent.count({
      where: { tripId, result: 'DUPLICATE_CONFLICT', conflictResolvedAt: null },
    }),
  ]);
  const lastScan = await (prisma as any).boardingEvent.findFirst({
    where: { tripId },
    orderBy: { scannedAt: 'desc' },
  });
  return { tripId, total, boarded, conflicts, lastScan };
}

export async function listConflicts(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  tripId: string,
) {
  const trip = await getTripOrThrow(prisma, tripId);
  await assertTripAccess(prisma, ctx, trip, 'view');
  return (prisma as any).boardingEvent.findMany({
    where: { tripId, result: 'DUPLICATE_CONFLICT' },
    orderBy: { scannedAt: 'desc' },
  });
}

export async function listBoardingTrips(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
) {
  if (
    ctx.role === 'BOARDING' ||
    ctx.role === 'OPERATIONS' ||
    ctx.role === 'BOARDING'
  ) {
    if (ctx.companyId) await assertCompanyApprovedForWork(prisma, ctx.companyId);
  }
  if (ctx.role === 'BOARDING') {
    const assignments = await (prisma as any).tripAssignment.findMany({
      where: {
        userId: ctx.userId,
        active: true,
        role: 'BOARDING',
        trip: { status: { in: ['PUBLISHED'] } },
      },
      include: {
        trip: {
          include: {
            route: { include: { originLocation: true, destinationLocation: true } },
            vehicle: true,
          },
        },
      },
      orderBy: { trip: { departureAt: 'asc' } },
    });
    return assignments.map((a: any) => ({
      id: a.trip.id,
      companyId: a.trip.companyId,
      departureAt: a.trip.departureAt,
      status: a.trip.status,
      routeName: `${a.trip.route.originLocation.name} to ${a.trip.route.destinationLocation.name}`,
      origin: a.trip.route.originLocation.name,
      destination: a.trip.route.destinationLocation.name,
      vehicleRegistration:
        a.trip.vehicle?.registrationNumber ??
        a.trip.vehicle?.plateNumber ??
        a.trip.vehicle?.label ??
        '',
    }));
  }
  if (ctx.role === 'OPERATIONS') {
    if (!ctx.companyId) throw new AppError(ERROR_CODES.FORBIDDEN, 'Company context required', 403);
    const trips = await (prisma as any).trip.findMany({
      where: { companyId: ctx.companyId, status: { in: ['PUBLISHED'] } },
      include: {
        route: { include: { originLocation: true, destinationLocation: true } },
        vehicle: true,
      },
      orderBy: { departureAt: 'asc' },
      take: 100,
    });
    return trips.map((t: any) => ({
      id: t.id,
      companyId: t.companyId,
      departureAt: t.departureAt,
      status: t.status,
      routeName: `${t.route.originLocation.name} to ${t.route.destinationLocation.name}`,
      origin: t.route.originLocation.name,
      destination: t.route.destinationLocation.name,
      vehicleRegistration:
        t.vehicle?.registrationNumber ?? t.vehicle?.plateNumber ?? t.vehicle?.label ?? '',
    }));
  }
  if (ctx.role === 'ADMINISTRATOR') {
    const trips = await (prisma as any).trip.findMany({
      where: { status: { in: ['PUBLISHED'] } },
      include: {
        route: { include: { originLocation: true, destinationLocation: true } },
        vehicle: true,
        company: true,
      },
      orderBy: { departureAt: 'asc' },
      take: 100,
    });
    return trips.map((t: any) => ({
      id: t.id,
      companyId: t.companyId,
      departureAt: t.departureAt,
      status: t.status,
      routeName: `${t.route.originLocation.name} to ${t.route.destinationLocation.name}`,
      origin: t.route.originLocation.name,
      destination: t.route.destinationLocation.name,
      vehicleRegistration:
        t.vehicle?.registrationNumber ?? t.vehicle?.plateNumber ?? t.vehicle?.label ?? '',
      companyName: t.company?.name,
    }));
  }
  throw new AppError(
    ERROR_CODES.FORBIDDEN,
    'You do not have permission to view boarding trips',
    403,
  );
}

export async function previewTicketScan(
  prisma: PrismaClient,
  ctx: { userId: string; role: string; companyId?: string },
  input: { tripId: string; mode: 'qr' | 'reference'; token?: string; ticketReference?: string },
  ticketSigningKey: Buffer,
) {
  const trip = await getTripOrThrow(prisma, input.tripId);
  await assertTripAccess(prisma, ctx, trip, 'scan');

  let ticket: any = null;
  let invalidToken = false;
  if (input.mode === 'reference') {
    if (!input.ticketReference)
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'ticketReference is required', 400);
    ticket = await (prisma as any).ticket.findUnique({
      where: { reference: input.ticketReference.trim() },
      include: {
        booking: { include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } } },
        bookingPassenger: true,
        bookingLeg: { include: { allocations: true } },
        trip: {
          include: {
            route: { include: { originLocation: true, destinationLocation: true } },
            vehicle: true,
          },
        },
      },
    });
  } else {
    if (!input.token)
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'token is required for QR scans', 400);
    try {
      const { jwtVerify } = await import('jose');
      await jwtVerify(input.token, new Uint8Array(ticketSigningKey));
      ticket = await (prisma as any).ticket.findFirst({
        where: { qrPayload: input.token },
        include: {
          booking: { include: { payments: { orderBy: { createdAt: 'desc' }, take: 1 } } },
          bookingPassenger: true,
          bookingLeg: { include: { allocations: true } },
          trip: {
            include: {
              route: { include: { originLocation: true, destinationLocation: true } },
              vehicle: true,
            },
          },
        },
      });
      if (!ticket) invalidToken = true;
    } catch {
      invalidToken = true;
    }
  }

  if (invalidToken || !ticket) {
    return {
      result: 'INVALID_TOKEN',
      reasonCode: 'INVALID_TOKEN',
      canConfirm: false,
      ticket: null,
      actualTrip: null,
    };
  }

  const seatLabel =
    ticket.bookingLeg?.allocations?.find(
      (a: any) => a.bookingPassengerId === ticket.bookingPassengerId,
    )?.seatLabel ?? null;
  const paymentStatus =
    ticket.booking?.payments?.[0]?.status ??
    (ticket.booking?.status === 'CONFIRMED' ? 'PAID' : 'UNKNOWN');
  const baseTicket = {
    ticketId: ticket.id,
    ticketReference: ticket.reference,
    passengerName: ticket.bookingPassenger?.fullName ?? null,
    seatLabel,
    routeName: `${trip.route.originLocation.name} to ${trip.route.destinationLocation.name}`,
    departureAt: trip.departureAt,
    paymentStatus,
  };

  if (ticket.tripId !== trip.id) {
    let actualTrip = null;
    // Only show actual trip if same company
    if (ticket.trip?.companyId === trip.companyId) {
      actualTrip = {
        tripId: ticket.trip.id,
        routeName: `${ticket.trip.route.originLocation.name} to ${ticket.trip.route.destinationLocation.name}`,
        departureAt: ticket.trip.departureAt,
        vehicleRegistration:
          ticket.trip.vehicle?.registrationNumber ??
          ticket.trip.vehicle?.plateNumber ??
          ticket.trip.vehicle?.label ??
          '',
      };
    }
    return {
      result: 'WRONG_TRIP',
      reasonCode: 'WRONG_TRIP',
      canConfirm: false,
      ticket: { ...baseTicket, tripId: ticket.tripId },
      actualTrip,
    };
  }

  if (ticket.status === 'REVOKED')
    return {
      result: 'REVOKED',
      reasonCode: 'REVOKED',
      canConfirm: false,
      ticket: baseTicket,
      actualTrip: null,
    };
  if (ticket.status === 'EXPIRED')
    return {
      result: 'EXPIRED',
      reasonCode: 'TICKET_EXPIRED',
      canConfirm: false,
      ticket: baseTicket,
      actualTrip: null,
    };
  if (ticket.booking?.status !== 'CONFIRMED')
    return {
      result: 'CANCELLED',
      reasonCode: 'BOOKING_NOT_CONFIRMED',
      canConfirm: false,
      ticket: baseTicket,
      actualTrip: null,
    };

  const already = await (prisma as any).boardingEvent.findFirst({
    where: { ticketId: ticket.id, result: 'BOARDED' },
  });
  if (already)
    return {
      result: 'ALREADY_BOARDED',
      reasonCode: 'ALREADY_BOARDED',
      canConfirm: false,
      ticket: baseTicket,
      actualTrip: null,
    };

  return {
    result: 'VALID',
    reasonCode: 'READY_TO_BOARD',
    canConfirm: true,
    ticket: baseTicket,
    actualTrip: null,
  };
}


