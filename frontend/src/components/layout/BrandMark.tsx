import React from 'react';
import { cn } from '@/utils/cn';

/**
 * BrandMark Component
 *
 * Original geometric mark representing nested source brackets & AST code frames
 * for Git-Analyzer. Designed cleanly in crisp SVG strokes with zero drop shadows.
 */
export interface BrandMarkProps {
  inverted?: boolean;
  showText?: boolean;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  inverted = false,
  showText = true,
  className,
}) => {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Outer frame */}
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          stroke={inverted ? '#FFFFFF' : '#111110'}
          strokeWidth="2"
        />
        {/* Inner code-chunk node */}
        <rect
          x="6"
          y="6"
          width="7"
          height="7"
          fill={inverted ? '#99D5C9' : '#0F766E'}
        />
        {/* Semantic vector trace bars */}
        <rect
          x="16"
          y="6"
          width="6"
          height="2.5"
          fill={inverted ? '#FFFFFF' : '#111110'}
        />
        <rect
          x="16"
          y="10.5"
          width="6"
          height="2.5"
          fill={inverted ? '#FFFFFF' : '#111110'}
        />
        <rect
          x="6"
          y="16.5"
          width="16"
          height="2.5"
          fill={inverted ? '#FFFFFF' : '#111110'}
        />
        <rect
          x="6"
          y="20.5"
          width="10"
          height="2"
          fill={inverted ? 'rgba(255,255,255,0.55)' : 'rgba(17,17,16,0.45)'}
        />
      </svg>

      {showText && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              'font-sans font-bold tracking-[-0.02em] text-sm uppercase',
              inverted ? 'text-surface' : 'text-ink',
            )}
          >
            Git-Analyzer
          </span>
          <span
            className={cn(
              'font-mono text-[10px] uppercase tracking-[0.08em] mt-0.5',
              inverted ? 'text-white/60' : 'text-quiet',
            )}
          >
            code &amp; pr helper
          </span>
        </span>
      )}
    </span>
  );
};
