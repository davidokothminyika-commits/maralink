import { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '@prisma/client';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { validate } from '../../middleware/validate';
import {
  issueManifest,
  scanTicketOnline,
  syncOfflineEvents,
  getBoardingSummary,
  listBoardingEvents,
  listConflicts,
  resolveConflict,
  listTripManifests,
  listBoardingTrips,
  previewTicketScan,
  listTripPassengers,
} from '../../lib/boarding-service';

export interface BoardingRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
  ticketSigningKey: Buffer;
  manifestSigningPrivateKey: import('node:crypto').KeyObject;
  manifestPublicKey: string;
  offlineBoardingEnabled?: boolean;
  getRealtime?: () =>
    | {
        emitTripUpdate: (
          tripId: string,
          payload: { kind: 'scan' | 'booking' | 'manifest' | 'refresh'; tripId: string },
        ) => void;
      }
    | undefined;
}

export function createBoardingRouter(deps: BoardingRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });
  const offlineEnabled = deps.offlineBoardingEnabled === true;
  const emit = (tripId: string, kind: 'scan' | 'booking' | 'manifest' | 'refresh') =>
    deps.getRealtime?.()?.emitTripUpdate(tripId, { kind, tripId });

  router.get('/boarding/trips', auth, async (req, res, next) => {
    try {
      const data = await listBoardingTrips(deps.prisma, req.auth!);
      res.json({ data: { trips: data } });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/boarding/trips/:tripId/scan/preview',
    auth,
    requirePermission('boarding:scan'),
    validate({
      body: z
        .object({
          mode: z.enum(['qr', 'reference']),
          token: z.string().min(1).optional(),
          ticketReference: z.string().min(1).optional(),
        })
        .superRefine((v, ctx) => {
          if (v.mode === 'qr') {
            if (!v.token)
              ctx.addIssue({ code: 'custom', message: 'token is required for QR scans' });
            if (v.ticketReference)
              ctx.addIssue({
                code: 'custom',
                message: 'ticketReference is not allowed for QR scans',
              });
          }
          if (v.mode === 'reference') {
            if (!v.ticketReference)
              ctx.addIssue({
                code: 'custom',
                message: 'ticketReference is required for manual entry',
              });
            if (v.token)
              ctx.addIssue({
                code: 'custom',
                message: 'token is not allowed for manual reference entry',
              });
          }
        }),
    }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as {
          mode: 'qr' | 'reference';
          token?: string;
          ticketReference?: string;
        };
        const result = await previewTicketScan(
          deps.prisma,
          req.auth!,
          {
            tripId: String(req.params.tripId),
            mode: body.mode,
            token: body.token,
            ticketReference: body.ticketReference,
          },
          deps.ticketSigningKey,
        );
        res.json({ data: result });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get('/boarding/trips/:tripId/summary', auth, async (req, res, next) => {
    try {
      const data = await getBoardingSummary(deps.prisma, req.auth!, String(req.params.tripId));
      res.json({ data });
    } catch (e) {
      next(e);
    }
  });

  router.get('/boarding/trips/:tripId/passengers', auth, async (req, res, next) => {
    try {
      const data = await listTripPassengers(deps.prisma, req.auth!, String(req.params.tripId));
      res.json({ data: { passengers: data } });
    } catch (e) {
      next(e);
    }
  });

  router.get('/boarding/trips/:tripId/manifests', auth, async (req, res, next) => {
    try {
      if (!offlineEnabled)
        return res.status(404).json({
          error: {
            code: 'OFFLINE_BOARDING_DISABLED',
            message: 'Offline boarding is not enabled.',
          },
        });
      const data = await listTripManifests(deps.prisma, req.auth!, String(req.params.tripId));
      res.json({ data: { manifests: data } });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/boarding/trips/:tripId/manifests',
    auth,
    requirePermission('boarding:manifest:issue'),
    validate({
      body: z.object({
        devicePublicId: z.string().min(1).optional(),
        isAuthoritative: z.boolean().default(false),
        handover: z.boolean().default(false),
        handoverReason: z.string().max(500).optional(),
      }),
    }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as {
          devicePublicId?: string;
          isAuthoritative: boolean;
          handover: boolean;
          handoverReason?: string;
        };
        const result = await issueManifest(
          deps.prisma,
          req.auth!,
          {
            tripId: String(req.params.tripId),
            devicePublicId: body.devicePublicId,
            isAuthoritative: body.isAuthoritative,
            handover: body.handover,
            handoverReason: body.handoverReason,
          },
          deps.manifestSigningPrivateKey,
          deps.manifestPublicKey,
        );
        res.status(201).json({ data: result });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/boarding/trips/:tripId/scan',
    auth,
    requirePermission('boarding:scan'),
    validate({
      body: z
        .object({
          mode: z.enum(['qr', 'reference']),
          token: z.string().min(1).optional(),
          ticketReference: z.string().min(1).optional(),
          deviceId: z.string().min(1).optional(),
          localEventId: z.string().min(1).optional(),
          scannedAt: z.string().datetime().optional(),
        })
        .superRefine((v, ctx) => {
          if (v.mode === 'qr') {
            if (!v.token)
              ctx.addIssue({ code: 'custom', message: 'token is required for QR scans' });
            if (v.ticketReference)
              ctx.addIssue({
                code: 'custom',
                message: 'ticketReference is not allowed for QR scans',
              });
          }
          if (v.mode === 'reference') {
            if (!v.ticketReference)
              ctx.addIssue({
                code: 'custom',
                message: 'ticketReference is required for manual entry',
              });
            if (v.token)
              ctx.addIssue({
                code: 'custom',
                message: 'token is not allowed for manual reference entry',
              });
          }
        }),
    }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as {
          mode: 'qr' | 'reference';
          token?: string;
          ticketReference?: string;
          deviceId?: string;
          localEventId?: string;
          scannedAt?: string;
        };
        const event = await scanTicketOnline(
          deps.prisma,
          req.auth!,
          {
            tripId: String(req.params.tripId),
            mode: body.mode,
            token: body.token,
            ticketReference: body.ticketReference,
            deviceId: body.deviceId,
            localEventId: body.localEventId,
            scannedAt: body.scannedAt ? new Date(body.scannedAt) : undefined,
          },
          deps.ticketSigningKey,
        );
        emit(String(req.params.tripId), 'scan');
        res.status(201).json({ data: { event } });
      } catch (e) {
        next(e);
      }
    },
  );

  router.post(
    '/boarding/trips/:tripId/sync',
    auth,
    requirePermission('boarding:scan'),
    validate({
      body: z.object({
        deviceId: z.string().min(1).optional(),
        events: z
          .array(
            z.object({
              localEventId: z.string().min(1),
              tokenHash: z.string().min(1).optional(),
              ticketReference: z.string().min(1).optional(),
              scannedAt: z.string().datetime(),
              result: z.string().optional(),
            }),
          )
          .max(500),
      }),
    }),
    async (req, res, next) => {
      try {
        if (!offlineEnabled)
          return res.status(404).json({
            error: {
              code: 'OFFLINE_BOARDING_DISABLED',
              message: 'Offline boarding is not enabled.',
            },
          });
        const body = req.validated.body as {
          deviceId?: string;
          events: Array<{
            localEventId: string;
            tokenHash?: string;
            ticketReference?: string;
            scannedAt: string;
            result?: string;
          }>;
        };
        const events = await syncOfflineEvents(deps.prisma, req.auth!, {
          tripId: String(req.params.tripId),
          deviceId: body.deviceId,
          events: body.events,
        });
        emit(String(req.params.tripId), 'scan');
        res.json({ data: { events } });
      } catch (e) {
        next(e);
      }
    },
  );

  router.get('/boarding/trips/:tripId/events', auth, async (req, res, next) => {
    try {
      const data = await listBoardingEvents(deps.prisma, req.auth!, String(req.params.tripId));
      res.json({ data: { events: data } });
    } catch (e) {
      next(e);
    }
  });

  router.get('/boarding/trips/:tripId/conflicts', auth, async (req, res, next) => {
    try {
      const data = await listConflicts(deps.prisma, req.auth!, String(req.params.tripId));
      res.json({ data: { conflicts: data } });
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/boarding/events/:eventId/resolve',
    auth,
    requirePermission('boarding:conflict:resolve'),
    validate({ body: z.object({ resolutionNote: z.string().min(1).max(1000) }) }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as { resolutionNote: string };
        const event = await resolveConflict(deps.prisma, req.auth!, {
          eventId: String(req.params.eventId),
          resolutionNote: body.resolutionNote,
        });
        res.json({ data: { event } });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
