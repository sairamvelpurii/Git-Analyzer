import React from 'react';
import { cn } from '@/utils/cn';

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const sizeClasses: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-7 w-7 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  src,
  size = 'md',
  className,
}) => {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn(
          'object-cover border border-ink rounded-[2px] shrink-0',
          sizeClasses[size],
          className,
        )}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={cn(
        'inline-flex items-center justify-center bg-ink text-surface font-mono font-medium rounded-[2px] shrink-0 select-none',
        sizeClasses[size],
        className,
      )}
    >
      {getInitials(name)}
    </span>
  );
};
