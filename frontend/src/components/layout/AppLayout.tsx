import React, { useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { Menu, Plus } from 'lucide-react';
import { Breadcrumb, Button, Badge } from '@/components/ui';
import { ConnectRepoModal } from '@/components/features/repos/ConnectRepoModal';
import { Sidebar } from './Sidebar';

export interface AppLayoutProps {
  title?: string;
  breadcrumbs?: Array<{ label: string; to?: string }>;
}

/**
 * Authenticated Workspace Shell
 *
 * Left navigation sidebar + top header with Quick Add Public Repository trigger.
 */
export const AppLayout: React.FC<AppLayoutProps> = ({ breadcrumbs }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-paper text-ink">
      <Sidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-paper/95 backdrop-blur-sm border-b border-[var(--ga-hairline)] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 text-ink border border-[var(--ga-hairline)] rounded-[2px]"
              aria-label="Open workspace navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            {breadcrumbs && breadcrumbs.length > 0 ? (
              <Breadcrumb items={breadcrumbs} />
            ) : (
              <Link
                to="/app"
                className="font-mono text-xs uppercase tracking-[0.08em] text-quiet hover:text-ink truncate"
              >
                gitanalyzer / workspace
              </Link>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Badge variant="ink" className="hidden sm:inline-flex">
              GitAnalyzer RAG
            </Badge>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setConnectOpen(true)}
            >
              Add Repository
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <ConnectRepoModal open={connectOpen} onClose={() => setConnectOpen(false)} />
    </div>
  );
};
