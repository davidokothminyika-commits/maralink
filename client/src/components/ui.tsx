import type { ButtonHTMLAttributes, ReactNode } from 'react';
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock3,
  Info,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive';
export type ButtonSize = 'md' | 'sm';

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md'): string {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-pill font-label text-label transition-colors duration-fast ease-out disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';
  const sizes: Record<ButtonSize, string> = {
    md: 'min-h-[48px] px-5 py-3',
    sm: 'min-h-[44px] px-3 py-2',
  };
  const variants: Record<ButtonVariant, string> = {
    // Orange is the main action. Dark text keeps AA contrast on the accent.
    primary:
      'border border-accent-strong bg-accent text-text hover:bg-accent-strong hover:text-white',
    // Secondary stays quiet and uses blue only for the focus/navigation cue.
    secondary: 'border border-border bg-surface text-text hover:border-brand hover:bg-brand-soft',
    // Blue text for navigation or informational links.
    tertiary: 'bg-transparent text-brand-strong hover:bg-brand-soft',
    // Destructive is outlined and paired with an icon and label, never colour alone.
    destructive:
      'border border-accent-strong bg-accent-soft text-accent-strong hover:border-accent-strong hover:bg-surface',
  };
  return cx(base, sizes[size], variants[variant]);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(buttonClass(variant, size), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}

export function Card({
  children,
  className,
  ariaLabel,
  as: Tag = 'section',
}: {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
  as?: 'section' | 'div' | 'article' | 'form';
}) {
  return (
    <Tag
      aria-label={ariaLabel}
      className={cx(
        'rounded-large border border-border bg-surface p-4 shadow-card sm:p-6',
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export function SectionHeading({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <h2 id={id} className={cx('font-heading text-heading text-text', className)}>
      {children}
    </h2>
  );
}

export function PageHeader({
  title,
  subtitle,
  meta,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-display text-text">{title}</h1>
        {subtitle && (
          <div className="mt-1 max-w-2xl font-body text-body text-muted">{subtitle}</div>
        )}
        {meta && (
          <div className="mt-2 flex flex-wrap items-center gap-2 font-caption text-caption text-muted">
            {meta}
          </div>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const BADGE_TONES: Record<BadgeTone, string> = {
  success: 'bg-success-soft text-success border-success',
  warning: 'bg-accent-soft text-accent-strong border-accent',
  danger: 'bg-accent-soft text-accent-strong border-accent-strong',
  info: 'bg-brand-soft text-brand-strong border-brand',
  neutral: 'bg-background text-muted border-border',
};

function badgeTone(status: string): BadgeTone {
  const s = status.toUpperCase();
  if (
    ['APPROVED', 'VERIFIED', 'PUBLISHED', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'SUCCESS'].includes(s)
  ) {
    return 'success';
  }
  if (['REJECTED', 'CANCELLED', 'REVOKED', 'FAILED', 'SUSPENDED'].includes(s)) return 'danger';
  if (['SUBMITTED', 'UNDER_REVIEW', 'PENDING', 'PENDING_PAYMENT', 'EXPIRED'].includes(s))
    return 'warning';
  if (['DRAFT', 'NEW'].includes(s)) return 'neutral';
  return 'info';
}

const BADGE_ICONS: Record<BadgeTone, LucideIcon> = {
  success: CircleCheck,
  warning: Clock3,
  danger: CircleX,
  info: Info,
  neutral: CircleHelp,
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string;
  className?: string;
}) {
  const tone = badgeTone(status);
  const Icon = BADGE_ICONS[tone];
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 font-label text-caption',
        BADGE_TONES[tone],
        className,
      )}
      data-status={status}
    >
      <Icon size={14} aria-hidden="true" />
      <span>{label ?? status}</span>
    </span>
  );
}

export type AlertTone = 'info' | 'success' | 'warning' | 'error';

const ALERT_TONES: Record<AlertTone, { classes: string; icon: LucideIcon }> = {
  info: { classes: 'border-brand bg-brand-soft text-brand-strong', icon: Info },
  success: { classes: 'border-success bg-success-soft text-success', icon: CircleCheck },
  warning: { classes: 'border-accent bg-accent-soft text-accent-strong', icon: TriangleAlert },
  error: { classes: 'border-accent-strong bg-accent-soft text-accent-strong', icon: CircleX },
};

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: AlertTone;
  children: ReactNode;
  className?: string;
}) {
  const { classes, icon: Icon } = ALERT_TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'flex items-start gap-2 rounded-medium border px-4 py-3 font-body text-label',
        classes,
        className,
      )}
    >
      <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EmptyState({
  icon: Icon = CircleHelp,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-large border border-border bg-surface px-6 py-10 text-center shadow-card">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-strong">
        <Icon size={22} aria-hidden="true" />
      </span>
      <p className="font-heading text-heading text-text">{title}</p>
      {description && <p className="max-w-sm font-body text-body text-muted">{description}</p>}
      {action}
    </div>
  );
}

export function ListSkeleton({
  label,
  rows = 5,
  className,
}: {
  label: string;
  rows?: number;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={cx('space-y-2', className)}>
      <span className="sr-only">{label}</span>
      <div className="h-10 animate-pulse rounded-medium bg-brand-soft" aria-hidden="true" />
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex h-16 animate-pulse items-center rounded-medium bg-brand-soft"
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

export const inputClass =
  'w-full min-h-[48px] rounded-medium border border-border bg-surface px-3 py-2.5 font-body text-body text-text placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60';

export const selectClass = inputClass;

export function Field({
  label,
  htmlFor,
  children,
  hint,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="font-label text-label text-text">
        {label}
      </label>
      {children}
      {hint && <p className="font-caption text-caption text-muted">{hint}</p>}
    </div>
  );
}
