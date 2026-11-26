import React from 'react';
import { cn } from '@/utils/cn';

/**
 * TextArea Primitive
 *
 * Multi-line input for AI codebase prompts and PR descriptions.
 */
export interface TextAreaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export const TextArea = React.forwardRef<HTMLTextAreaElement, TextAreaProps>(
  ({ label, error, helperText, id, className, rows = 3, ...props }, ref) => {
    const generatedId = React.useId();
    const areaId = id ?? generatedId;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={areaId}
            className="block text-xs font-mono uppercase tracking-[0.06em] text-body font-medium"
          >
            {label}
          </label>
        )}

        <textarea
          ref={ref}
          id={areaId}
          rows={rows}
          aria-invalid={Boolean(error)}
          className={cn(
            'w-full rounded-[2px] border bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-quiet/80 transition-colors duration-150',
            'focus:outline-none disabled:bg-stone disabled:text-quiet disabled:cursor-not-allowed',
            error
              ? 'border-danger-700 bg-danger-50/30'
              : 'border-[var(--ga-border)] focus:border-ink',
            className,
          )}
          {...props}
        />

        {error ? (
          <p role="alert" className="text-xs font-mono text-danger-700">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-xs text-quiet">{helperText}</p>
        ) : null}
      </div>
    );
  },
);

TextArea.displayName = 'TextArea';
