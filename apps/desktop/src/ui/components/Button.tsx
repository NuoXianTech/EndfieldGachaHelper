import { twMerge } from 'tailwind-merge';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
};
const variants = {
  primary: 'bg-fg-0 text-bg-1 border border-fg-0 hover:opacity-85',
  secondary: 'bg-bg-1 text-fg-1 border border-border hover:bg-bg-2',
  accent: 'bg-brand text-accent-btn-text border border-brand hover:bg-brand-hover font-semibold',
  ghost: 'bg-transparent text-fg-1 border border-transparent hover:bg-bg-2',
} satisfies Record<ButtonVariant, string>;
const sizes = {
  sm: 'px-3 py-2 text-xs gap-1.5',
  md: 'px-4 py-2.5 text-sm gap-2',
  lg: 'px-6 py-3 text-base gap-2.5',
} satisfies Record<ButtonSize, string>;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    loading = false,
    icon,
    children,
    className = '',
    disabled,
    type = 'button',
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={twMerge(
        `data-[variant=accent]:rounded-none data-[variant=accent]:[clip-path:polygon(0_0,100%_0,100%_78%,94%_100%,0_100%)] focus-visible:outline-2 focus-visible:outline-fg-1 focus-visible:outline-offset-3 inline-flex items-center justify-center rounded-sm font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`,
      )}
      data-variant={variant}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <span
          className="animate-spin h-4 w-4 border-2 border-current border-t-transparent rounded-full"
          aria-hidden="true"
        />
      ) : icon ? (
        <span className="shrink-0">{icon}</span>
      ) : null}
      {children}
    </button>
  );
});
export default Button;
