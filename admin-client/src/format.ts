export function formatMoney(value: string | number, currency = 'KES'): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${currency} ${value}`;
  return `${currency} ${n.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-KE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

import type { Locale } from '@maralink/shared';
import { translate } from './i18n';

export function statusLabel(status: string, locale: Locale = 'en'): string {
  switch (status) {
    case 'PENDING_PAYMENT':
      return translate(locale, 'status.pending');
    case 'EXPIRED':
      return translate(locale, 'status.expired');
    case 'CANCELLED':
      return translate(locale, 'status.cancelled');
    case 'CONFIRMED':
      return translate(locale, 'status.confirmed');
    default:
      return status;
  }
}

export function dateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
