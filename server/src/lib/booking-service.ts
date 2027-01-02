/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError } from './errors';
import { ERROR_CODES } from '@maralink/shared';
import { bookingCutoffAt, boardingDepartureAt, nairobiDateString, nairobiDayRange } from './departure-time';
import type { SessionContext } from './auth.service';
import { getBookingConfig } from './booking-config';

export type SeatKind = 'PASSENGER' | 'DRIVER' | 'CREW';

export interface LayoutSeat {
  id: string;
  label: string;
  kind: SeatKind;
  row?: number;
  column?: number;
}

export function normalizeSeatLayout(layoutJson: unknown): LayoutSeat[] {
  const raw = Array.isArray(layoutJson)
    ? layoutJson
    : layoutJson && typeof layoutJson === 'object' && Array.isArray((layoutJson as any).seats)
      ? (layoutJson as any).seats
      : [];

  const seats: LayoutSeat[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const idValue = (item as any).id ?? (item as any).seatId;
    const id = typeof idValue === 'string' && idValue.trim() ? idValue.trim() : `s${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const labelValue = (item as any).label ?? id;
    const label = typeof labelValue === 'string' && labelValue.trim() ? labelValue.trim() : id;
    const rawKind = String(
      (item as any).kind ?? (item as any).type ?? (item as any).role ?? 'PASSENGER',
    ).toUpperCase();
    const kind: SeatKind =
      rawKind === 'DRIVER' || rawKind === 'CREW' ? (rawKind as SeatKind) : 'PASSENGER';
    const row = typeof (item as any).row === 'number' ? (item as any).row : undefined;
    const column = typeof (item as any).column === 'number' ? (item as any).column : undefined;
    seats.push({ id, label, kind, row, column });
  }
  return seats;
}

export interface LegRequest {
  tripId: string;
  boardingLocationId: string;
  alightingLocationId: string;
  seatIds: string[];
}

export interface PassengerRequest {
  fullName: string;
  phone?: string;
}

export interface CreateBookingInput {
  idempotencyKey: string;
  passengers: PassengerRequest[];
  legs: LegRequest[];
  returnLegs?: LegRequest[];
}

type Db = PrismaClient | Prisma.TransactionClient;

interface ResolvedLeg {
  tripId: string;
  companyId: string;
  seatLayoutId: string;
  departureAt: Date;
  routeId: string;
  boardingLocationId: string;
  alightingLocationId: string;
  boardingSequence: number;
  alightingSequence: number;
  rangeStart: number;
  rangeEnd: number;
  fareId: string;
  operatorFare: Prisma.Decimal;
  currency: string;
  fareSnapshot: Prisma.InputJsonValue;
  seats: Array<{ id: string; label: string }>;
}

interface TripWithRelations {
  id: string;
  companyId: string;
  routeId: string;
  seatLayoutId: string;
  departureAt: Date;
  status: string;
  company: { id: string; name: string; status: string };
  route: {
    id: string;
    companyId: string;
    status: string;
    segmentSalesEnabled: boolean;
    originLocationId: string;
    destinationLocationId: string;
  };
  seatLayout: { id: string; name: string; version: number; capacity: number; layout: unknown };
  stops: Array<{
    locationId: string;
    sequence: number;
    scheduledDepartureAt: Date | null;
    scheduledArrivalAt: Date | null;
    location?: { id: string; name: string; status: string };
  }>;
}

const activeAllocationWhere = (now: Date) => ({
  OR: [{ status: 'CONFIRMED' as const }, { status: 'HELD' as const, expiresAt: { gt: now } }],
});

export function serializeBooking(booking: any) {
  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    holdExpiresAt: booking.holdExpiresAt?.toISOString?.() ?? booking.holdExpiresAt,
    totalAmount: String(booking.totalAmount),
    currency: booking.currency,
    createdAt: booking.createdAt?.toISOString?.() ?? booking.createdAt,
    legs: (booking.legs ?? []).map((leg: any) => ({
      id: leg.id,
      tripId: leg.tripId,
      companyId: leg.companyId,
      operatorName: leg.company?.name ?? null,
      seatLayoutId: leg.seatLayoutId,
      boardingLocationId: leg.boardingLocationId,
      alightingLocationId: leg.alightingLocationId,
      boardingLocationName: leg.boardingLocation?.name ?? null,
      alightingLocationName: leg.alightingLocation?.name ?? null,
      boardingLocationCode: (leg.boardingLocation as any)?.code ?? null,
      alightingLocationCode: (leg.alightingLocation as any)?.code ?? null,
      boardingLocationCountry: (leg.boardingLocation as any)?.country ?? null,
      alightingLocationCountry: (leg.alightingLocation as any)?.country ?? null,
      boardingSequence: leg.boardingSequence,
      alightingSequence: leg.alightingSequence,
      departureAt: leg.departureAt?.toISOString?.() ?? leg.departureAt,
      fareId: leg.fareId,
      operatorFare: String(leg.operatorFare),
      totalAmount: String(leg.totalAmount),
      currency: leg.currency,
      fareSnapshot: leg.fareSnapshot,
      status: leg.status,
      allocations: (leg.allocations ?? []).map((a: any) => ({
        id: a.id,
        seatId: a.seatId,
        seatLabel: a.seatLabel,
        bookingPassengerId: a.bookingPassengerId,
        status: a.status,
        expiresAt: a.expiresAt?.toISOString?.() ?? a.expiresAt,
        rangeStart: a.rangeStart,
        rangeEnd: a.rangeEnd,
      })),
    })),
    passengers: (booking.passengers ?? []).map((p: any) => ({
      id: p.id,
      fullName: p.fullName,
      phone: p.phone,
    })),
    tickets: (booking.tickets ?? []).map((ticket: any) => ({
      id: ticket.id,
      reference: ticket.reference,
      status: ticket.status,
      bookingLegId: ticket.bookingLegId,
      bookingPassengerId: ticket.bookingPassengerId,
      qrPayload: ticket.qrPayload,
      issuedAt: ticket.issuedAt?.toISOString?.() ?? ticket.issuedAt ?? null,
    })),
    payments: (booking.payments ?? []).map((payment: any) => ({
      id: payment.id,
      provider: payment.provider,
      status: payment.status,
      amount: String(payment.amount),
      currency: payment.currency,
      providerReceipt: payment.providerReceipt,
      failureReason: payment.failureReason,
      latePayment: payment.latePayment,
      createdAt: payment.createdAt?.toISOString?.() ?? payment.createdAt ?? null,
      confirmedAt: payment.confirmedAt?.toISOString?.() ?? payment.confirmedAt ?? null,
    })),
    linkedBookings: [
      ...(booking.linksFrom ?? []).map((link: any) => serializeBooking(link.toBooking)),
      ...(booking.linksTo ?? []).map((link: any) => serializeBooking(link.fromBooking)),
    ].filter(Boolean),
  };
}

const bookingInclude = {
  legs: {
    orderBy: { departureAt: 'asc' as const },
    include: {
      company: { select: { id: true, name: true } },
      boardingLocation: { select: { id: true, name: true, code: true, country: true } },
      alightingLocation: { select: { id: true, name: true, code: true, country: true } },
      allocations: {
        where: { status: { in: ['HELD', 'CONFIRMED'] as any } },
        orderBy: { seatLabel: 'asc' as const },
      },
    },
  },
  passengers: { orderBy: { createdAt: 'asc' as const } },
  tickets: { orderBy: { issuedAt: 'asc' as const } },
  payments: { orderBy: { createdAt: 'desc' as const } },
  linksFrom: {
    include: {
      toBooking: {
        include: {
          legs: {
            orderBy: { departureAt: 'asc' as const },
            include: {
              company: { select: { id: true, name: true } },
              boardingLocation: { select: { id: true, name: true } },
              alightingLocation: { select: { id: true, name: true } },
              allocations: { where: { status: { in: ['HELD', 'CONFIRMED'] as any } } },
            },
          },
          passengers: true,
        },
      },
    },
  },
  linksTo: {
    include: {
      fromBooking: {
        include: {
          legs: {
            orderBy: { departureAt: 'asc' as const },
            include: {
              company: { select: { id: true, name: true } },
              boardingLocation: { select: { id: true, name: true } },
              alightingLocation: { select: { id: true, name: true } },
              allocations: { where: { status: { in: ['HELD', 'CONFIRMED'] as any } } },
            },
          },
          passengers: true,
        },
      },
    },
  },
};

export async function expireStaleBookings(db: Db, filter?: { userId?: string }) {
  const now = new Date();
  const stale = await db.booking.findMany({
    where: {
      status: 'PENDING_PAYMENT',
      holdExpiresAt: { lte: now },
      ...(filter?.userId ? { userId: filter.userId } : {}),
    },
    select: { id: true },
  });
  if (stale.length === 0) return 0;
  const ids = stale.map((b) => b.id);
  await db.seatAllocation.updateMany({
    where: { bookingId: { in: ids }, status: 'HELD' },
    data: { status: 'EXPIRED', releasedAt: now },
  });
  await db.bookingLeg.updateMany({
    where: { bookingId: { in: ids } },
    data: { status: 'EXPIRED' },
  });
  await db.booking.updateMany({
    where: { id: { in: ids } },
    data: { status: 'EXPIRED', expiredAt: now },
  });
  return ids.length;
}

async function acquireLocks(tx: Prisma.TransactionClient, keys: string[]) {
  const uniqueSorted = Array.from(new Set(keys)).sort();
  for (const key of uniqueSorted) {
    await tx.$queryRaw`SELECT 1::int AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${key})::bigint)) AS lock`;
  }
}

function seatLockKey(tripId: string, seatId: string) {
  return `seat:${tripId}:${seatId}`;
}

export function resolveJourneyRange(
  boardingSequence: number,
  alightingSequence: number,
  segmentSalesEnabled: boolean,
  minSequence: number,
  maxSequence: number,
): { rangeStart: number; rangeEnd: number } {
  if (boardingSequence >= alightingSequence) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Alighting stop must be after boarding stop',
      400,
    );
  }
  if (!segmentSalesEnabled) {
    if (boardingSequence !== minSequence || alightingSequence !== maxSequence) {
      throw new AppError(
        ERROR_CODES.INVALID_STATE,
        'This route sells whole-trip seats only. Choose the route origin and destination.',
        422,
      );
    }
    return { rangeStart: minSequence, rangeEnd: maxSequence };
  }
  return { rangeStart: boardingSequence, rangeEnd: alightingSequence };
}

async function loadTripForBooking(db: Db, tripId: string): Promise<TripWithRelations> {
  const trip = await db.trip.findUnique({
    where: { id: tripId },
    include: {
      company: { select: { id: true, name: true, status: true, isMaralink: true } },
      route: {
        select: {
          id: true,
          companyId: true,
          status: true,
          segmentSalesEnabled: true,
          originLocationId: true,
          destinationLocationId: true,
        },
      },
      seatLayout: { select: { id: true, name: true, version: true, capacity: true, layout: true } },
      stops: {
        orderBy: { sequence: 'asc' },
        include: { location: { select: { id: true, name: true, status: true } } },
      },
    },
  });
  if (!trip) throw new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404);
  // Single-company configuration: only the Maralink company is bookable.
  if (!trip.company.isMaralink) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404);
  }
  if (trip.status !== 'PUBLISHED') {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Trip is not open for booking', 422);
  }
  if (trip.company.status !== 'APPROVED') {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Operator is not approved for booking', 422);
  }
  if (trip.route.companyId !== trip.companyId) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404);
  }
  if (trip.route.status !== 'APPROVED' && trip.route.status !== 'PUBLISHED') {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Route is not approved for booking', 422);
  }
  return trip as unknown as TripWithRelations;
}

export async function resolveTripSegmentAndFare(
  db: Db,
  trip: TripWithRelations,
  boardingLocationId: string,
  alightingLocationId: string,
  now = new Date(),
) {
  const stops = trip.stops;
  if (stops.length < 2) {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Trip route has no valid stop sequence', 422);
  }
  const boarding = stops.find((s) => s.locationId === boardingLocationId);
  const alighting = stops.find((s) => s.locationId === alightingLocationId);
  if (!boarding || !alighting) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Boarding and alighting stops must be on this trip',
      400,
    );
  }
  if (boarding.location?.status !== 'APPROVED' || alighting.location?.status !== 'APPROVED') {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Stop is not approved for booking', 422);
  }

  const boardingDeparture = boardingDepartureAt(trip, boarding);
  if (now.getTime() >= bookingCutoffAt(boardingDeparture).getTime()) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      'This trip has already departed or is too close to departure for booking changes',
      422,
    );
  }

  const minSequence = Math.min(...stops.map((s) => s.sequence));
  const maxSequence = Math.max(...stops.map((s) => s.sequence));
  const range = resolveJourneyRange(
    boarding.sequence,
    alighting.sequence,
    trip.route.segmentSalesEnabled,
    minSequence,
    maxSequence,
  );

  const fare = await db.fare.findFirst({
    where: {
      companyId: trip.companyId,
      routeId: trip.routeId,
      originLocationId: boardingLocationId,
      destinationLocationId: alightingLocationId,
      status: 'APPROVED',
      AND: [
        { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
        { OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
      ],
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!fare) {
    throw new AppError(
      ERROR_CODES.INVALID_STATE,
      'No approved fare applies to this journey. Checkout is blocked.',
      422,
    );
  }

  return {
    boarding,
    alighting,
    minSequence,
    maxSequence,
    rangeStart: range.rangeStart,
    rangeEnd: range.rangeEnd,
    fare,
    seatLayout: trip.seatLayout,
  };
}

export function getOccupiedSeatIdsForRange(
  allocations: Array<{
    seatId: string;
    status: string;
    expiresAt: Date | null;
    rangeStart: number;
    rangeEnd: number;
  }>,
  rangeStart: number,
  rangeEnd: number,
  now: Date,
): string[] {
  const occupied = new Set<string>();
  for (const a of allocations) {
    const active =
      a.status === 'CONFIRMED' || (a.status === 'HELD' && !!a.expiresAt && a.expiresAt > now);
    if (!active) continue;
    const overlaps = a.rangeStart < rangeEnd && a.rangeEnd > rangeStart;
    if (overlaps) occupied.add(a.seatId);
  }
  return Array.from(occupied);
}

export async function searchTrips(
  db: PrismaClient,
  input: {
    originLocationId: string;
    destinationLocationId: string;
    date: string;
    passengers: number;
  },
  now = new Date(),
) {
  if (input.originLocationId === input.destinationLocationId) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Origin and destination must differ', 400);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.date);
  if (!match) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Date must use YYYY-MM-DD', 400);
  }
  const todayNairobi = nairobiDateString(now);
  if (input.date < todayNairobi) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Search date cannot be in the past', 400);
  }
  const { start, end } = nairobiDayRange(input.date);

  const trips = await db.trip.findMany({
    where: {
      status: 'PUBLISHED',
      departureAt: { gte: start, lt: end },
      company: { status: 'APPROVED', isMaralink: true },
      route: { status: { in: ['APPROVED', 'PUBLISHED'] } },
    },
    include: {
      company: { select: { id: true, name: true } },
      route: {
        include: {
          originLocation: { select: { id: true, name: true } },
          destinationLocation: { select: { id: true, name: true } },
        },
      },
      seatLayout: { select: { id: true, name: true, version: true, capacity: true, layout: true } },
      stops: {
        orderBy: { sequence: 'asc' },
        include: { location: { select: { id: true, name: true, status: true } } },
      },
    },
    orderBy: { departureAt: 'asc' },
  });

  const results: any[] = [];
  for (const trip of trips) {
    if (trip.companyId !== trip.route.companyId) continue;
    const tripStops = trip.stops;
    if (tripStops.length < 2) continue;
    const boarding = tripStops.find((s) => s.locationId === input.originLocationId);
    const alighting = tripStops.find((s) => s.locationId === input.destinationLocationId);
    if (!boarding || !alighting || boarding.sequence >= alighting.sequence) continue;
    if (boarding.location.status !== 'APPROVED' || alighting.location.status !== 'APPROVED')
      continue;
    const minSequence = Math.min(...tripStops.map((s) => s.sequence));
    const maxSequence = Math.max(...tripStops.map((s) => s.sequence));
    if (
      !trip.route.segmentSalesEnabled &&
      (boarding.sequence !== minSequence || alighting.sequence !== maxSequence)
    ) {
      continue;
    }

    const boardingDeparture = boardingDepartureAt(trip, boarding);
    if (now.getTime() >= bookingCutoffAt(boardingDeparture).getTime()) continue;

    const fare = await db.fare.findFirst({
      where: {
        companyId: trip.companyId,
        routeId: trip.routeId,
        originLocationId: input.originLocationId,
        destinationLocationId: input.destinationLocationId,
        status: 'APPROVED',
        AND: [
          { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
          { OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!fare) continue;

    const layoutSeats = normalizeSeatLayout(trip.seatLayout.layout);
    const passengerSeats = layoutSeats.filter((s) => s.kind === 'PASSENGER');
    const allocations = await db.seatAllocation.findMany({
      where: {
        tripId: trip.id,
        rangeStart: { lt: alighting.sequence },
        rangeEnd: { gt: boarding.sequence },
        ...activeAllocationWhere(now),
      },
      select: { seatId: true, status: true, expiresAt: true, rangeStart: true, rangeEnd: true },
    });
    const occupied = new Set(
      getOccupiedSeatIdsForRange(allocations, boarding.sequence, alighting.sequence, now),
    );
    const availableSeats = passengerSeats.filter((s) => !occupied.has(s.id)).length;
    if (availableSeats < input.passengers) continue;

    results.push({
      tripId: trip.id,
      departureAt: trip.departureAt.toISOString(),
      company: { id: trip.company.id, name: trip.company.name },
      route: {
        id: trip.route.id,
        name: trip.route.name,
        segmentSalesEnabled: trip.route.segmentSalesEnabled,
        origin: trip.route.originLocation,
        destination: trip.route.destinationLocation,
      },
      boarding: {
        locationId: boarding.locationId,
        name: boarding.location.name,
        sequence: boarding.sequence,
      },
      alighting: {
        locationId: alighting.locationId,
        name: alighting.location.name,
        sequence: alighting.sequence,
      },
      fare: {
        id: fare.id,
        amount: String(fare.amount),
        currency: fare.currency,
      },
      availableSeats,
      totalSeats: passengerSeats.length,
      tripStops: tripStops.map((s) => ({
        locationId: s.locationId,
        name: s.location.name,
        sequence: s.sequence,
      })),
      seatLayout: {
        id: trip.seatLayout.id,
        name: trip.seatLayout.name,
        version: trip.seatLayout.version,
        capacity: trip.seatLayout.capacity,
        layout: trip.seatLayout.layout,
      },
    });
  }

  return results;
}

export async function getTripAvailability(
  db: PrismaClient,
  input: { tripId: string; boardingLocationId: string; alightingLocationId: string },
  now = new Date(),
) {
  await expireStaleBookings(db);
  const trip = await loadTripForBooking(db, input.tripId);
  const resolved = await resolveTripSegmentAndFare(
    db,
    trip,
    input.boardingLocationId,
    input.alightingLocationId,
    now,
  );
  const allocations = await db.seatAllocation.findMany({
    where: {
      tripId: trip.id,
      rangeStart: { lt: resolved.rangeEnd },
      rangeEnd: { gt: resolved.rangeStart },
      ...activeAllocationWhere(now),
    },
    select: { seatId: true, status: true, expiresAt: true, rangeStart: true, rangeEnd: true },
  });
  const occupiedSeatIds = getOccupiedSeatIdsForRange(
    allocations,
    resolved.rangeStart,
    resolved.rangeEnd,
    now,
  );
  const config = await getBookingConfig(db);
  return {
    trip: {
      id: trip.id,
      departureAt: trip.departureAt.toISOString(),
      company: { id: trip.company.id, name: trip.company.name },
      route: {
        id: trip.route.id,
        segmentSalesEnabled: trip.route.segmentSalesEnabled,
        originLocationId: trip.route.originLocationId,
        destinationLocationId: trip.route.destinationLocationId,
      },
      seatLayout: {
        id: trip.seatLayout.id,
        name: trip.seatLayout.name,
        version: trip.seatLayout.version,
        capacity: trip.seatLayout.capacity,
        layout: trip.seatLayout.layout,
      },
      stops: trip.stops.map((s) => ({
        locationId: s.locationId,
        name: s.location?.name ?? s.locationId,
        sequence: s.sequence,
      })),
    },
    segment: {
      boardingLocationId: resolved.boarding.locationId,
      alightingLocationId: resolved.alighting.locationId,
      boardingSequence: resolved.boarding.sequence,
      alightingSequence: resolved.alighting.sequence,
      rangeStart: resolved.rangeStart,
      rangeEnd: resolved.rangeEnd,
    },
    fare: {
      id: resolved.fare.id,
      amount: String(resolved.fare.amount),
      currency: resolved.fare.currency,
    },
    occupiedSeatIds,
    holdDurationSeconds: config.holdDurationSeconds,
    maxActiveHoldsPerUser: config.maxActiveHoldsPerUser,
  };
}

function generateReference() {
  return `MRL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function resolveBookingLegs(
  db: Db,
  legs: LegRequest[],
  passengers: PassengerRequest[],
  now: Date,
): Promise<ResolvedLeg[]> {
  if (legs.length === 0)
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'At least one leg is required', 400);
  const resolved: ResolvedLeg[] = [];
  for (const leg of legs) {
    if (leg.seatIds.length !== passengers.length) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        'Choose one seat per passenger for every leg',
        400,
      );
    }
    if (new Set(leg.seatIds).size !== leg.seatIds.length) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Seats in a leg must be unique', 400);
    }
    const trip = await loadTripForBooking(db, leg.tripId);
    const seg = await resolveTripSegmentAndFare(
      db,
      trip,
      leg.boardingLocationId,
      leg.alightingLocationId,
      now,
    );
    const layoutSeats = normalizeSeatLayout(trip.seatLayout.layout);
    const byId = new Map(layoutSeats.map((s) => [s.id, s]));
    const chosen = leg.seatIds.map((seatId) => {
      const seat = byId.get(seatId);
      if (!seat || seat.kind !== 'PASSENGER') {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          'Selected seat is not a passenger seat on this trip',
          400,
        );
      }
      return { id: seat.id, label: seat.label };
    });
    const seatCount = new Prisma.Decimal(leg.seatIds.length);
    const totalAmount = new Prisma.Decimal(seg.fare.amount).mul(seatCount);
    resolved.push({
      tripId: trip.id,
      companyId: trip.companyId,
      seatLayoutId: trip.seatLayoutId,
      departureAt: trip.departureAt,
      routeId: trip.routeId,
      boardingLocationId: leg.boardingLocationId,
      alightingLocationId: leg.alightingLocationId,
      boardingSequence: seg.boarding.sequence,
      alightingSequence: seg.alighting.sequence,
      rangeStart: seg.rangeStart,
      rangeEnd: seg.rangeEnd,
      fareId: seg.fare.id,
      operatorFare: new Prisma.Decimal(seg.fare.amount),
      currency: seg.fare.currency,
      fareSnapshot: {
        fareId: seg.fare.id,
        routeId: trip.routeId,
        companyId: trip.companyId,
        originLocationId: leg.boardingLocationId,
        destinationLocationId: leg.alightingLocationId,
        operatorFare: String(seg.fare.amount),
        totalAmount: totalAmount.toFixed(2),
        currency: seg.fare.currency,
        policyVersion: 'phase4-v1',
        capturedAt: now.toISOString(),
      },
      seats: chosen,
    });
  }
  return resolved;
}

