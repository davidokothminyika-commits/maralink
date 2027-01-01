import { forwardRef, useId } from 'react';
import { KENYA_DIAL_CODE, extractKenyanLocalDigits } from '@maralink/shared';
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
}

/**
 * Kenyan phone input with a fixed +254 prefix. The value is the local digits only
 * (e.g. 712345678). Pasted/typed values in common formats are normalized.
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
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const ariaDescribedBy = [describedById, hintId, errorId].filter(Boolean).join(' ') || undefined;

  function handleChange(raw: string) {
    // Allow users to paste/type full formats; normalize to local digits.
    const digits = raw.replace(/\D/g, '');
    let local = digits;

    // If they typed/pasted a full number (starts with 254, 0, or is longer than 9),
    // extract local digits.
    if (digits.startsWith('254') || digits.startsWith('0') || digits.length > 9) {
      local = extractKenyanLocalDigits(raw);
    } else {
      // As-they-type: keep only digits, max 9.
      local = digits.slice(0, 9);
    }

    // Final cap.
    onChange(local.slice(0, 9));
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
          pattern="[17][0-9]{8}"
          maxLength={15}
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
