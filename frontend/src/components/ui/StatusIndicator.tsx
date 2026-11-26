import React from 'react';
import { cn } from '@/utils/cn';

export type StatusKind =
  | 'pending'
  | 'queued'
  | 'indexing'
  | 'processing'
  | 'analyzing'
  | 'completed'
  | 'indexed'
  | 'failed'
  | 'stale';

export interface StatusIndicatorProps {
  status: StatusKind;
  label?: string;
  pulse?: boolean;
  className?: string;
}

const statusConfig: Record<
  StatusKind,
  { text: string; dotClass: string; textClass: string; defaultPulse?: boolean }
> = {
  completed: {
    text: 'Indexed',
    dotClass: 'bg-primary-600',
    textClass: 'text-primary-700',
  },
  indexed: {
    text: 'Indexed',
    dotClass: 'bg-primary-600',
    textClass: 'text-primary-700',
  },
  indexing: {
    text: 'Indexing',
    dotClass: 'bg-warning-600',
    textClass: 'text-warning-700',
    defaultPulse: true,
  },
  processing: {
    text: 'Processing',
    dotClass: 'bg-warning-600',
    textClass: 'text-warning-700',
    defaultPulse: true,
  },
  analyzing: {
    text: 'Analyzing',
    dotClass: 'bg-warning-600',
    textClass: 'text-warning-700',
    defaultPulse: true,
  },
  queued: {
    text: 'Queued',
    dotClass: 'bg-info-600',
    textClass: 'text-info-700',
    defaultPulse: true,
  },
  pending: {
    text: 'Pending',
    dotClass: 'bg-quiet',
    textClass: 'text-quiet',
  },
  stale: {
    text: 'Stale',
    dotClass: 'bg-warning-600',
    textClass: 'text-warning-700',
  },
  failed: {
    text: 'Failed',
    dotClass: 'bg-danger-700',
    textClass: 'text-danger-700',
  },
};

/**
 * StatusIndicator Primitive
 *
 * Uses a square architectural pip (matching our 2px geometric design system)
 * paired with an explicit text label so status is never conveyed by color alone.
 */
export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  status,
  label,
  pulse,
  className,
}) => {
  const cfg = statusConfig[status];
  const shouldPulse = pulse ?? Boolean(cfg.defaultPulse);

  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.05em]',
        cfg.textClass,
        className,
      )}
    >
      <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
        {shouldPulse && (
          <span
            className={cn(
              'absolute inline-flex h-full w-full opacity-75 animate-ping rounded-[1px]',
              cfg.dotClass,
            )}
          />
        )}
        <span className={cn('relative inline-flex h-2 w-2 rounded-[1px]', cfg.dotClass)} />
      </span>
      <span>{label ?? cfg.text}</span>
    </span>
  );
};
