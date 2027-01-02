import { forwardRef, useEffect, useId, useState } from 'react';
import {
  KENYA_DIAL_CODE,
  extractKenyanLocalDigits,
  formatKenyanPhoneForDisplay,
  getKenyanPhoneValidationReason,
  needsKenyanPhoneConfirmation,
  type KenyanPhoneLengthConfig,
} from '@maralink/shared';
import { getPhoneConfig } from '../phoneConfig';
import { cx, inputClass } from './ui';

export interface PhoneInputProps {
  value: string;
  onChange: (localDigits: string) => void;
  id?: string;
  name?: string;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  autoComplete?: string;
  hint?: string;
  error?: string;
  describedById?: string;
  className?: string;
  inputClassName?: string;
  config?: KenyanPhoneLengthConfig;
}

/**
 * Kenyan phone input with a fixed +254 prefix. The value is the local digits only.
 * Does not silently truncate; accepts configured min/max lengths.
 */
export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  {
    value,
    onChange,
    id,
    name,
    placeholder = '712345678',
    disabled,
    required,
    autoComplete = 'tel-national',
    hint,
    error,
    describedById,
    className,
    inputClassName,
    config = getPhoneConfig(),
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const ariaDescribedBy = [describedById, hintId, errorId].filter(Boolean).join(' ') || undefined;

  function handleChange(raw: string) {
    // Accept common paste formats (07..., 254..., +254...) and normalize to local digits.
    const hasCountryOrTrunk = /(?:^\+?254|^0)/.test(raw.trim()) || raw.replace(/\D/g, '').length > config.maxLocalDigits;
    const local = hasCountryOrTrunk ? extractKenyanLocalDigits(raw) : raw.replace(/\D/g, '');
    // Never silently cut off digits.
    onChange(local);
  }

  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <div
        className={cx(
          'flex min-h-[48px] items-stretch overflow-hidden rounded-medium border bg-surface focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
          error ? 'border-accent-strong' : 'border-border',
          disabled && 'opacity-60',
        )}
      >
        <span
          className="inline-flex items-center border-r border-border bg-brand-soft px-3 font-body text-body text-text"
          aria-hidden="true"
        >
          {KENYA_DIAL_CODE}
        </span>
        <input
          ref={ref}
          id={inputId}
          name={name}
          type="tel"
          inputMode="numeric"
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={ariaDescribedBy}
          aria-label={undefined}
          onChange={(e) => handleChange(e.target.value)}
          className={cx(
            inputClass,
            'min-h-0 rounded-none border-0 focus-visible:outline-none',
            inputClassName,
          )}
        />
      </div>
      {hint && !error && (
        <p id={hintId} className="font-caption text-caption text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="font-caption text-caption text-accent-strong" role="alert">
          {error}
        </p>
      )}
    </div>
  );
});

export interface PhoneFieldProps extends PhoneInputProps {
  label: string;
  containerClassName?: string;
}

export function PhoneField({ label, containerClassName, ...props }: PhoneFieldProps) {
  const generatedId = useId();
  const id = props.id ?? generatedId;
  return (
    <div className={cx('flex flex-col gap-1.5', containerClassName)}>
      <label htmlFor={id} className="font-label text-label text-text">
        {label}
      </label>
      <PhoneInput {...props} id={id} />
    </div>
  );
}

export interface PhoneConfirmStrings {
  prompt?: string;
  edit?: string;
  confirm?: string;
}

/**
 * Confirmation block shown when a valid number is longer than the normal 9 digits.
 * The caller is responsible for gating submit on `confirmed`.
 */
export function PhoneConfirmPrompt({
  localDigits,
  confirmed,
  onEdit,
  onConfirm,
  strings,
}: {
  localDigits: string;
  confirmed: boolean;
  onEdit: () => void;
  onConfirm: () => void;
  strings?: PhoneConfirmStrings;
}) {
  if (!needsKenyanPhoneConfirmation(localDigits)) return null;
  const full = formatKenyanPhoneForDisplay(`${KENYA_DIAL_CODE}${localDigits}`);
  return (
    <div className="rounded-medium border border-border bg-brand-soft p-3" aria-live="polite">
      <p className="font-label text-label text-text">
        {strings?.prompt ?? 'Is this number correct?'}
      </p>
      <p className="mt-1 font-body text-body text-text">{full}</p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onEdit} className="rounded-pill border border-border px-3 py-2 text-sm">
          {strings?.edit ?? 'Edit'}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={confirmed}
          className="rounded-pill bg-brand px-3 py-2 text-sm text-white disabled:opacity-60"
        >
          {confirmed ? (strings?.confirm ?? 'Confirmed') : (strings?.confirm ?? 'Yes, continue')}
        </button>
      </div>
    </div>
  );
}

export function usePhoneConfirmation(localDigits: string, confirmAboveDigits = 9) {
  const [confirmedDigits, setConfirmedDigits] = useState<string | null>(null);
  const required = needsKenyanPhoneConfirmation(localDigits, confirmAboveDigits);
  const confirmed = required && confirmedDigits === localDigits;

  useEffect(() => {
    if (!required && confirmedDigits !== null) setConfirmedDigits(null);
  }, [required, confirmedDigits]);

  return {
    required,
    confirmed,
    confirm: () => setConfirmedDigits(localDigits),
    reset: () => setConfirmedDigits(null),
    invalidateIfChanged: () => {
      if (confirmedDigits && confirmedDigits !== localDigits) setConfirmedDigits(null);
    },
  };
}

export function getPhoneErrorMessage(
  value: string,
  config: KenyanPhoneLengthConfig = getPhoneConfig(),
): string | null {
  const reason = getKenyanPhoneValidationReason(value, config);
  switch (reason) {
    case null:
      return null;
    case 'empty':
      return 'Enter a phone number.';
    case 'invalid_prefix':
      return 'Phone number must start with 7 or 1.';
    case 'too_short':
      return `Phone number is too short. Enter ${config.minLocalDigits} to ${config.maxLocalDigits} digits after +254.`;
    case 'too_long':
      return `Phone number is too long. Enter ${config.minLocalDigits} to ${config.maxLocalDigits} digits after +254.`;
  }
}
