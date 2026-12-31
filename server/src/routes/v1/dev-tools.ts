/* eslint-disable @typescript-eslint/no-explicit-any */
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../lib/errors';
import { ERROR_CODES } from '@maralink/shared';
import { validate } from '../../middleware/validate';
import { createAuthMiddleware } from '../../middleware/auth';
import { devOtpStore } from '../../lib/otp.service';
import type { PrismaClient } from '@prisma/client';

export interface DevToolsRouterDeps {
  prisma: PrismaClient;
  authSecret: Buffer;
}

export function createDevToolsRouter(deps: DevToolsRouterDeps) {
  const router = Router();
  const auth = createAuthMiddleware({ prisma: deps.prisma, authSecret: deps.authSecret });

  // Create/promote first Maralink admin using own phone number.
  router.post(
    '/bootstrap-admin',
    validate({ body: z.object({ phone: z.string().min(1) }) }),
    async (req, res, next) => {
      try {
        const phone = (req.validated.body as any).phone;
        const { lookupPhone } = await import('../../lib/user.service');
        const { usable, normalized } = lookupPhone(phone);
        const nPhone = usable && normalized ? normalized : phone;
        let user = await deps.prisma.user.findUnique({ where: { phone: nPhone } });
        if (!user) {
          user = await deps.prisma.user.create({ data: { phone: nPhone, status: 'ACTIVE' } });
        } else {
          await deps.prisma.user.update({ where: { id: user.id }, data: { status: 'ACTIVE' } });
        }
        const role = await deps.prisma.role.findUniqueOrThrow({
          where: { name: 'MARALINK_ADMIN' },
        });
        await deps.prisma.staffAssignment
          .upsert({
            where: {
              userId_companyId_roleId_officeId: {
                userId: user.id,
                companyId: (await getOrCreateMaralinkCompany(deps.prisma)).id,
                roleId: role.id,
                officeId: null as any,
              },
            },
            update: { active: true },
            create: {
              userId: user.id,
              companyId: (await getOrCreateMaralinkCompany(deps.prisma)).id,
              roleId: role.id,
            },
          })
          .catch(async () => {
            // fallback if unique constraint differs
            const existing = await deps.prisma.staffAssignment.findFirst({
              where: { userId: user!.id, roleId: role.id },
            });
            if (!existing) {
              await deps.prisma.staffAssignment.create({
                data: {
                  userId: user!.id,
                  companyId: (await getOrCreateMaralinkCompany(deps.prisma)).id,
                  roleId: role.id,
                },
              });
            }
          });
        res.json({ data: { userId: user.id, phone: nPhone, role: 'MARALINK_ADMIN' } });
      } catch (e) {
        next(e);
      }
    },
  );

  // Expose latest mock OTP code for a phone (dev only).
  router.get('/otp/latest', async (req, res, next) => {
    try {
      const phone = String(req.query.phone ?? '');
      const code = devOtpStore.get(phone);
      res.json({ data: { phone, code: code ?? null } });
    } catch (e) {
      next(e);
    }
  });

  // Seed sample data for trying the app.
  router.post('/seed-sample', auth, async (req, res, next) => {
    try {
      const companyId = await seedSample(deps.prisma, req.auth!.userId);
      res.json({ data: { companyId } });
    } catch (e) {
      next(e);
    }
  });

  return router;
}

async function getOrCreateMaralinkCompany(prisma: PrismaClient) {
  let company = await prisma.company.findFirst({ where: { isMaralink: true } });
  if (!company) {
    company = await prisma.company.create({
      data: { name: 'Maralink', isMaralink: true, status: 'APPROVED' },
    });
  }
  return company;
}

async function seedSample(prisma: PrismaClient, userId: string) {
  // create an approved operator company owned by this user
  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'OPERATOR_ADMIN' } });
  let company = await prisma.company.findFirst({ where: { name: 'Sample Operator' } });
  if (!company) {
    company = await prisma.company.create({
      data: {
        name: 'Sample Operator',
        status: 'APPROVED',
        isMaralink: false,
        staffAssignments: { create: { userId, roleId: role.id } },
      },
    });
  }
  // locations already seeded
  const nairobi = await prisma.location.findFirst({ where: { name: 'Nairobi' } });
  const kisumu = await prisma.location.findFirst({ where: { name: 'Kisumu' } });
  if (!nairobi || !kisumu) throw new AppError(ERROR_CODES.NOT_FOUND, 'Locations not seeded', 404);

  // vehicle
  let vehicle = await prisma.vehicle.findFirst({ where: { companyId: company.id } });
  if (!vehicle) {
    vehicle = await prisma.vehicle.create({
      data: {
        companyId: company.id,
        registrationNumber: 'KAA 123A',
        capacity: 4,
        make: 'Toyota',
        model: 'Hiace',
      },
    });
  }
  // seat layout
  let layout = await prisma.seatLayout.findFirst({ where: { companyId: company.id } });
  if (!layout) {
    layout = await prisma.seatLayout.create({
      data: {
        companyId: company.id,
        vehicleId: vehicle.id,
        name: 'Standard 4-seat',
        capacity: 4,
        layout: {
          seats: [
            { id: 's1', label: '1A' },
            { id: 's2', label: '1B' },
            { id: 's3', label: '2A' },
            { id: 's4', label: '2B' },
          ],
        },
      },
    });
  }
  // route
  let route = await prisma.route.findFirst({ where: { companyId: company.id } });
  if (!route) {
    route = await prisma.route.create({
      data: {
        companyId: company.id,
        originLocationId: nairobi.id,
        destinationLocationId: kisumu.id,
        name: 'Nairobi - Kisumu',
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
  }
  // fare
  let fare = await prisma.fare.findFirst({ where: { companyId: company.id } });
  if (!fare) {
    fare = await prisma.fare.create({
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
  }
  // trip
  const dep = new Date();
  dep.setDate(dep.getDate() + 1);
  dep.setHours(8, 0, 0, 0);
  let trip = await prisma.trip.findFirst({ where: { companyId: company.id } });
  if (!trip) {
    trip = await prisma.trip.create({
      data: {
        companyId: company.id,
        routeId: route.id,
        vehicleId: vehicle.id,
        seatLayoutId: layout.id,
        departureAt: dep,
        status: 'PUBLISHED',
      },
    });
    await prisma.tripStop.createMany({
      data: [
        { tripId: trip.id, locationId: nairobi.id, sequence: 1 },
        { tripId: trip.id, locationId: kisumu.id, sequence: 2 },
      ],
    });
  }
  return company.id;
}
