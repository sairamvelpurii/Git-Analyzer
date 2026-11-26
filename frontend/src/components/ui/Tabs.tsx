import React from 'react';
import { cn } from '@/utils/cn';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

export interface TabsProps {
  tabs: TabItem[];
  activeTab: string;
  onChange: (tabId: string) => void;
  variant?: 'underline' | 'pill';
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTab,
  onChange,
  variant = 'underline',
  className,
}) => {
  return (
    <div
      role="tablist"
      className={cn(
        'flex items-center overflow-x-auto',
        variant === 'underline' ? 'border-b border-[var(--ga-hairline)] gap-6' : 'gap-2',
        className,
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors duration-150',
              variant === 'underline'
                ? cn(
                    'py-3 text-sm font-medium border-b-2 -mb-[1px]',
                    isActive
                      ? 'border-ink text-ink'
                      : 'border-transparent text-quiet hover:text-ink',
                  )
                : cn(
                    'px-3 py-1.5 font-mono text-xs uppercase tracking-[0.05em] border rounded-[2px]',
                    isActive
                      ? 'bg-ink text-surface border-ink'
                      : 'bg-surface text-body border-[var(--ga-hairline)] hover:border-ink',
                  ),
            )}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={cn(
                  'font-mono text-[11px] px-1.5 py-0.5 rounded-[2px]',
                  variant === 'pill' && isActive
                    ? 'bg-white/15 text-surface'
                    : 'bg-stone text-body',
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