async function assertSeatsFreeAndExpire(
  tx: Prisma.TransactionClient,
  legs: ResolvedLeg[],
  now: Date,
) {
  for (const leg of legs) {
    for (const seat of leg.seats) {
      await tx.seatAllocation.updateMany({
        where: {
          tripId: leg.tripId,
          seatId: seat.id,
          status: 'HELD',
          expiresAt: { lte: now },
        },
        data: { status: 'EXPIRED', releasedAt: now },
      });
    }
  }
  for (const leg of legs) {
    for (const seat of leg.seats) {
      const conflict = await tx.seatAllocation.findFirst({
        where: {
          tripId: leg.tripId,
          seatId: seat.id,
          rangeStart: { lt: leg.rangeEnd },
          rangeEnd: { gt: leg.rangeStart },
          ...activeAllocationWhere(now),
        },
      });
      if (conflict) {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          `Seat ${seat.label} is no longer available for this journey. Availability has refreshed.`,
          409,
        );
      }
    }
  }
}

function isExclusionConflict(error: unknown): boolean {
  const e = error as {
    code?: string;
    message?: string;
    meta?: { code?: string; message?: string };
  };
  const text = `${e?.message ?? ''} ${e?.meta?.message ?? ''}`;
  return (
    e?.code === 'P2004' ||
    text.includes('seat_allocations_no_active_overlap') ||
    text.includes('exclusion') ||
    text.includes('23P01')
  );
}

