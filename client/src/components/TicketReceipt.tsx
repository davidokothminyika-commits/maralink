/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from 'react';
import { Bus, CircleCheck, Download, Printer, Receipt } from 'lucide-react';
import { useLocale, t } from '../i18n';
import { formatDateTime, formatMoney } from '../format';
import { downloadFile } from '../api';
import { printElement } from '../print';

/**
 * Receipt + e-ticket presentation matching docs/mockups/e_ticket(.png) and
 * e_ticket_desktop(.png). Data comes from the owner booking detail payload,
 * which includes tickets (with a server-rendered QR data URL) and payments.
 */

function formatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function formatDay(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
}

function TicketCard({
  ticket,
  booking,
  onPrint,
}: {
  ticket: any;
  booking: any;
  onPrint: () => void;
}) {
  const { locale } = useLocale();
  const [pdfState, setPdfState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [pdfError, setPdfError] = useState('');

  const leg =
    (booking.legs ?? []).find((l: any) => l.id === ticket.bookingLegId) ?? booking.legs?.[0];
  const passenger =
    (booking.passengers ?? []).find((p: any) => p.id === ticket.bookingPassengerId) ??
    booking.passengers?.[0];
  const allocation =
    (leg?.allocations ?? []).find((a: any) => a.bookingPassengerId === ticket.bookingPassengerId) ??
    leg?.allocations?.[0];
  const seatLabel = allocation?.seatLabel ?? '—';
  const fromName = leg?.boardingLocationName ?? '—';
  const toName = leg?.alightingLocationName ?? '—';
  const fromSub = leg?.boardingLocationCode ?? leg?.boardingLocationCountry ?? null;
  const toSub = leg?.alightingLocationCode ?? leg?.alightingLocationCountry ?? null;
  const departure = leg?.departureAt;

  async function handlePdf() {
    setPdfState('loading');
    setPdfError('');
    try {
      await downloadFile(`/tickets/${ticket.id}/pdf`, `${ticket.reference}.pdf`);
      setPdfState('idle');
    } catch (e) {
      setPdfState('error');
      setPdfError(e instanceof Error ? e.message : 'PDF download failed');
    }
  }

  return (
    <article
      data-testid="e-ticket-card"
      className="ticket-card overflow-hidden rounded-large border border-border bg-surface shadow-card"
      aria-label={`E-ticket ${ticket.reference}`}
    >
      <div className="p-5 md:grid md:grid-cols-12 md:gap-6 md:p-7">
        {/* Left: operator, journey, traveller and references */}
        <div className="md:col-span-7 md:border-r md:border-dashed md:border-border md:pr-7">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                <Bus size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-heading font-semibold text-text">
                  {leg?.operatorName ?? 'Maralink'}
                </p>
                <p className="text-caption text-muted">{t(locale, 'ticket.busTicket')}</p>
              </div>
            </div>
            <span
              className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-success-soft px-3 py-1 text-caption font-medium text-success"
              data-testid="ticket-valid-badge"
            >
              <CircleCheck size={14} aria-hidden="true" />
              {ticket.status === 'ACTIVE' ? t(locale, 'ticket.valid') : ticket.status}
            </span>
          </div>

          {/* Journey timeline */}
          <div className="mt-4 grid grid-cols-[auto_1fr_auto] items-center gap-3 border-t border-border pt-4">
            <div className="flex items-start gap-2">
              <span
                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-accent"
                aria-hidden="true"
              />
              <div>
                <p className="text-numeric font-medium leading-7 tabular-nums text-text">
                  {formatTime(departure)}
                </p>
                <p className="text-label font-medium text-text">{fromName}</p>
                {fromSub && <p className="text-caption text-muted">{fromSub}</p>}
              </div>
            </div>

            <div className="flex flex-col items-center gap-1 px-1">
              <span className="flex w-full items-center gap-1 text-muted" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                <Bus size={14} />
                <span className="h-px flex-1 bg-border" />
              </span>
              <span className="whitespace-nowrap text-caption tabular-nums text-muted">
                {formatDay(departure)}
              </span>
            </div>

            <div className="flex items-start justify-end gap-2 text-right">
              <div>
                <p className="flex h-7 items-center justify-end text-muted" aria-hidden="true">
                  <span className="text-numeric leading-7">→</span>
                </p>
                <p className="text-label font-medium text-text">{toName}</p>
                {toSub && <p className="text-caption text-muted">{toSub}</p>}
              </div>
              <span
                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="my-4 border-t border-dashed border-border" />

          {/* Metadata grid */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
            <div className="flex flex-col gap-1">
              <dt className="text-caption text-muted">{t(locale, 'ticket.traveller')}</dt>
              <dd className="text-label font-medium text-text">
                {passenger?.fullName ?? 'Passenger'}
              </dd>
            </div>
            <div className="flex flex-col items-end gap-1">
              <dt className="text-caption text-muted">{t(locale, 'ticket.seat')}</dt>
              <dd>
                <span
                  data-testid="ticket-seat"
                  className="inline-flex items-center rounded-pill bg-brand-soft px-3 py-1 text-label font-medium tabular-nums text-brand-strong"
                >
                  {seatLabel}
                </span>
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-caption text-muted">Route</dt>
              <dd className="text-label font-medium text-text" data-testid="ticket-route">
                {fromName} to {toName}
              </dd>
            </div>
            <div className="flex flex-col items-end gap-1">
              <dt className="text-caption text-muted">Date / Time</dt>
              <dd
                className="text-label font-medium tabular-nums text-text"
                data-testid="ticket-datetime"
              >
                {formatDay(departure)} {formatTime(departure)}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-caption text-muted">{t(locale, 'ticket.bookingRef')}</dt>
              <dd className="text-label font-medium tabular-nums text-text">{booking.reference}</dd>
            </div>
            <div className="flex flex-col items-end gap-1">
              <dt className="text-caption text-muted">{t(locale, 'ticket.ticketId')}</dt>
              <dd
                className="text-label font-medium tabular-nums text-text"
                data-testid="ticket-reference"
              >
                {ticket.reference}
              </dd>
            </div>
          </dl>
        </div>

        {/* Right: QR + actions */}
        <div className="mt-5 flex flex-col items-center gap-4 border-t border-dashed border-border pt-5 md:col-span-5 md:mt-0 md:justify-center md:border-l md:border-t-0 md:pl-7 md:pt-0">
          <p className="hidden self-start text-caption text-muted md:block">Boarding pass</p>
          <div className="rounded-medium border border-border bg-surface p-3">
            {ticket.qrDataUrl ? (
              <img
                data-testid="ticket-qr"
                src={ticket.qrDataUrl}
                alt={`QR code for ticket ${ticket.reference}`}
                width={184}
                height={184}
                className="h-44 w-44 md:h-48 md:w-48"
              />
            ) : (
              <div className="flex h-44 w-44 items-center justify-center rounded-small bg-background p-3 text-center text-caption text-muted">
                QR unavailable
              </div>
            )}
          </div>
          <p className="max-w-[16rem] text-center text-caption text-muted">
            {t(locale, 'ticket.qrHint')}
          </p>

          <div className="no-print flex w-full flex-col gap-2 sm:flex-row md:flex-col">
            <button
              type="button"
              data-testid="ticket-print"
              onClick={onPrint}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-pill border border-brand px-4 py-2 text-label font-medium text-brand-strong transition-colors hover:bg-brand-soft"
            >
              <Printer size={16} aria-hidden="true" />
              {t(locale, 'ticket.print')}
            </button>
            <button
              type="button"
              data-testid="ticket-pdf"
              onClick={handlePdf}
              disabled={pdfState === 'loading'}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-pill bg-brand px-4 py-2 text-label font-medium text-white transition-colors hover:bg-brand-strong disabled:opacity-60"
            >
              <Download size={16} aria-hidden="true" />
              {pdfState === 'loading' ? '…' : t(locale, 'ticket.downloadPdf')}
            </button>
          </div>
          {pdfState === 'error' && pdfError && (
            <p role="alert" className="text-center text-caption text-accent-strong">
              {pdfError}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

/** Receipt + all e-tickets for a confirmed booking. */
export default function BookingReceipt({ booking }: { booking: any }) {
  const { locale } = useLocale();
  const areaRef = useRef<HTMLDivElement>(null);
  const tickets: any[] = booking?.tickets ?? [];
  const payment: any =
    (booking?.payments ?? []).find((p: any) => p.status === 'SUCCEEDED') ??
    booking?.payments?.[0] ??
    null;
  const amount = payment?.amount ?? booking?.totalAmount;
  const currency = payment?.currency ?? booking?.currency ?? 'KES';

  function handlePrint() {
    if (areaRef.current) void printElement(areaRef.current, `Receipt ${booking?.reference ?? ''}`);
  }

  return (
    <div ref={areaRef} id="receipt" data-testid="receipt-tickets" className="space-y-5">
      {/* Payment receipt */}
      <section
        data-testid="payment-receipt"
        className="rounded-large border border-border bg-surface p-5 shadow-card"
        aria-label="Payment receipt"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Receipt size={18} className="text-brand" aria-hidden="true" />
            <h2 className="text-heading font-semibold text-text">{t(locale, 'receipt.title')}</h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-pill bg-success-soft px-3 py-1 text-caption font-medium text-success">
            <CircleCheck size={13} aria-hidden="true" />
            {t(locale, 'receipt.paidBadge')}
          </span>
        </div>
        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-caption text-muted">{t(locale, 'receipt.amount')}</dt>
            <dd className="text-numeric font-semibold text-brand-strong">
              {formatMoney(amount, currency)}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-caption text-muted">{t(locale, 'receipt.mpesaRef')}</dt>
            <dd
              className="break-all text-label font-medium tabular-nums text-text"
              data-testid="mpesa-reference"
            >
              {payment?.providerReceipt ?? '—'}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-caption text-muted">{t(locale, 'receipt.paidAt')}</dt>
            <dd className="text-label text-text">
              {payment?.confirmedAt || payment?.createdAt
                ? formatDateTime(payment.confirmedAt ?? payment.createdAt)
                : '—'}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-caption text-muted">{t(locale, 'receipt.method')}</dt>
            <dd className="text-label text-text">{t(locale, 'receipt.mpesa')}</dd>
          </div>
        </dl>
      </section>

      {/* E-tickets */}
      {tickets.length > 0 ? (
        tickets.map((ticket) => (
          <TicketCard key={ticket.id} ticket={ticket} booking={booking} onPrint={handlePrint} />
        ))
      ) : (
        <p className="rounded-large border border-dashed border-border bg-surface p-4 text-sm text-muted">
          Tickets are being issued. Refresh in a moment.
        </p>
      )}
    </div>
  );
}
