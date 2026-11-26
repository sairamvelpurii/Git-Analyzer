import React from 'react';
import { AlertOctagon, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { cn } from '@/utils/cn';

export interface ErrorStateProps {
  title?: string;
  message: string;
  errorCode?: string;
  onRetry?: () => void;
  variant?: 'inline' | 'fullPage';
  className?: string;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to complete request',
  message,
  errorCode,
  onRetry,
  variant = 'inline',
  className,
}) => {
  return (
    <div
      role="alert"
      className={cn(
        'border border-danger-200 bg-danger-50/60 rounded-[2px] p-6',
        variant === 'fullPage' && 'max-w-xl mx-auto my-12 text-center',
        className,
      )}
    >
      <div
        className={cn(
          'flex items-start gap-3',
          variant === 'fullPage' && 'flex-col items-center',
        )}
      >
        <div className="flex h-10 w-10 items-center justify-center bg-danger-700 text-surface rounded-[2px] shrink-0">
          <AlertOctagon className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            {errorCode && (
              <span className="font-mono text-[11px] px-1.5 py-0.5 bg-surface border border-danger-200 text-danger-700">
                {errorCode}
              </span>
            )}
          </div>
          <p className="text-sm text-body">{message}</p>
          {onRetry && (
            <div className="pt-3">
              <Button
                variant="outline"
                size="sm"
                onClick={onRetry}
                leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Retry
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