async function createOneBooking(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    idempotencyKey: string;
    passengers: PassengerRequest[];
    legs: ResolvedLeg[];
    holdExpiresAt: Date;
    now: Date;
  },
) {
  let reference = generateReference();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const exists = await tx.booking.findUnique({ where: { reference } });
    if (!exists) break;
    reference = generateReference();
  }
  // Single-company configuration: all legs of a booking (including a return
  // journey) must belong to the single Maralink company.
  const maralinkCompany = await tx.company.findFirst({
    where: { isMaralink: true },
    select: { id: true },
  });
  if (!maralinkCompany) {
    throw new AppError(ERROR_CODES.NOT_FOUND, 'Maralink company not found', 404);
  }
  for (const leg of input.legs) {
    if (leg.companyId !== maralinkCompany.id) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'All booking legs must belong to the Maralink company',
        409,
      );
    }
  }
  const total = input.legs.reduce(
    (sum, leg) => sum.add(new Prisma.Decimal(leg.operatorFare).mul(leg.seats.length)),
    new Prisma.Decimal(0),
  );
  const booking = await tx.booking.create({
    data: {
      reference,
      userId: input.userId,
      status: 'PENDING_PAYMENT',
      idempotencyKey: input.idempotencyKey,
      holdExpiresAt: input.holdExpiresAt,
      totalAmount: total,
      currency: input.legs[0]?.currency ?? 'KES',
    },
  });

  const passengerRows = [];
  for (const p of input.passengers) {
    passengerRows.push(
      await tx.bookingPassenger.create({
        data: {
          bookingId: booking.id,
          fullName: p.fullName.trim(),
          phone: p.phone?.trim() || null,
        },
      }),
    );
  }

  for (let legIndex = 0; legIndex < input.legs.length; legIndex += 1) {
    const leg = input.legs[legIndex]!;
    const legTotal = new Prisma.Decimal(leg.operatorFare).mul(leg.seats.length);
    const bookingLeg = await tx.bookingLeg.create({
      data: {
        bookingId: booking.id,
        companyId: leg.companyId,
        tripId: leg.tripId,
        seatLayoutId: leg.seatLayoutId,
        boardingLocationId: leg.boardingLocationId,
        alightingLocationId: leg.alightingLocationId,
        boardingSequence: leg.boardingSequence,
        alightingSequence: leg.alightingSequence,
        departureAt: leg.departureAt,
        fareId: leg.fareId,
        operatorFare: leg.operatorFare,
        totalAmount: legTotal,
        currency: leg.currency,
        fareSnapshot: leg.fareSnapshot,
        status: 'PENDING_PAYMENT',
      },
    });
    for (let seatIndex = 0; seatIndex < leg.seats.length; seatIndex += 1) {
      const seat = leg.seats[seatIndex]!;
      const passenger = passengerRows[seatIndex]!;
      await tx.seatAllocation.create({
        data: {
          bookingId: booking.id,
          bookingLegId: bookingLeg.id,
          bookingPassengerId: passenger.id,
          tripId: leg.tripId,
          seatLayoutId: leg.seatLayoutId,
          seatId: seat.id,
          seatLabel: seat.label,
          boardingSequence: leg.boardingSequence,
          alightingSequence: leg.alightingSequence,
          rangeStart: leg.rangeStart,
          rangeEnd: leg.rangeEnd,
          status: 'HELD',
          expiresAt: input.holdExpiresAt,
        },
      });
    }
  }
  return booking;
}

