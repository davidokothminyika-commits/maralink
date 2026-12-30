/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Download, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useLocale, t } from '../i18n';
import { formatMoney } from '../format';

type Stage = 'idle' | 'initiating' | 'waiting' | 'success' | 'failed';

export default function PaymentPage() {
  const { locale } = useLocale();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const bookingId = searchParams.get('bookingId') ?? '';

  const [booking, setBooking] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [editingPhone, setEditingPhone] = useState(false);
  const [stage, setStage] = useState<Stage>('idle');
  const [paymentId, setPaymentId] = useState('');
  const [polling, setPolling] = useState(false);

  const load = useCallback(async () => {
    if (!bookingId) {
      setError('Missing booking');
      setLoading(false);
      return;
    }
    try {
      const data = await api(`/bookings/${bookingId}`);
      setBooking(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (user?.phone && !phone) setPhone(user.phone);
  }, [user, phone]);

  const total = (booking?.legs ?? []).reduce((s: number, l: any) => s + (l.totalAmount ?? 0), 0);
  const currency = booking?.legs?.[0]?.currency ?? 'KES';

  async function pay() {
    if (!bookingId) return;
    setStage('initiating');
    setError('');
    try {
      const res = await api('/payments/initiate', { method: 'POST', body: JSON.stringify({ bookingId }) });
      const payment = res?.payment ?? res?.data?.payment ?? res;
      setPaymentId(payment.id);
      setStage('waiting');
    } catch (e: any) {
      setError(e.message);
      setStage('failed');
    }
  }

  // Poll status while waiting.
  useEffect(() => {
    if (stage !== 'waiting' || !paymentId) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await api(`/payments/${paymentId}/status`, { method: 'POST' });
        const payment = res?.payment ?? res?.data?.payment ?? res;
        const refreshed = await api(`/bookings/${bookingId}`);
        setBooking(refreshed);
        if (refreshed?.status === 'CONFIRMED') {
          setStage('success');
          return;
        }
        if (payment?.status === 'FAILED' || payment?.status === 'REQUIRES_RECONCILIATION') {
          setStage('failed');
          return;
        }
      } catch {
        // keep waiting
      }
      if (!cancelled) setTimeout(tick, 2000);
    };
    setPolling(true);
    tick();
    return () => {
      cancelled = true;
      setPolling(false);
    };
  }, [stage, paymentId, bookingId]);

  if (loading) return <p className="text-sm text-muted">{t(locale, 'detail.loading')}</p>;
  if (error && !booking) {
    return (
      <div className="space-y-3">
        <p role="alert" className="rounded-medium border border-accent bg-accent-soft p-3 text-sm text-accent-strong">{error}</p>
        <Link to="/bookings" className="inline-flex items-center gap-2 text-sm font-medium text-brand-strong">
          <ArrowLeft size={15} aria-hidden="true" /> {t(locale, 'payment.back')}
        </Link>
      </div>
    );
  }

  const tickets = (booking?.legs ?? []).flatMap((leg: any) =>
    (booking?.tickets ?? []).filter((tk: any) => tk.bookingLegId === leg.id),
  );

  return (
    <div className="space-y-5">
      <Link to={`/bookings/${bookingId}`} className="inline-flex items-center gap-2 text-sm font-medium text-brand-strong">
        <ArrowLeft size={15} aria-hidden="true" /> {t(locale, 'payment.back')}
      </Link>
      <h1 className="text-display font-semibold text-text">{t(locale, 'payment.title')}</h1>

      {booking && (
        <section className="rounded-large border border-border bg-surface p-4 shadow-card">
          <p className="text-sm text-muted">{booking.reference}</p>
          <p className="text-heading font-semibold text-brand-strong">{formatMoney(total, currency)}</p>
        </section>
      )}

      {stage === 'idle' && (
        <section className="rounded-large border border-border bg-surface p-4 shadow-card space-y-3">
          <label className="block text-sm font-medium text-text" htmlFor="phone">{t(locale, 'payment.phone')}</label>
          <div className="flex gap-2">
            <input
              id="phone"
              className="flex-1 rounded-medium border border-border p-2 text-sm"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={!editingPhone && !!user?.phone}
            />
            <button type="button" onClick={() => setEditingPhone((v) => !v)} className="rounded-pill border border-brand px-3 py-1 text-xs font-medium text-brand-strong">
              {t(locale, 'payment.changePhone')}
            </button>
          </div>
          <button type="button" onClick={pay} className="w-full rounded-pill bg-brand px-4 py-2 text-sm font-medium text-white">
            {t(locale, 'payment.pay')}
          </button>
        </section>
      )}

      {stage === 'initiating' && (
        <p className="text-sm text-muted">{t(locale, 'payment.paying')}</p>
      )}

      {stage === 'waiting' && (
        <section className="rounded-large border border-border bg-surface p-4 shadow-card space-y-2">
          <p className="text-sm text-text">{t(locale, 'payment.waiting')}</p>
          {polling && <RefreshCw size={16} className="animate-spin text-muted" aria-hidden="true" />}
        </section>
      )}

      {stage === 'success' && (
        <section className="rounded-large border border-success bg-success-soft p-4 shadow-card space-y-3">
          <p className="text-sm font-medium text-success">{t(locale, 'payment.success')}</p>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/v1/bookings/${bookingId}`} className="rounded-pill border border-brand px-3 py-1 text-xs font-medium text-brand-strong">
              {t(locale, 'payment.receipt')}
            </a>
            {tickets.map((tk: any) => (
              <a key={tk.id} href={`/api/v1/tickets/${tk.id}/pdf`} className="inline-flex items-center gap-1 rounded-pill border border-brand px-3 py-1 text-xs font-medium text-brand-strong">
                <Download size={12} aria-hidden="true" /> {t(locale, 'payment.ticket')} {tk.reference}
              </a>
            ))}
          </div>
        </section>
      )}

      {stage === 'failed' && (
        <section className="rounded-large border border-accent bg-accent-soft p-4 shadow-card space-y-3">
          <p className="text-sm font-medium text-accent-strong">{error || t(locale, 'payment.failed')}</p>
          <button type="button" onClick={() => setStage('idle')} className="rounded-pill border border-brand px-3 py-1 text-xs font-medium text-brand-strong">
            {t(locale, 'payment.tryAgain')}
          </button>
        </section>
      )}
    </div>
  );
}
