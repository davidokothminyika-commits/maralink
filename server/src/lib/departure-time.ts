export const DEFAULT_BOOKING_CUTOFF_MINUTES_BEFORE_DEPARTURE = 15;

export function getBookingCutoffMinutes(): number {
  const raw = process.env.BOOKING_CUTOFF_MINUTES;
  if (raw === undefined || raw === '') return DEFAULT_BOOKING_CUTOFF_MINUTES_BEFORE_DEPARTURE;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_BOOKING_CUTOFF_MINUTES_BEFORE_DEPARTURE;
  return Math.floor(n);
}
export const NAIROBI_UTC_OFFSET_MINUTES = 3 * 60;

export function minutesToMs(minutes: number): number {
  return minutes * 60 * 1000;
}

export function nairobiDateString(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + NAIROBI_UTC_OFFSET_MINUTES * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nairobiDayRange(dateStr: string): { start: Date; end: Date } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) throw new Error('Invalid date');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const start = new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - NAIROBI_UTC_OFFSET_MINUTES * 60 * 1000);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { start, end };
}

export function bookingCutoffAt(departureAt: Date, cutoffMinutes = getBookingCutoffMinutes()): Date {
  return new Date(departureAt.getTime() - minutesToMs(cutoffMinutes));
}

export function isBookingClosed(departureAt: Date, now: Date = new Date(), cutoffMinutes = getBookingCutoffMinutes()): boolean {
  return now.getTime() >= bookingCutoffAt(departureAt, cutoffMinutes).getTime();
}

export function boardingDepartureAt(trip: { departureAt: Date }, stop?: { scheduledDepartureAt?: Date | null } | null): Date {
  return stop?.scheduledDepartureAt ?? trip.departureAt;
}