export async function createBooking(
  prisma: PrismaClient,
  ctx: SessionContext,
  input: CreateBookingInput,
) {
  await expireStaleBookings(prisma, { userId: ctx.userId });
  const user = await prisma.user.findUnique({ where: { id: ctx.userId } });
  if (!user || user.status !== 'ACTIVE') {
    throw new AppError(ERROR_CODES.FORBIDDEN, 'A verified active account is required to book', 403);
  }
  const config = await getBookingConfig(prisma);
  const now = new Date();
  const isReturn = Array.isArray(input.returnLegs) && input.returnLegs.length > 0;
  const newBookingCount = isReturn ? 2 : 1;
  const primaryKey = input.idempotencyKey;
  const returnKey = `${input.idempotencyKey}#return`;

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // Fixed lock order: idempotency -> user hold quota -> seat keys (sorted).
        await acquireLocks(tx, [`idem:${ctx.userId}:${primaryKey}`]);
        const existing = await tx.booking.findUnique({
          where: { userId_idempotencyKey: { userId: ctx.userId, idempotencyKey: primaryKey } },
          include: bookingInclude,
        });
        if (existing) return { booking: existing, replayed: true };

        await acquireLocks(tx, [`holds:${ctx.userId}`]);
        const activeCount = await tx.booking.count({
          where: {
            userId: ctx.userId,
            status: 'PENDING_PAYMENT',
            holdExpiresAt: { gt: now },
          },
        });
        if (activeCount + newBookingCount > config.maxActiveHoldsPerUser) {
          throw new AppError(
            ERROR_CODES.TOO_MANY_REQUESTS,
            `You can hold at most ${config.maxActiveHoldsPerUser} active bookings at a time. Wait for a hold to expire or cancel one before booking again.`,
            429,
          );
        }

        const allRequests = [...input.legs, ...(input.returnLegs ?? [])];
        const allResolved = await resolveBookingLegs(tx, allRequests, input.passengers, now);
        const primaryLegs = allResolved.slice(0, input.legs.length);
        const returnLegsResolved = allResolved.slice(input.legs.length);

        const lockKeys: string[] = [];
        for (const leg of allResolved) {
          for (const seat of leg.seats) lockKeys.push(seatLockKey(leg.tripId, seat.id));
        }
        await acquireLocks(tx, lockKeys);
        await assertSeatsFreeAndExpire(tx, allResolved, now);

        const holdExpiresAt = new Date(now.getTime() + config.holdDurationSeconds * 1000);
        const primary = await createOneBooking(tx, {
          userId: ctx.userId,
          idempotencyKey: primaryKey,
          passengers: input.passengers,
          legs: primaryLegs,
          holdExpiresAt,
          now,
        });

        let returnBooking = null;
        if (isReturn) {
          returnBooking = await createOneBooking(tx, {
            userId: ctx.userId,
            idempotencyKey: returnKey,
            passengers: input.passengers,
            legs: returnLegsResolved,
            holdExpiresAt,
            now,
          });
          await tx.bookingLink.create({
            data: { fromBookingId: primary.id, toBookingId: returnBooking.id, type: 'RETURN' },
          });
        }

        const loaded = await tx.booking.findUniqueOrThrow({
          where: { id: primary.id },
          include: bookingInclude,
        });
        return { booking: loaded, replayed: false, returnBookingId: returnBooking?.id };
      },
      { timeout: 15000, maxWait: 10000 },
    );

    const payload = serializeBooking(result.booking);
    return {
      booking: payload,
      bookings: result.returnBookingId ? [payload, ...payload.linkedBookings] : [payload],
      replayed: result.replayed,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (isExclusionConflict(error)) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'A selected seat is no longer available for this journey. Availability has refreshed.',
        409,
      );
    }
    // Concurrent retry with the same idempotency key can surface a unique error.
    const retry = await prisma.booking.findUnique({
      where: { userId_idempotencyKey: { userId: ctx.userId, idempotencyKey: primaryKey } },
      include: bookingInclude,
    });
    if (retry) {
      const payload = serializeBooking(retry);
      return { booking: payload, bookings: [payload, ...payload.linkedBookings], replayed: true };
    }
    throw error;
  }
}

