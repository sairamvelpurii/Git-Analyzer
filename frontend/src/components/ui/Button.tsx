import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * Button Primitive
 *
 * Uses crisp 2px architectural corners and 1px hairline borders rather than
 * soft pill shadows. Hover states shift surface ink cleanly with tactile active feedback.
 */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantClasses: Record<NonNullable<ButtonProps['variant']>, string> = {
  // Solid carbon ink button — primary high-contrast architectural action
  primary:
    'bg-ink text-surface border border-ink hover:bg-body active:translate-y-[1px]',
  // Deep pine emerald — primary CTA for AI indexing / submission actions
  accent:
    'bg-primary-600 text-surface border border-primary-700 hover:bg-primary-700 active:translate-y-[1px]',
  // Muted stone fill with dark ink text
  secondary:
    'bg-stone text-ink border border-[var(--ga-border)] hover:bg-surface active:translate-y-[1px]',
  // Crisp transparent frame with 1px architectural border
  outline:
    'bg-surface text-ink border border-[var(--ga-border)] hover:border-ink hover:bg-stone/60',
  // Unbordered text button for subtle toolbar & navigation actions
  ghost:
    'bg-transparent text-body border border-transparent hover:bg-stone hover:text-ink',
  // Signal crimson for destructive actions (disconnect repo, delete chat)
  danger:
    'bg-danger-600 text-surface border border-danger-700 hover:bg-danger-700 active:translate-y-[1px]',
};

const sizeClasses: Record<NonNullable<ButtonProps['size']>, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-12 px-5 text-[15px] gap-2.5',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      disabled,
      className,
      children,
      type = 'button',
      ...props
    },
    ref,
  ) => {
    const isDisabled = disabled || isLoading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading}
        className={cn(
          'inline-flex items-center justify-center rounded-[2px] font-medium tracking-[-0.01em] transition-all duration-150 select-none cursor-pointer',
          'disabled:opacity-50 disabled:cursor-not-allowed disabled:translate-y-0',
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
        ) : leftIcon ? (
          <span className="inline-flex shrink-0">{leftIcon}</span>
        ) : null}
        <span>{children}</span>
        {!isLoading && rightIcon ? (
          <span className="inline-flex shrink-0">{rightIcon}</span>
        ) : null}
      </button>
    );
  },
);

Button.displayName = 'Button';
