import React from 'react';
import { cn } from '@/utils/cn';

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  description?: string;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, description, id, className, ...props }, ref) => {
    const generatedId = React.useId();
    const checkboxId = id ?? generatedId;

    return (
      <label
        htmlFor={checkboxId}
        className={cn(
          'flex items-start gap-2.5 cursor-pointer select-none',
          props.disabled && 'opacity-60 cursor-not-allowed',
          className,
        )}
      >
        <input
          ref={ref}
          id={checkboxId}
          type="checkbox"
          className="mt-0.5 h-4 w-4 rounded-[2px] border border-[var(--ga-border)] accent-ink cursor-pointer"
          {...props}
        />
        <span className="space-y-0.5">
          <span className="block text-sm font-medium text-ink">{label}</span>
          {description && (
            <span className="block text-xs text-quiet">{description}</span>
          )}
        </span>
      </label>
    );
  },
);

Checkbox.displayName = 'Checkbox';
