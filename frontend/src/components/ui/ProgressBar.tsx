import React from 'react';
import { cn } from '@/utils/cn';

export interface ProgressBarProps {
  value?: number;
  label?: string;
  sublabel?: string;
  variant?: 'determinate' | 'indeterminate';
  status?: 'active' | 'completed' | 'error';
  className?: string;
}

const fillColors: Record<NonNullable<ProgressBarProps['status']>, string> = {
  active: 'bg-ink',
  completed: 'bg-primary-600',
  error: 'bg-danger-700',
};

/**
 * ProgressBar Primitive
 *
 * Displays BullMQ background job progress or password strength with full ARIA attributes.
 */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  value = 0,
  label,
  sublabel,
  variant = 'determinate',
  status = 'active',
  className,
}) => {
  const clamped = Math.min(100, Math.max(0, Math.round(value)));

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      {(label || variant === 'determinate') && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-mono uppercase tracking-[0.05em] text-body">
            {label ?? 'Progress'}
          </span>
          {variant === 'determinate' && (
            <span className="font-mono font-medium text-ink">{clamped}%</span>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={variant === 'determinate' ? clamped : undefined}
        aria-label={label ?? 'Operation progress'}
        className="h-2 w-full overflow-hidden bg-stone border border-[var(--ga-hairline)] rounded-[1px]"
      >
        <div
          className={cn(
            'h-full transition-all duration-300',
            fillColors[status],
            variant === 'indeterminate' && 'w-1/3 animate-pulse',
          )}
          style={variant === 'determinate' ? { width: `${clamped}%` } : undefined}
        />
      </div>

      {sublabel && <p className="font-mono text-[11px] text-quiet">{sublabel}</p>}
    </div>
  );
};
