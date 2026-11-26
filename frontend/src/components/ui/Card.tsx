import React from 'react';
import { cn } from '@/utils/cn';

/**
 * Card Primitive
 *
 * Surfaces use 1px hairline or architectural borders instead of heavy shadows:
 * - `default`: Pure white card on warm paper canvas
 * - `interactive`: Highlights border to full carbon ink on hover
 * - `paper`: Subtle stone/paper surface for grouped nested panels
 * - `inverted`: Dark carbon plate (#111110) for terminal/telemetry callouts
 */
export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'interactive' | 'paper' | 'inverted';
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const variantClasses: Record<NonNullable<CardProps['variant']>, string> = {
  default: 'bg-surface border border-[var(--ga-hairline)] text-ink',
  interactive:
    'bg-surface border border-[var(--ga-hairline)] text-ink transition-colors duration-150 hover:border-ink',
  paper: 'bg-stone/75 border border-[var(--ga-hairline)] text-ink',
  inverted: 'bg-ink border border-ink text-surface',
};

const paddingClasses: Record<NonNullable<CardProps['padding']>, string> = {
  none: 'p-0',
  sm: 'p-4',
  md: 'p-5 sm:p-6',
  lg: 'p-6 sm:p-8',
};

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  ({ variant = 'default', padding = 'md', className, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          'rounded-[2px]',
          variantClasses[variant],
          paddingClasses[padding],
          className,
        )}
        {...props}
      >
        {children}
      </div>
    );
  },
);

Card.displayName = 'Card';