export async function listBookings(prisma: PrismaClient, ctx: SessionContext) {
  await expireStaleBookings(prisma, { userId: ctx.userId });
  const bookings = await prisma.booking.findMany({
    where: { userId: ctx.userId },
    include: bookingInclude,
    orderBy: { createdAt: 'desc' },
  });
  return bookings.map(serializeBooking);
}

export async function getBooking(prisma: PrismaClient, ctx: SessionContext, bookingId: string) {
  await expireStaleBookings(prisma, { userId: ctx.userId });
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId: ctx.userId },
    include: bookingInclude,
  });
  if (!booking) throw new AppError(ERROR_CODES.NOT_FOUND, 'Booking not found', 404);
  const serialized: any = serializeBooking(booking);
  // Embed a printable QR image so the client can render/print the ticket
  // without a second authenticated image request.
  for (const ticket of serialized.tickets ?? []) {
    try {
      ticket.qrDataUrl = await QRCode.toDataURL(ticket.qrPayload, {
        width: 360,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
    } catch {
      ticket.qrDataUrl = null;
    }
  }
  return serialized;
}

export async function changeBookingSeats(
  prisma: PrismaClient,
  ctx: SessionContext,
  bookingId: string,
  input: { changes: Array<{ allocationId: string; seatId: string }> },
) {
  await expireStaleBookings(prisma, { userId: ctx.userId });
  const current = await prisma.booking.findFirst({
    where: { id: bookingId, userId: ctx.userId },
    include: {
      legs: { include: { trip: { include: { seatLayout: true, route: true } } } },
      allocations: { where: { status: 'HELD' }, include: { bookingLeg: true } },
    },
  });
  if (!current) throw new AppError(ERROR_CODES.NOT_FOUND, 'Booking not found', 404);
  if (current.status !== 'PENDING_PAYMENT' || current.holdExpiresAt <= new Date()) {
    throw new AppError(ERROR_CODES.INVALID_STATE, 'Only an active seat hold can change seats', 422);
  }
  if (input.changes.length === 0) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'At least one seat change is required', 400);
  }
  const allocationIds = new Set(current.allocations.map((a) => a.id));
  for (const change of input.changes) {
    if (!allocationIds.has(change.allocationId)) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        'Allocation does not belong to this booking',
        400,
      );
    }
  }

  const now = new Date();
  const originalHoldExpiresAt = current.holdExpiresAt;

  try {
    const loaded = await prisma.$transaction(
      async (tx) => {
        await acquireLocks(tx, [`booking:${bookingId}`]);
        const lockKeys: string[] = [];
        for (const allocation of current.allocations) {
          lockKeys.push(seatLockKey(allocation.tripId, allocation.seatId));
        }
        for (const change of input.changes) {
          const old = current.allocations.find((a) => a.id === change.allocationId)!;
          lockKeys.push(seatLockKey(old.tripId, change.seatId));
        }
        await acquireLocks(tx, lockKeys);

        const changeMap = new Map(input.changes.map((c) => [c.allocationId, c.seatId]));
        const legSeats = new Map<string, Set<string>>();
        const newSpecs = [];
        for (const allocation of current.allocations) {
          const leg = current.legs.find((l) => l.id === allocation.bookingLegId);
          if (!leg) throw new AppError(ERROR_CODES.INVALID_STATE, 'Booking leg not found', 422);
          const newSeatId = changeMap.get(allocation.id) ?? allocation.seatId;
          const seats = legSeats.get(leg.id) ?? new Set<string>();
          if (seats.has(newSeatId)) {
            throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Seats in a leg must be unique', 400);
          }
          seats.add(newSeatId);
          legSeats.set(leg.id, seats);
          const layout = normalizeSeatLayout(leg.trip.seatLayout.layout);
          const seat = layout.find((s) => s.id === newSeatId);
          if (!seat || seat.kind !== 'PASSENGER') {
            throw new AppError(
              ERROR_CODES.VALIDATION_ERROR,
              'Selected seat is not a passenger seat on this trip',
              400,
            );
          }
          newSpecs.push({
            allocation,
            seat,
            rangeStart: allocation.rangeStart,
            rangeEnd: allocation.rangeEnd,
          });
        }

        for (const spec of newSpecs) {
          await tx.seatAllocation.updateMany({
            where: {
              tripId: spec.allocation.tripId,
              seatId: spec.seat.id,
              status: 'HELD',
              expiresAt: { lte: now },
            },
            data: { status: 'EXPIRED', releasedAt: now },
          });
        }
        // Release old rows inside this transaction. Any later failure rolls the release back.
        await tx.seatAllocation.updateMany({
          where: { bookingId, status: 'HELD' },
          data: { status: 'RELEASED', releasedAt: now },
        });
        for (const spec of newSpecs) {
          const conflict = await tx.seatAllocation.findFirst({
            where: {
              tripId: spec.allocation.tripId,
              seatId: spec.seat.id,
              rangeStart: { lt: spec.rangeEnd },
              rangeEnd: { gt: spec.rangeStart },
              ...activeAllocationWhere(now),
            },
          });
          if (conflict) {
            throw new AppError(
              ERROR_CODES.CONFLICT,
              `Seat ${spec.seat.label} is no longer available for this journey. Availability has refreshed.`,
              409,
            );
          }
        }
        for (const spec of newSpecs) {
          await tx.seatAllocation.create({
            data: {
              bookingId,
              bookingLegId: spec.allocation.bookingLegId,
              bookingPassengerId: spec.allocation.bookingPassengerId,
              tripId: spec.allocation.tripId,
              seatLayoutId: spec.allocation.seatLayoutId,
              seatId: spec.seat.id,
              seatLabel: spec.seat.label,
              boardingSequence: spec.allocation.boardingSequence,
              alightingSequence: spec.allocation.alightingSequence,
              rangeStart: spec.rangeStart,
              rangeEnd: spec.rangeEnd,
              status: 'HELD',
              // Changing seats never extends the original hold.
              expiresAt: originalHoldExpiresAt,
            },
          });
        }
        return tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: bookingInclude });
      },
      { timeout: 15000, maxWait: 10000 },
    );
    return serializeBooking(loaded);
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (isExclusionConflict(error)) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        'A selected seat is no longer available for this journey.',
        409,
      );
    }
    throw error;
  }
}
