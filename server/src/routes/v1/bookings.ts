import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES, normalizeKenyanPhone } from '@maralink/shared';
import { getPhoneConfig } from '../../lib/phone-config';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import {
  changeBookingSeats,
  createBooking,
  getBooking,
  getTripAvailability,
  listBookings,
  searchTrips,
} from '../../lib/booking-service';
import type { PrismaClient } from '@prisma/client';

export interface BookingsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

const legSchema = z.object({
  tripId: z.string().min(1),
  boardingLocationId: z.string().min(1),
  alightingLocationId: z.string().min(1),
  seatIds: z.array(z.string().min(1)).min(1).max(8),
});

const createBookingSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(128),
  passengers: z
    .array(
      z.object({
        fullName: z.string().trim().min(1, 'Passenger name is required').max(200),
        phone: z
          .string()
          .trim()
          .max(32)
          .optional()
          .transform((value, ctx) => {
            if (!value) return undefined;
            const config = getPhoneConfig();
            const { e164 } = normalizeKenyanPhone(value, config);
            if (!e164) {
              ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `Enter a valid Kenyan phone number (${config.minLocalDigits}-${config.maxLocalDigits} digits after +254, starting with 7 or 1)`,
              });
              return z.NEVER;
            }
            return e164;
          }),
      }),
    )
    .min(1)
    .max(8),
  legs: z.array(legSchema).min(1).max(4),
  returnLegs: z.array(legSchema).min(1).max(4).optional(),
});

const searchSchema = z.object({
  originLocationId: z.string().min(1),
  destinationLocationId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD'),
  passengers: z.coerce.number().int().min(1).max(8).default(1),
});

const availabilitySchema = z.object({
  boardingLocationId: z.string().min(1),
  alightingLocationId: z.string().min(1),
});

const changeSeatsSchema = z.object({
  changes: z
    .array(
      z.object({
        allocationId: z.string().min(1),
        seatId: z.string().min(1),
      }),
    )
    .min(1)
    .max(16),
});

export function createBookingsRouter(deps: BookingsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  // Public location options for passenger search.
  router.get('/search/locations', async (_req, res, next) => {
    try {
      const data = await deps.prisma.location.findMany({
        where: { status: 'APPROVED' },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      });
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  // Public trip search. Only approved operators/routes, published trips and approved fares appear.
  router.get('/search', validate({ query: searchSchema }), async (req, res, next) => {
    try {
      const q = req.validated.query as z.infer<typeof searchSchema>;
      const data = await searchTrips(deps.prisma, q);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  // Public seat availability for a chosen trip and journey segment.
  router.get(
    '/trips/:tripId/availability',
    validate({ query: availabilitySchema }),
    async (req, res, next) => {
      try {
        const tripId = req.params.tripId;
        if (!tripId) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Trip not found', 404));
        const q = req.validated.query as z.infer<typeof availabilitySchema>;
        const data = await getTripAvailability(deps.prisma, {
          tripId,
          boardingLocationId: q.boardingLocationId,
          alightingLocationId: q.alightingLocationId,
        });
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/bookings',
    auth,
    validate({ body: createBookingSchema }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as z.infer<typeof createBookingSchema>;
        const created = await createBooking(deps.prisma, req.auth!, body);
        res.status(created.replayed ? 200 : 201).json({ data: created });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get('/bookings', auth, async (req, res, next) => {
    try {
      const data = await listBookings(deps.prisma, req.auth!);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.get('/bookings/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Booking not found', 404));
      const data = await getBooking(deps.prisma, req.auth!, id);
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.patch(
    '/bookings/:id/seats',
    auth,
    validate({ body: changeSeatsSchema }),
    async (req, res, next) => {
      try {
        const id = req.params.id;
        if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Booking not found', 404));
        const body = req.validated.body as z.infer<typeof changeSeatsSchema>;
        const data = await changeBookingSeats(deps.prisma, req.auth!, id, body);
        res.json({ data });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
