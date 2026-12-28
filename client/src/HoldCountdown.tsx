import { useEffect, useState } from 'react';
import { useLocale, t } from './i18n';

function formatRemaining(ms: number): string {
  if (ms <= 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Server-authoritative hold expiry shown as a live countdown. */
export default function HoldCountdown({
  expiresAt,
  onExpired,
  label,
  className = '',
}: {
  expiresAt: string;
  onExpired?: () => void;
  label?: string;
  className?: string;
}) {
  const { locale } = useLocale();
  const resolvedLabel = label ?? t(locale, 'hold.label');
  const target = new Date(expiresAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  const [notified, setNotified] = useState(false);

  useEffect(() => {
    setNow(Date.now());
    setNotified(false);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    if (!notified && now >= target) {
      setNotified(true);
      onExpired?.();
    }
  }, [now, target, notified, onExpired]);

  const remaining = target - now;
  const expired = remaining <= 0;
  return (
    <span
      className={`inline-flex items-center gap-1.5 tabular-nums ${className}`}
      data-testid="hold-countdown"
      role="timer"
      aria-live="off"
    >
      <span>{resolvedLabel}:</span>
      <strong className={expired ? 'text-accent-strong' : ''}>{formatRemaining(remaining)}</strong>
    </span>
  );
}
