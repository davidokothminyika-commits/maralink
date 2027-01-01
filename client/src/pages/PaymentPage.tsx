/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import { normalizeKenyanPhone, toKenyanPhoneInputValue } from '@maralink/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { useLocale, t } from '../i18n';
import { formatMoney } from '../format';
import BookingReceipt from '../components/TicketReceipt';
import { PhoneField } from '../components/PhoneInput';

type Stage = 'idle' | 'initiating' | 'waiting' | 'success' | 'failed';

/** Fast poll interval while the STK push is being delivered/confirmed. */
const FAST_POLL_MS = 2_000;
/** Polling starts backing off after the first ~10 seconds. */
const SLOW_DOWN_AFTER_MS = 10_000;
/** Once the wait passes ~2 minutes, show the "still confirming" reassurance. */
const STILL_CONFIRMING_AFTER_MS = 120_000;

/** Backoff schedule for status polling: 2s for the first ~10s, then slower,
 * capped at 10s, so a long-running STK push does not hammer the status API. */
function nextPollDelayMs(elapsedMs: number): number {
  if (elapsedMs < SLOW_DOWN_AFTER_MS) return FAST_POLL_MS;
  if (elapsedMs < 25_000) return 4_000;
  if (elapsedMs < 45_000) return 5_000;
  if (elapsedMs < 75_000) return 7_000;
  return 10_000;
}

