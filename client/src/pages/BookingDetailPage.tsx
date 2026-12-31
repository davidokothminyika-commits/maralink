/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, RefreshCw, Users } from 'lucide-react';
import { api } from '../api';
import { formatDateTime, formatMoney, statusLabel } from '../format';
import HoldCountdown from '../HoldCountdown';
import BookingReceipt from '../components/TicketReceipt';
import { useLocale, t } from '../i18n';
import { normalizeLayoutSeats } from '../SeatMap';

function bookingSeats(booking: any): string[] {
  return (booking.legs ?? []).flatMap((leg: any) =>
    (leg.allocations ?? []).map((a: any) => {
      const passenger = (booking.passengers ?? []).find((p: any) => p.id === a.bookingPassengerId);
      return `${a.seatLabel}${passenger ? ` (${passenger.fullName})` : ''}`;
    }),
  );
}

export default function BookingDetailPage() {
  const { id } = useParams();
  const { locale } = useLocale();
  const [booking, setBooking] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [changeError, setChangeError] = useState('');
  const [availabilities, setAvailabilities] = useState<Record<string, any>>({});
  const [chosenSeats, setChosenSeats] = useState<Record<string, string>>({});
  const [changingId, setChangingId] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setError('');
    try {
      const data = await api(`/bookings/${id}`);
      setBooking(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const loadAvailabilities = useCallback(async (target: any) => {
    if (!target) return;
    const map: Record<string, any> = {};
    await Promise.all(
      (target.legs ?? []).map(async (leg: any) => {
        try {
          const q = new URLSearchParams({
            boardingLocationId: leg.boardingLocationId,
            alightingLocationId: leg.alightingLocationId,
          });
          map[leg.id] = await api(`/trips/${leg.tripId}/availability?${q.toString()}`);
        } catch {
          // Seat change options are optional; the booking details still display.
        }
      }),
    );
    setAvailabilities(map);
  }, []);

  useEffect(() => {
    if (booking) loadAvailabilities(booking);
  }, [booking, loadAvailabilities]);

  async function changeSeat(allocation: any) {
    if (!booking) return;
    const newSeatId = chosenSeats[allocation.id];
    if (!newSeatId || newSeatId === allocation.seatId) return;
    setChangingId(allocation.id);
    setChangeError('');
    setMessage('');
    try {
      const updated = await api(`/bookings/${booking.id}/seats`, {
        method: 'PATCH',
        body: JSON.stringify({ changes: [{ allocationId: allocation.id, seatId: newSeatId }] }),
      });
      setBooking(updated);
      setChosenSeats({});
      setMessage(t(locale, 'detail.seatChanged'));
      await loadAvailabilities(updated);
    } catch (e: any) {
      setChangeError(e.message);
      await load();
    } finally {
      setChangingId('');
    }
  }

  if (loading) return <p className="text-sm text-muted">{t(locale, 'detail.loading')}</p>;
  if (error) {
    return (
      <div className="space-y-3">
        <p
          role="alert"
          className="rounded-medium border border-accent bg-accent-soft p-3 text-sm text-accent-strong"
        >
          {error}
        </p>
        <Link
          to="/bookings"
          className="inline-flex items-center gap-2 text-sm font-medium text-brand-strong"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {t(locale, 'detail.back')}
        </Link>
      </div>
    );
  }
  if (!booking) return null;

  const displayedBookings = [booking, ...(booking.linkedBookings ?? [])];

  return (
    <div className="space-y-5">
      <Link
        to="/bookings"
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-strong"
      >
        <ArrowLeft size={15} aria-hidden="true" />
        Back to my bookings
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-display font-semibold text-text">
            {t(locale, 'detail.title', { ref: booking.reference })}
          </h1>
          <p className="text-sm text-muted">
            {t(locale, 'detail.ref', { ref: booking.reference })}
          </p>
        </div>
        <span
          className={`inline-block rounded-pill px-3 py-1 text-sm font-medium ${
            booking.status === 'PENDING_PAYMENT'
              ? 'bg-accent-soft text-accent-strong'
              : 'bg-brand-soft text-brand-strong'
          }`}
          data-testid="booking-status"
        >
          {statusLabel(booking.status, locale)}
        </span>
      </div>

      {booking.status === 'CONFIRMED' && (booking.tickets?.length ?? 0) > 0 && (
        <BookingReceipt booking={booking} />
      )}

      <section
        className="rounded-large border border-border bg-surface p-4 shadow-card"
        aria-label="Hold status"
      >
        {booking.status === 'PENDING_PAYMENT' ? (
          <>
            <p className="text-sm text-text">{t(locale, 'detail.held')}</p>
            <p className="mt-2">
              <HoldCountdown
                expiresAt={booking.holdExpiresAt}
                onExpired={load}
                label={t(locale, 'hold.label')}
                className="text-sm font-medium text-text"
              />
            </p>
            <Link
              to={`/payment?bookingId=${booking.id}`}
              className="mt-3 inline-flex items-center gap-2 rounded-pill bg-brand px-4 py-2 text-sm font-medium text-white"
            >
              {t(locale, 'payment.pay')}
            </Link>
          </>
        ) : booking.status === 'EXPIRED' ? (
          <p className="text-sm text-text">{t(locale, 'detail.expired')}</p>
        ) : (
          <p className="text-sm text-text">{statusLabel(booking.status)}</p>
        )}
      </section>

      {message && (
        <p
          role="status"
          className="rounded-medium border border-success bg-success-soft p-3 text-sm text-success"
        >
          {message}
        </p>
      )}
      {changeError && (
        <p
          role="alert"
          className="rounded-medium border border-accent bg-accent-soft p-3 text-sm text-accent-strong"
        >
          {changeError}
        </p>
      )}

      {displayedBookings.map((item: any, index: number) => (
        <section
          key={item.id}
          className="rounded-large border border-border bg-surface p-4 shadow-card"
          aria-label={index === 0 ? t(locale, 'detail.outbound') : t(locale, 'detail.linked')}
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-heading font-semibold text-text">
              {index === 0 ? t(locale, 'detail.details') : t(locale, 'detail.linkedTitle')} ·{' '}
              {item.reference}
            </h2>
            <span className="rounded-pill bg-background px-2.5 py-1 text-caption font-medium text-text">
              {statusLabel(item.status, locale)}
            </span>
          </div>

          <ul className="space-y-3">
            {(item.legs ?? []).map((leg: any) => (
              <li key={leg.id} className="rounded-medium border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-text">{leg.operatorName}</p>
                    <p className="text-sm text-muted">
                      {leg.boardingLocationName} → {leg.alightingLocationName}
                    </p>
                    <p className="flex items-center gap-1.5 text-sm text-muted">
                      <Calendar size={14} aria-hidden="true" />
                      {formatDateTime(leg.departureAt)}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-medium text-brand-strong">
                      {formatMoney(leg.totalAmount, leg.currency)}
                    </p>
                    <p className="text-caption text-muted">Fare saved at booking</p>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  {(leg.allocations ?? []).map((allocation: any) => {
                    const passenger = (item.passengers ?? []).find(
                      (p: any) => p.id === allocation.bookingPassengerId,
                    );
                    const avail = availabilities[leg.id];
                    const layoutSeats = normalizeLayoutSeats(
                      avail?.trip?.seatLayout?.layout,
                    ).filter((s) => s.kind === 'PASSENGER');
                    const occupied = new Set<string>(avail?.occupiedSeatIds ?? []);
                    const canChange =
                      index === 0 && item.status === 'PENDING_PAYMENT' && !!(avail as any);
                    return (
                      <div
                        key={allocation.id}
                        className="flex flex-wrap items-center gap-2 text-sm"
                      >
                        <span className="rounded-pill bg-brand-soft px-2.5 py-1 font-medium text-brand-strong">
                          {t(locale, 'detail.seat', { label: allocation.seatLabel })}
                        </span>
                        <span className="text-text">
                          {passenger?.fullName ?? t(locale, 'detail.passenger')}
                        </span>
                        {canChange && (
                          <>
                            <label htmlFor={`change-${allocation.id}`} className="sr-only">
                              {t(locale, 'detail.newSeat', {
                                name: passenger?.fullName ?? t(locale, 'detail.passenger'),
                              })}
                            </label>
                            <select
                              id={`change-${allocation.id}`}
                              aria-label={`New seat for ${passenger?.fullName ?? 'passenger'}`}
                              className="rounded-medium border border-border p-1.5 text-sm"
                              value={chosenSeats[allocation.id] ?? allocation.seatId}
                              onChange={(e) =>
                                setChosenSeats((prev) => ({
                                  ...prev,
                                  [allocation.id]: e.target.value,
                                }))
                              }
                            >
                              {layoutSeats
                                .filter(
                                  (seat) => !occupied.has(seat.id) || seat.id === allocation.seatId,
                                )
                                .map((seat) => (
                                  <option key={seat.id} value={seat.id}>
                                    {seat.label}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => changeSeat(allocation)}
                              disabled={
                                changingId === allocation.id ||
                                (chosenSeats[allocation.id] ?? allocation.seatId) ===
                                  allocation.seatId
                              }
                              className="inline-flex items-center gap-1 rounded-pill border border-brand px-2.5 py-1 text-xs font-medium text-brand-strong disabled:opacity-50"
                            >
                              <RefreshCw size={12} aria-hidden="true" />
                              {changingId === allocation.id
                                ? t(locale, 'detail.changing')
                                : t(locale, 'detail.changeSeat')}
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                {leg.fareSnapshot && (
                  <div className="mt-3 rounded-medium bg-background p-2.5 text-caption text-muted">
                    Saved fare:{' '}
                    {formatMoney(leg.fareSnapshot.operatorFare, leg.fareSnapshot.currency)} per seat
                    · snapshot {leg.fareSnapshot.policyVersion} · fare {leg.fareSnapshot.fareId}
                  </div>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-4 rounded-medium bg-background p-3">
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Users size={15} aria-hidden="true" />
              Passengers: {(item.passengers ?? []).map((p: any) => p.fullName).join(', ') || 'None'}
            </p>
            <p className="mt-1 text-sm text-muted">
              Seats: {bookingSeats(item).join(', ') || 'None'}
            </p>
            <p className="mt-2 flex flex-wrap justify-between gap-2 text-sm font-medium text-text">
              <span>Total fare</span>
              <span className="text-brand-strong">
                {formatMoney(item.totalAmount, item.currency)}
              </span>
            </p>
          </div>
        </section>
      ))}
    </div>
  );
}
