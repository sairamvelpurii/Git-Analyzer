import React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  error?: string;
}

/**
 * Select Primitive
 *
 * Native `<select>` styled with consistent 1px architectural chrome for high
 * accessibility across keyboard and screen readers.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, options, error, id, className, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id ?? generatedId;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={selectId}
            className="block text-xs font-mono uppercase tracking-[0.06em] text-body font-medium"
          >
            {label}
          </label>
        )}

        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            aria-invalid={Boolean(error)}
            className={cn(
              'w-full h-10 appearance-none rounded-[2px] border bg-surface pl-3 pr-9 text-sm text-ink transition-colors duration-150',
              'focus:outline-none disabled:bg-stone disabled:text-quiet disabled:cursor-not-allowed',
              error
                ? 'border-danger-700'
                : 'border-[var(--ga-border)] focus:border-ink',
              className,
            )}
            {...props}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <ChevronDown
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-quiet"
            aria-hidden="true"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-mono text-danger-700">
            {error}
          </p>
        )}
      </div>
    );
  },
);

Select.displayName = 'Select';
