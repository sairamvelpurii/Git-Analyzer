import React from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu } from 'lucide-react';
import { Avatar, Badge, Breadcrumb, Button } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { Sidebar } from './Sidebar';

function buildBreadcrumbs(pathname: string) {
  const segments = pathname.replace(/^\/app\/?/, '').split('/').filter(Boolean);
  const items = [{ label: 'workspace', to: '/app/dashboard' }];

  let acc = '/app';
  segments.forEach((seg, idx) => {
    acc += `/${seg}`;
    const isLast = idx === segments.length - 1;
    items.push({
      label: seg.length > 20 ? `${seg.slice(0, 10)}...` : seg,
      to: isLast ? '' : acc,
    });
  });

  return items;
}

/**
 * Authenticated Application Layout
 *
 * Wraps all `/app/*` workspace screens with the collapsible Sidebar,
 * top utility header (Breadcrumb, Demo Mode tag, User profile & Logout),
 * and main scroll viewport.
 */
export const AppLayout: React.FC = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const logout = useAuthStore((s) => s.logout);
  const setMobileSidebarOpen = useUiStore((s) => s.setMobileSidebarOpen);

  const handleLogout = async (): Promise<void> => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-paper text-ink">
      <a
        href="#app-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-ink focus:text-surface focus:font-mono focus:text-xs"
      >
        Skip to workspace content
      </a>

      <Sidebar />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top utility bar */}
        <header className="h-14 px-4 sm:px-6 border-b border-[var(--ga-hairline)] bg-surface flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open workspace menu"
              className="lg:hidden inline-flex items-center justify-center h-9 w-9 border border-[var(--ga-border)] rounded-[2px] text-ink cursor-pointer shrink-0"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Breadcrumb items={buildBreadcrumbs(pathname)} />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Badge variant={isDemoMode ? 'success' : 'ink'} className="hidden sm:inline-flex">
              {isDemoMode ? 'Demo Mode' : 'Live Session'}
            </Badge>

            <Link
              to="/app/settings"
              className="flex items-center gap-2 hover:opacity-85 transition-opacity"
            >
              <Avatar name={user?.name ?? 'Maya Lin'} size="sm" />
              <span className="hidden md:inline text-sm font-medium text-ink">
                {user?.name ?? 'Maya Lin'}
              </span>
            </Link>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
              aria-label="Log out"
            >
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </header>

        <main id="app-main" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
