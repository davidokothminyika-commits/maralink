import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { jwtVerify } from 'jose';
import type { PrismaClient } from '@prisma/client';

export type BoardingRealtime = {
  io: Server;
  emitTripUpdate: (
    tripId: string,
    payload: { kind: 'scan' | 'booking' | 'manifest' | 'refresh'; tripId: string },
  ) => void;
};

type SocketData = { userId?: string };

export function createBoardingRealtime(opts: {
  httpServer: HttpServer;
  prisma: PrismaClient;
  authSecret: Buffer;
  allowedOrigins: string[];
}): BoardingRealtime {
  const io = new Server(opts.httpServer, {
    cors: { origin: opts.allowedOrigins, credentials: true },
    path: '/socket.io',
  });

  io.use(async (socket, next) => {
    try {
      const raw =
        (socket.handshake.auth as { token?: string })?.token ||
        (socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!raw) return next(new Error('Unauthorized'));
      const { payload } = await jwtVerify(raw, new Uint8Array(opts.authSecret));
      const userId = String(
        (payload as { sub?: string; userId?: string }).sub ||
          (payload as { sub?: string; userId?: string }).userId ||
          '',
      );
      if (!userId) return next(new Error('Unauthorized'));
      (socket.data as SocketData).userId = userId;
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('boarding:join', async (msg: { tripId?: string }) => {
      try {
        const tripId = String(msg?.tripId || '');
        const userId = String((socket.data as SocketData).userId || '');
        if (!tripId || !userId)
          return socket.emit('boarding:error', { message: 'Trip is required.' });
        const user = await opts.prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, status: true },
        });
        if (!user || user.status !== 'ACTIVE')
          return socket.emit('boarding:error', { message: 'Unauthorized.' });
        const trip = await opts.prisma.trip.findUnique({
          where: { id: tripId },
          select: { id: true, companyId: true },
        });
        if (!trip) return socket.emit('boarding:error', { message: 'Trip not found.' });
        const assignments = await opts.prisma.staffAssignment.findMany({
          where: { userId, active: true },
          include: { role: { select: { name: true } } },
        });
        const isOpAdmin = assignments.some(
          (a) => a.role?.name === 'OPERATOR_ADMIN' && a.companyId === trip.companyId,
        );
        const isAssignedStaff = await opts.prisma.tripAssignment.findFirst({
          where: { tripId, userId, active: true, role: 'BOARDING_STAFF' },
        });
        if (!isOpAdmin && !isAssignedStaff)
          return socket.emit('boarding:error', { message: 'Not allowed for this trip.' });
        socket.join(`trip:${tripId}`);
        socket.emit('boarding:joined', { tripId });
      } catch {
        socket.emit('boarding:error', { message: 'Could not join trip updates.' });
      }
    });
  });

  return {
    io,
    emitTripUpdate(tripId, payload) {
      io.to(`trip:${tripId}`).emit('boarding:update', payload);
    },
  };
}
