import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { requirePermission } from '../../middleware/authorization';
import { verifyTicket, buildTicketPdf } from '../../lib/ticket-service';
import type { PrismaClient } from '@prisma/client';

export interface TicketsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
  ticketSigningKey: Buffer;
}

export function createTicketsRouter(deps: TicketsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  router.get('/tickets/:id', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Ticket not found', 404));
      const ticket = await deps.prisma.ticket.findUnique({
        where: { id },
        include: { booking: true },
      });
      if (!ticket || ticket.booking.userId !== req.auth!.userId) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'Ticket not found', 404));
      }
      res.json({ data: { ticket } });
    } catch (e) {
      next(e);
    }
  });

  router.get('/tickets/:id/pdf', auth, async (req, res, next) => {
    try {
      const id = req.params.id;
      if (!id) return next(new AppError(ERROR_CODES.NOT_FOUND, 'Ticket not found', 404));
      const ticket = await deps.prisma.ticket.findUnique({
        where: { id },
        include: {
          booking: {
            include: {
              passengers: true,
              payments: { orderBy: { createdAt: 'desc' }, take: 1 },
              legs: {
                include: {
                  allocations: true,
                  boardingLocation: { select: { name: true } },
                  alightingLocation: { select: { name: true } },
                },
              },
            },
          },
        },
      });
      if (!ticket || ticket.booking.userId !== req.auth!.userId) {
        return next(new AppError(ERROR_CODES.NOT_FOUND, 'Ticket not found', 404));
      }
      const leg = ticket.booking.legs.find((l: { id: string }) => l.id === ticket.bookingLegId);
      const pdf = buildTicketPdf(ticket, ticket.booking, leg);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${ticket.reference}.pdf"`);
      res.send(pdf);
    } catch (e) {
      next(e);
    }
  });

  router.post(
    '/tickets/verify',
    auth,
    requirePermission('ticket:verify'),
    validate({ body: z.object({ token: z.string().min(1) }) }),
    async (req, res, next) => {
      try {
        const body = req.validated.body as { token: string };
        const result = await verifyTicket(deps.prisma, body.token, deps.ticketSigningKey);
        res.json({ data: result });
      } catch (e) {
        next(e);
      }
    },
  );

  return router;
}
