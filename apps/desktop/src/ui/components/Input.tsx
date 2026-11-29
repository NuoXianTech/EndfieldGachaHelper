import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string | undefined;
  labelRight?: ReactNode | undefined;
  error?: string | undefined;
  hint?: string | undefined;
  icon?: ReactNode | undefined;
  trailing?: ReactNode | undefined;
  controlSize?: 'sm' | 'md';
  variant?: 'field' | 'search';
  wrapperClassName?: string;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    labelRight,
    error,
    hint,
    icon,
    trailing,
    controlSize = 'md',
    variant = 'field',
    className,
    wrapperClassName,
    id,
    'aria-describedby': describedBy,
    'aria-invalid': invalid,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const messageId = `${inputId}-message`;
  const description =
    [describedBy, error || hint ? messageId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={twMerge('min-w-0 w-full', wrapperClassName)}>
      {label ? (
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <label htmlFor={inputId} className="text-xs font-semibold text-fg-1">
            {label}
          </label>
          {labelRight ? <div className="shrink-0">{labelRight}</div> : null}
        </div>
      ) : null}
      <div className="relative">
        {icon ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-fg-2"
          >
            {icon}
          </span>
        ) : null}
        <input
          {...props}
          id={inputId}
          ref={ref}
          aria-invalid={error ? true : invalid}
          aria-describedby={description}
          className={twMerge(
            'block w-full min-w-0 border border-control-border bg-control px-3 text-sm leading-normal text-fg-0 placeholder:text-fg-2 outline-none transition-colors hover:border-fg-2 focus:border-fg-0 focus:ring-1 focus:ring-fg-0 read-only:bg-bg-2 disabled:cursor-not-allowed disabled:border-border disabled:bg-bg-2 disabled:text-fg-2 disabled:opacity-60',
            controlSize === 'sm' ? 'h-8 text-xs' : 'h-10',
            variant === 'search' ? 'rounded-full' : 'rounded-sm',
            icon ? 'pl-10' : '',
            trailing ? 'pr-11' : '',
            error
              ? 'border-red-700 focus:border-red-700 focus:ring-red-700 dark:border-red-400 dark:focus:border-red-400 dark:focus:ring-red-400'
              : '',
            className,
          )}
        />
        {trailing ? (
          <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
        ) : null}
      </div>
      {error || hint ? (
        <p
          id={messageId}
          className={`mt-1.5 text-xs leading-relaxed ${error ? 'text-red-700 dark:text-red-400' : 'text-fg-2'}`}
        >
          {error || hint}
        </p>
      ) : null}
    </div>
  );
});
export default Input;