export default function PaymentPage() {
  const { locale } = useLocale();
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const bookingId = searchParams.get('bookingId') ?? '';

  const [booking, setBooking] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState(toKenyanPhoneInputValue(user?.phone));
  const [phoneError, setPhoneError] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [paymentId, setPaymentId] = useState('');
  const [polling, setPolling] = useState(false);
  const [stillConfirming, setStillConfirming] = useState(false);
  const phonePrefilledRef = useRef(false);
  /** Lets the "check now" button trigger an immediate status poll. */
  const checkNowRef = useRef<() => void>(() => {});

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
    if (!phonePrefilledRef.current && user?.phone) {
      setPhone(toKenyanPhoneInputValue(user.phone));
      phonePrefilledRef.current = true;
    }
  }, [user]);

  const total = (booking?.legs ?? []).reduce((s: number, l: any) => s + (l.totalAmount ?? 0), 0);
  const currency = booking?.legs?.[0]?.currency ?? 'KES';

  async function pay() {
    if (!bookingId) return;
    const normalized = normalizeKenyanPhone(phone);
    if (!phone.trim()) {
      setPhoneError(t(locale, 'payment.phoneRequired'));
      setError(t(locale, 'payment.phoneRequired'));
      setStage('failed');
      return;
    }
    if (!normalized.e164) {
      setPhoneError(t(locale, 'payment.phoneInvalid'));
      setError(t(locale, 'payment.phoneInvalid'));
      setStage('failed');
      return;
    }
    setStage('initiating');
    setError('');
    setPhoneError('');
    setStillConfirming(false);
    try {
      const res = await api('/payments/initiate', {
        method: 'POST',
        body: JSON.stringify({ bookingId, phone: normalized.e164 }),
      });
      const payment = res?.payment ?? res?.data?.payment ?? res;
      setPaymentId(payment.id);
      setStage('waiting');
    } catch (e: any) {
      setError(e.message);
      setStage('failed');
    }
  }

  // Poll status while waiting. Fast for the first ~10s, then back off. The
  // server keeps an indeterminate provider result PENDING, so this loop must
  // treat "still pending" as normal and never invent a client-side failure.
  useEffect(() => {
    if (stage !== 'waiting' || !paymentId) return;
    let cancelled = false;
    let inFlight = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const startedAt = Date.now();

    const tick = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      let terminal = false;
      try {
        const res = await api(`/payments/${paymentId}/status`, { method: 'POST' });
        const payment = res?.payment ?? res?.data?.payment ?? res;
        const refreshed = await api(`/bookings/${bookingId}`);
        if (cancelled) return;
        setBooking(refreshed);
        if (refreshed?.status === 'CONFIRMED') {
          terminal = true;
          setStage('success');
          return;
        }
        if (payment?.status === 'FAILED' || payment?.status === 'REQUIRES_RECONCILIATION') {
          terminal = true;
          setStage('failed');
          return;
        }
        if (Date.now() - startedAt >= STILL_CONFIRMING_AFTER_MS) {
          setStillConfirming(true);
        }
      } catch {
        // Transient network/server error: keep waiting and retry.
      } finally {
        inFlight = false;
      }
      if (!cancelled && !terminal) {
        const elapsed = Date.now() - startedAt;
        timer = setTimeout(() => {
          void tick();
        }, nextPollDelayMs(elapsed));
      }
    };

    // Immediate manual re-check used by the "check status now" button.
    checkNowRef.current = () => {
      if (cancelled || inFlight) return;
      if (timer) clearTimeout(timer);
      void tick();
    };

    setPolling(true);
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      checkNowRef.current = () => {};
      setPolling(false);
    };
  }, [stage, paymentId, bookingId]);

  if (loading) return <p className="text-sm text-muted">{t(locale, 'detail.loading')}</p>;
  if (error && !booking) {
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
          <ArrowLeft size={15} aria-hidden="true" /> {t(locale, 'payment.back')}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Link
        to={`/bookings/${bookingId}`}
        className="inline-flex items-center gap-2 text-sm font-medium text-brand-strong"
      >
        <ArrowLeft size={15} aria-hidden="true" /> {t(locale, 'payment.back')}
      </Link>
      <h1 className="text-display font-semibold text-text">{t(locale, 'payment.title')}</h1>

      {booking && (
        <section className="rounded-large border border-border bg-surface p-4 shadow-card">
          <p className="text-sm text-muted">{booking.reference}</p>
          <p className="text-heading font-semibold text-brand-strong">
            {formatMoney(total, currency)}
          </p>
        </section>
      )}

      {stage === 'idle' && (
        <section className="rounded-large border border-border bg-surface p-4 shadow-card space-y-3">
          <PhoneField
            label={t(locale, 'payment.phone')}
            id="phone"
            value={phone}
            onChange={(v) => {
              setPhone(v);
              if (phoneError) setPhoneError('');
            }}
            error={phoneError}
            required
            autoComplete="tel"
          />
          <button
            type="button"
            onClick={pay}
            className="w-full rounded-pill bg-brand px-4 py-3 text-sm font-medium text-white"
          >
            {t(locale, 'payment.pay')}
          </button>
        </section>
      )}

      {stage === 'initiating' && (
        <p className="text-sm text-muted">{t(locale, 'payment.paying')}</p>
      )}

      {stage === 'waiting' && (
        <section
          className="rounded-large border border-border bg-surface p-4 shadow-card space-y-3"
          aria-live="polite"
        >
          <div className="flex items-center gap-2">
            {polling && (
              <RefreshCw size={16} className="animate-spin text-muted" aria-hidden="true" />
            )}
            <p className="text-sm font-medium text-text">
              {stillConfirming
                ? t(locale, 'payment.stillConfirming')
                : t(locale, 'payment.waiting')}
            </p>
          </div>
          {stillConfirming && (
            <div className="space-y-2">
              <p className="text-xs leading-relaxed text-muted">
                {t(locale, 'payment.stillConfirmingHint')}
              </p>
              <button
                type="button"
                onClick={() => checkNowRef.current()}
                className="rounded-pill border border-brand px-4 py-2 text-xs font-medium text-brand-strong"
              >
                {t(locale, 'payment.checkNow')}
              </button>
            </div>
          )}
        </section>
      )}

      {stage === 'success' && (
        <div className="space-y-5">
          <section className="rounded-large border border-success bg-success-soft p-4 shadow-card">
            <p className="text-sm font-medium text-success">{t(locale, 'payment.success')}</p>
            <Link
              to="/bookings"
              className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-strong"
            >
              {t(locale, 'bookings.title')}
              <span aria-hidden="true">→</span>
            </Link>
          </section>
          {booking && <BookingReceipt booking={booking} />}
        </div>
      )}

      {stage === 'failed' && (
        <section className="rounded-large border border-accent bg-accent-soft p-4 shadow-card space-y-3">
          <p className="text-sm font-medium text-accent-strong">
            {error || t(locale, 'payment.failed')}
          </p>
          <button
            type="button"
            onClick={() => setStage('idle')}
            className="rounded-pill border border-brand px-3 py-1 text-xs font-medium text-brand-strong"
          >
            {t(locale, 'payment.tryAgain')}
          </button>
        </section>
      )}
    </div>
  );
}
