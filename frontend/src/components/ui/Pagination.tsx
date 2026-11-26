import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  className,
}) => {
  if (totalItems === 0) return null;

  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(totalItems, currentPage * pageSize);

  return (
    <div
      className={cn(
        'flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--ga-hairline)]',
        className,
      )}
    >
      <p className="font-mono text-xs text-quiet">
        Showing <span className="text-ink font-medium">{start}–{end}</span> of{' '}
        <span className="text-ink font-medium">{totalItems}</span> items
      </p>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage <= 1}
          aria-label="Previous page"
          className="inline-flex h-8 w-8 items-center justify-center border border-[var(--ga-hairline)] bg-surface text-ink hover:border-ink disabled:opacity-40 disabled:cursor-not-allowed rounded-[2px] cursor-pointer"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        {Array.from({ length: totalPages }).map((_, idx) => {
          const page = idx + 1;
          const active = page === currentPage;
          return (
            <button
              key={page}
              type="button"
              onClick={() => onPageChange(page)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex h-8 min-w-8 px-2 items-center justify-center font-mono text-xs border rounded-[2px] cursor-pointer transition-colors',
                active
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-surface text-body border-[var(--ga-hairline)] hover:border-ink',
              )}
            >
              {page}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          aria-label="Next page"
          className="inline-flex h-8 w-8 items-center justify-center border border-[var(--ga-hairline)] bg-surface text-ink hover:border-ink disabled:opacity-40 disabled:cursor-not-allowed rounded-[2px] cursor-pointer"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};
