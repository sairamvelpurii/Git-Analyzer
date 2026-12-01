import React from 'react';
import { NavLink, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderGit2,
  MessageSquareCode,
  LogOut,
  X,
} from 'lucide-react';
import { Avatar } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';
import { BrandMark } from './BrandMark';

export interface SidebarProps {
  mobileOpen: boolean;
  onClose: () => void;
}

const navItems = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/repos', label: 'Repositories', icon: FolderGit2 },
  { to: '/app/chat', label: 'AI Codebase Chat', icon: MessageSquareCode },
];

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onClose }) => {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-surface border-r border-[var(--ga-hairline)] w-[240px]">
      <div className="h-16 px-4 flex items-center justify-between border-b border-[var(--ga-hairline)]">
        <Link to="/app" onClick={onClose}>
          <BrandMark />
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="lg:hidden p-1.5 text-quiet hover:text-ink"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-[2px] transition-colors',
                  isActive
                    ? 'bg-ink text-surface'
                    : 'text-muted hover:text-ink hover:bg-stone',
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[var(--ga-hairline)] space-y-2.5">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <Avatar name={user?.name || 'Developer'} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-ink truncate">{user?.name || 'Developer'}</p>
            <p className="font-mono text-[11px] text-quiet truncate">
              {user?.email || ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-muted hover:text-danger-700 hover:bg-danger-100/60 rounded-[2px] transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{sidebarContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-ink/40" onClick={onClose} aria-hidden="true" />
          <div className="relative z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
