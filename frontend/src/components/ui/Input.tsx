import React from 'react';
import { cn } from '@/utils/cn';

/**
 * Input Primitive
 *
 * Clean, sharp-edged form input supporting an optional monospace left prefix
 * (such as `https://` or `github.com/`), helper caption, and inline validation errors.
 */
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftAddon?: string;
  rightElement?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      label,
      error,
      helperText,
      leftAddon,
      rightElement,
      id,
      className,
      ...props
    },
    ref,
  ) => {
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-mono uppercase tracking-[0.06em] text-body font-medium"
          >
            {label}
          </label>
        )}

        <div
          className={cn(
            'flex items-stretch h-10 w-full rounded-[2px] border bg-surface transition-colors duration-150',
            error
              ? 'border-danger-700 bg-danger-50/30'
              : 'border-[var(--ga-border)] focus-within:border-ink',
          )}
        >
          {leftAddon && (
            <span className="inline-flex items-center px-3 bg-ink text-surface font-mono text-xs tracking-wide shrink-0 select-none">
              {leftAddon}
            </span>
          )}

          <input
            ref={ref}
            id={inputId}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            className={cn(
              'flex-1 min-w-0 bg-transparent px-3 text-sm text-ink placeholder:text-quiet/80 focus:outline-none',
              'disabled:bg-stone disabled:text-quiet disabled:cursor-not-allowed',
              className,
            )}
            {...props}
          />

          {rightElement && (
            <div className="flex items-center pr-2 shrink-0">{rightElement}</div>
          )}
        </div>

        {error ? (
          <p id={errorId} role="alert" className="text-xs font-mono text-danger-700">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-xs text-quiet">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);

Input.displayName = 'Input';
