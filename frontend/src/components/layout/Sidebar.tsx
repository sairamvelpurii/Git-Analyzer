import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderGit2,
  MessageSquareCode,
  GitPullRequest,
  History,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { useUiStore } from '@/stores/uiStore';
import { BrandMark } from './BrandMark';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
  { to: '/app/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/app/repos', label: 'Repositories', icon: FolderGit2 },
  { to: '/app/chat', label: 'AI Chat', icon: MessageSquareCode },
  { to: '/app/pulls', label: 'Pull Requests', icon: GitPullRequest },
  { to: '/app/history', label: 'History', icon: History },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

/**
 * Authenticated Workspace Sidebar
 *
 * Collapses cleanly to an icon rail on desktop or slide-over drawer on mobile.
 */
export const Sidebar: React.FC = () => {
  const {
    isSidebarCollapsed,
    toggleSidebarCollapsed,
    isMobileSidebarOpen,
    setMobileSidebarOpen,
  } = useUiStore();

  const renderNavLinks = (collapsed: boolean) => (
    <nav aria-label="Workspace navigation" className="flex-1 px-2.5 py-4 space-y-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setMobileSidebarOpen(false)}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-[2px] border transition-colors',
                isActive
                  ? 'bg-ink text-surface border-ink'
                  : 'text-body border-transparent hover:bg-stone hover:text-ink',
                collapsed && 'justify-center px-2',
              )
            }
            title={collapsed ? item.label : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-[var(--ga-hairline)] bg-surface shrink-0 transition-[width] duration-200',
          isSidebarCollapsed ? 'w-[72px]' : 'w-[248px]',
        )}
      >
        <div className="h-14 px-4 border-b border-[var(--ga-hairline)] flex items-center justify-between gap-2">
          <Link to="/" aria-label="Go to public site">
            <BrandMark showText={!isSidebarCollapsed} />
          </Link>
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-quiet hover:text-ink border border-transparent hover:border-[var(--ga-hairline)] rounded-[2px] cursor-pointer"
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {renderNavLinks(isSidebarCollapsed)}

        {!isSidebarCollapsed && (
          <div className="m-3 p-3 bg-paper border border-[var(--ga-hairline)] rounded-[2px] space-y-1">
            <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-primary-700 font-medium">
              Demo Workspace
            </p>
            <p className="text-xs text-quiet">
              Showing sample repository data while the backend API is being built.
            </p>
          </div>
        )}
      </aside>

      {/* Mobile slide-over drawer */}
      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile workspace navigation"
        >
          <div
            className="fixed inset-0 bg-ink/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-surface border-r border-ink flex flex-col">
            <div className="h-14 px-4 border-b border-[var(--ga-hairline)] flex items-center justify-between">
              <BrandMark />
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-quiet hover:text-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavLinks(false)}
          </aside>
        </div>
      )}
    </>
  );
};
