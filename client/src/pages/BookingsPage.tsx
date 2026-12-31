/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Ticket } from 'lucide-react';
import { api } from '../api';
import { formatDateTime, formatMoney, statusLabel } from '../format';
import HoldCountdown from '../HoldCountdown';
import { useLocale, t } from '../i18n';

export default function BookingsPage() {
  const { locale } = useLocale();
  const [bookings, setBookings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api('/bookings');
      setBookings(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Ticket size={24} className="text-brand" aria-hidden="true" />
        <h1 className="text-display font-semibold text-text">{t(locale, 'bookings.title')}</h1>
      </div>
      {loading && <p className="text-sm text-muted">{t(locale, 'bookings.loading')}</p>}
      {error && (
        <p role="alert" className="text-sm text-accent-strong">
          {error}
        </p>
      )}
      {!loading && !error && bookings.length === 0 && (
        <div className="rounded-large border border-border bg-surface p-6 text-center shadow-card">
          <p className="text-text">{t(locale, 'bookings.empty')}</p>
          <Link
            to="/search"
            className="mt-3 inline-flex items-center gap-2 rounded-pill bg-brand px-4 py-2 text-sm text-white"
          >
            {t(locale, 'bookings.findBus')}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      )}
      <ul className="space-y-3">
        {bookings.map((booking) => {
          const allLegs = [
            ...(booking.legs ?? []),
            ...(booking.linkedBookings ?? []).flatMap((b: any) => b.legs ?? []),
          ];
          return (
            <li
              key={booking.id}
              className="rounded-large border border-border bg-surface p-4 shadow-card"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-text">{booking.reference}</p>
                  <p className="text-sm text-muted">
                    {allLegs
                      .map(
                        (leg: any) => `${leg.boardingLocationName} → ${leg.alightingLocationName}`,
                      )
                      .join(' · ')}
                  </p>
                  <p className="mt-1 text-sm text-muted">{formatDateTime(booking.createdAt)}</p>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-block rounded-pill px-2.5 py-1 text-caption font-medium ${
                      booking.status === 'PENDING_PAYMENT'
                        ? 'bg-accent-soft text-accent-strong'
                        : 'bg-brand-soft text-brand-strong'
                    }`}
                  >
                    {statusLabel(booking.status, locale)}
                  </span>
                  <p className="mt-1 font-medium text-brand-strong">
                    {formatMoney(booking.totalAmount, booking.currency)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                {booking.status === 'PENDING_PAYMENT' ? (
                  <HoldCountdown
                    expiresAt={booking.holdExpiresAt}
                    onExpired={load}
                    className="text-sm text-muted"
                  />
                ) : (
                  <span />
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {booking.status === 'CONFIRMED' && (
                    <Link
                      to={`/bookings/${booking.id}#receipt`}
                      data-testid="bookings-receipt-link"
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-pill bg-brand px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-strong"
                    >
                      <Ticket size={15} aria-hidden="true" />
                      {t(locale, 'bookings.receiptTicket')}
                    </Link>
                  )}
                  <Link
                    to={`/bookings/${booking.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-strong"
                  >
                    {t(locale, 'bookings.view')}
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
