import type { PrismaClient } from '@prisma/client';

/** Owner-approved Phase 4 defaults. Values are configurable in system_configuration. */
export const DEFAULT_HOLD_DURATION_SECONDS = 600;
export const DEFAULT_MAX_ACTIVE_HOLDS_PER_USER = 2;

export interface BookingConfig {
  holdDurationSeconds: number;
  maxActiveHoldsPerUser: number;
}

function readNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'value' in value) {
    const inner = (value as { value?: unknown }).value;
    if (typeof inner === 'number' && Number.isFinite(inner)) return inner;
  }
  return null;
}

export async function getBookingConfig(prisma: PrismaClient): Promise<BookingConfig> {
  const rows = await prisma.systemConfiguration.findMany({
    where: {
      key: { in: ['booking.holdDurationSeconds', 'booking.maxActiveHoldsPerUser'] },
    },
  });
  const map = new Map(rows.map((row) => [row.key, readNumber(row.value)]));

  const hold = map.get('booking.holdDurationSeconds');
  const maxHolds = map.get('booking.maxActiveHoldsPerUser');

  return {
    holdDurationSeconds:
      hold !== null && hold !== undefined && hold > 0
        ? Math.floor(hold)
        : DEFAULT_HOLD_DURATION_SECONDS,
    maxActiveHoldsPerUser:
      maxHolds !== null && maxHolds !== undefined && maxHolds > 0
        ? Math.floor(maxHolds)
        : DEFAULT_MAX_ACTIVE_HOLDS_PER_USER,
  };
}
