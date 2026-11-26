import React from 'react';
import { cn } from '@/utils/cn';

export interface SkeletonProps {
  variant?: 'text' | 'card' | 'tableRow' | 'codeLines';
  count?: number;
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'text',
  count = 1,
  className,
}) => {
  const items = Array.from({ length: count });

  if (variant === 'card') {
    return (
      <>
        {items.map((_, idx) => (
          <div
            key={idx}
            className={cn(
              'p-5 border border-[var(--ga-hairline)] bg-surface rounded-[2px] space-y-3 animate-pulse',
              className,
            )}
          >
            <div className="h-4 w-1/2 bg-stone" />
            <div className="h-3 w-full bg-stone" />
            <div className="h-3 w-2/3 bg-stone" />
          </div>
        ))}
      </>
    );
  }

  if (variant === 'tableRow') {
    return (
      <div className="space-y-2 animate-pulse">
        {items.map((_, idx) => (
          <div
            key={idx}
            className="h-12 w-full bg-stone/70 border border-[var(--ga-hairline)] rounded-[2px]"
          />
        ))}
      </div>
    );
  }

  if (variant === 'codeLines') {
    return (
      <div className="p-4 bg-[#141413] rounded-[2px] space-y-2.5 animate-pulse">
        {items.map((_, idx) => (
          <div
            key={idx}
            className="h-3 bg-white/10"
            style={{ width: `${55 + ((idx * 17) % 40)}%` }}
          />
        ))}
      </div>
    );
  }

  return (
    <div className={cn('space-y-2 animate-pulse', className)}>
      {items.map((_, idx) => (
        <div key={idx} className="h-4 w-full bg-stone rounded-[2px]" />
      ))}
    </div>
  );
};
