import React from 'react';
import { cn } from '@/utils/cn';

/**
 * SlashBadge Primitive
 *
 * Signature split-cell architectural tag inspired by technical route indices
 * (e.g., `[ / | features ]`, `[ git | owner/repo ]`).
 * Uses `.slash-pill` CSS transitions in `globals.css` for crisp hover inversion.
 */
export interface SlashBadgeProps {
  prefix?: string;
  label: string;
  active?: boolean;
  darkSurface?: boolean;
  className?: string;
}

export const SlashBadge: React.FC<SlashBadgeProps> = ({
  prefix = '/',
  label,
  active = false,
  darkSurface = false,
  className,
}) => {
  return (
    <span
      className={cn(
        'slash-pill',
        active && 'slash-pill--active',
        darkSurface && 'slash-pill--dark',
        className,
      )}
    >
      <span className="slash-pill__prefix" aria-hidden="true">
        {prefix}
      </span>
      <span className="slash-pill__label">{label}</span>
    </span>
  );
};
