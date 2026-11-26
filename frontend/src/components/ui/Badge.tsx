import React from 'react';
import { cn } from '@/utils/cn';

export type BadgeVariant =
  | 'neutral'
  | 'ink'
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'critical'
  | 'high'
  | 'medium'
  | 'low';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  mono?: boolean;
}

const variantClasses: Record<BadgeVariant, string> = {
  neutral: 'bg-stone text-body border-[var(--ga-hairline)]',
  ink: 'bg-ink text-surface border-ink',
  success: 'bg-primary-50 text-primary-700 border-primary-200',
  warning: 'bg-warning-50 text-warning-700 border-warning-200',
  error: 'bg-danger-50 text-danger-700 border-danger-200',
  info: 'bg-info-50 text-info-700 border-info-200',
  // PR Severity Badges
  critical: 'bg-danger-700 text-surface border-danger-700',
  high: 'bg-danger-50 text-danger-700 border-danger-200',
  medium: 'bg-warning-50 text-warning-700 border-warning-200',
  low: 'bg-info-50 text-info-700 border-info-200',
};

/**
 * Badge Primitive
 *
 * Crisp 2px rectangular status / severity / language label.
 */
export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  mono = true,
  className,
  children,
  ...props
}) => {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.06em] border rounded-[2px] leading-tight whitespace-nowrap',
        mono ? 'font-mono' : 'font-sans',
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
};
