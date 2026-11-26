import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Combines conditional class names (`clsx`) and safely resolves conflicting
 * Tailwind utility classes (`twMerge`).
 *
 * Example:
 *   cn('px-4 py-2 bg-ink', isSecondary && 'bg-stone text-ink', className)
 *   // -> keeps the last background/padding class instead of duplicating both
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Formats an ISO timestamp into a clean developer-friendly relative label
 * (e.g., "12m ago", "3h ago", "Nov 26").
 */
export function formatRelativeTime(isoDate: string | null | undefined): string {
  if (!isoDate) return 'Never';

  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return 'Unknown';

  const diffSeconds = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSeconds < 60) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(timestamp));
}
