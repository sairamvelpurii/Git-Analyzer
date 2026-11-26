import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface AlertProps {
  variant?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

const styles: Record<
  NonNullable<AlertProps['variant']>,
  { wrapper: string; icon: React.ReactNode }
> = {
  info: {
    wrapper: 'bg-info-50 border-info-200 text-info-700',
    icon: <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />,
  },
  success: {
    wrapper: 'bg-primary-50 border-primary-200 text-primary-700',
    icon: <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />,
  },
  warning: {
    wrapper: 'bg-warning-50 border-warning-200 text-warning-700',
    icon: <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />,
  },
  error: {
    wrapper: 'bg-danger-50 border-danger-200 text-danger-700',
    icon: <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />,
  },
};

export const Alert: React.FC<AlertProps> = ({
  variant = 'info',
  title,
  children,
  action,
  className,
}) => {
  const cfg = styles[variant];

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start justify-between gap-3 px-4 py-3 border rounded-[2px] text-sm',
        cfg.wrapper,
        className,
      )}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {cfg.icon}
        <div className="space-y-0.5 min-w-0">
          {title && <p className="font-semibold text-ink">{title}</p>}
          <div className="text-body">{children}</div>
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};
