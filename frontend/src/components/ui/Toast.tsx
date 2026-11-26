import React from 'react';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface ToastMessage {
  id: string;
  variant: 'success' | 'warning' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const variantStyles: Record<
  ToastMessage['variant'],
  { border: string; icon: React.ReactNode }
> = {
  success: {
    border: 'border-l-4 border-l-primary-600',
    icon: <CheckCircle2 className="h-4 w-4 text-primary-600 shrink-0 mt-0.5" />,
  },
  warning: {
    border: 'border-l-4 border-l-warning-600',
    icon: <AlertTriangle className="h-4 w-4 text-warning-600 shrink-0 mt-0.5" />,
  },
  error: {
    border: 'border-l-4 border-l-danger-700',
    icon: <AlertCircle className="h-4 w-4 text-danger-700 shrink-0 mt-0.5" />,
  },
  info: {
    border: 'border-l-4 border-l-info-600',
    icon: <Info className="h-4 w-4 text-info-600 shrink-0 mt-0.5" />,
  },
};

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const cfg = variantStyles[toast.variant];
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start justify-between gap-3 p-3.5 bg-surface border border-ink rounded-[2px]',
              cfg.border,
            )}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {cfg.icon}
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">{toast.title}</p>
                {toast.description && (
                  <p className="text-xs text-body mt-0.5">{toast.description}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-quiet hover:text-ink cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
