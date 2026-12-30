/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { PrismaClient, Prisma } from '@prisma/client';
import QRCode from 'qrcode';

type Db = PrismaClient | Prisma.TransactionClient;

function ticketReference(): string {
  return `TKT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function issueTicketsForBooking(
  tx: Db,
  bookingId: string,
  ticketSigningKey: Buffer,
): Promise<Array<{ id: string; reference: string }>> {
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: {
      legs: { include: { allocations: true } },
      passengers: true,
    },
  });
  if (!booking) return [];

  const issued: Array<{ id: string; reference: string }> = [];
  const secret = new Uint8Array(ticketSigningKey);

  for (const leg of booking.legs) {
    for (const allocation of leg.allocations) {
      const existing = await tx.ticket.findFirst({
        where: { bookingLegId: leg.id, bookingPassengerId: allocation.bookingPassengerId ?? undefined },
      });
      if (existing) {
        issued.push({ id: existing.id, reference: existing.reference });
        continue;
      }
      const reference = ticketReference();
      let ticket: any;
      try {
        ticket = await tx.ticket.create({
          data: {
            reference,
            bookingId: booking.id,
            bookingLegId: leg.id,
            bookingPassengerId: allocation.bookingPassengerId ?? null,
            tripId: leg.tripId,
            status: 'ACTIVE',
            qrPayload: '',
          },
        });
      } catch (err: any) {
        // Concurrent issuance: reuse the existing ticket for this leg/passenger.
        if (err?.code === 'P2002') {
          const existingTicket = await tx.ticket.findFirst({
            where: { bookingLegId: leg.id, bookingPassengerId: allocation.bookingPassengerId ?? undefined },
          });
          if (existingTicket) {
            issued.push({ id: existingTicket.id, reference: existingTicket.reference });
            continue;
          }
        }
        throw err;
      }
      const token = await new SignJWT({
        tid: ticket.id,
        ref: ticket.reference,
        bid: booking.id,
        lid: leg.id,
        trip: leg.tripId,
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('10y')
        .sign(secret);
      await tx.ticket.update({ where: { id: ticket.id }, data: { qrPayload: token } });
      issued.push({ id: ticket.id, reference: ticket.reference });
    }
  }
  return issued;
}

export async function verifyTicket(
  prisma: PrismaClient,
  token: string,
  ticketSigningKey: Buffer,
): Promise<{ valid: boolean; reason?: string; ticket?: any }> {
  let payload: any;
  try {
    const { payload: p } = await jwtVerify(token, new Uint8Array(ticketSigningKey));
    payload = p;
  } catch {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }
  const ticket = await prisma.ticket.findUnique({
    where: { id: String(payload.tid) },
    include: { booking: true, bookingLeg: true },
  });
  if (!ticket) return { valid: false, reason: 'NOT_FOUND' };
  if (ticket.qrPayload !== token) return { valid: false, reason: 'TOKEN_MISMATCH' };
  if (ticket.status !== 'ACTIVE') return { valid: false, reason: ticket.status };
  if (ticket.booking.status !== 'CONFIRMED') return { valid: false, reason: 'BOOKING_NOT_CONFIRMED' };
  return { valid: true, ticket };
}

export function buildTicketPdf(ticket: any, booking: any, leg: any): Buffer {
  const lines: string[] = [];
  lines.push('Maralink - Safari Nywee');
  lines.push('E-Ticket');
  lines.push('');
  lines.push(`Ticket: ${ticket.reference}`);
  lines.push(`Booking: ${booking.reference}`);
  lines.push(`Passenger: ${(booking.passengers ?? []).map((p: any) => p.fullName).join(', ')}`);
  lines.push(`Route: ${leg.boardingLocationName ?? leg.boardingLocationId} -> ${leg.alightingLocationName ?? leg.alightingLocationId}`);
  lines.push(`Departure: ${leg.departureAt}`);
  lines.push(`Seat: ${(leg.allocations ?? []).map((a: any) => a.seatLabel).join(', ')}`);
  lines.push(`Total: ${leg.totalAmount} ${leg.currency}`);
  lines.push('');
  lines.push('Show this QR code at boarding.');

  // Build QR matrix.
  const qr = (QRCode as any).create(ticket.qrPayload, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const data = qr.modules.data;

  const pageWidth = 612;
  const pageHeight = 792;
  const margin = 50;
  let y = pageHeight - margin;
  const lineHeight = 16;
  const fontSize = 12;

  let content = '';
  content += 'BT\n';
  content += `/F1 ${fontSize} Tf\n`;
  for (const line of lines) {
    content += `1 0 0 1 ${margin} ${y} Tm\n`;
    content += `(${escapePdf(line)}) Tj\n`;
    y -= lineHeight;
  }
  content += 'ET\n';

  // Draw QR code as rectangles.
  const qrSize = 200;
  const moduleSize = qrSize / size;
  const qrX = margin;
  const qrY = y - qrSize;
  content += '0 0 0 rg\n';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const idx = row * size + col;
      if (data[idx]) {
        const x = qrX + col * moduleSize;
        const yy = qrY + (size - 1 - row) * moduleSize;
        content += `${x} ${yy} ${moduleSize} ${moduleSize} re f\n`;
      }
    }
  }

  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  objects.push(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
  );
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push(`5 0 obj\n<< /Length ${Buffer.byteLength(content, 'utf8')} >>\nstream\n${content}endstream\nendobj\n`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

function escapePdf(text: string): string {
  return String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
