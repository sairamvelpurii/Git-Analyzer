import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { SlashBadge } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { BrandMark } from './BrandMark';

/**
 * Public Navigation Bar
 *
 * Uses crisp split-prefix route badges (`/ features`, `/ architecture`, `/ about`)
 * inspired by Swiss-editorial spec sheets while preserving clean responsive ergonomics.
 */
export const Navbar: React.FC = () => {
  const { pathname } = useLocation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/features', label: 'features' },
    { to: '/architecture', label: 'architecture' },
    { to: '/about', label: 'about' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-paper/95 backdrop-blur-[2px] border-b border-[var(--ga-hairline)]">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 lg:gap-6">
          <Link to="/" aria-label="Git-Analyzer home" className="shrink-0">
            <BrandMark />
          </Link>

          <nav aria-label="Primary public navigation" className="hidden md:flex items-center gap-2.5">
            {navItems.map((item) => (
              <Link key={item.to} to={item.to}>
                <SlashBadge
                  prefix="/"
                  label={item.label}
                  active={pathname === item.to}
                />
              </Link>
            ))}
          </nav>
        </div>

        {/* Right authentication entry points */}
        <div className="hidden md:flex items-center gap-2.5">
          {isAuthenticated ? (
            <Link to="/app/dashboard">
              <SlashBadge prefix=">" label="workspace" active />
            </Link>
          ) : (
            <>
              <Link to="/login">
                <SlashBadge prefix="/" label="login" active={pathname === '/login'} />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center h-7 px-3 bg-primary-600 text-surface font-mono text-xs font-medium uppercase tracking-[0.06em] border border-primary-700 rounded-[2px] hover:bg-primary-700 transition-colors"
              >
                get started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="md:hidden inline-flex items-center justify-center h-10 w-10 border border-[var(--ga-border)] bg-surface text-ink rounded-[2px] cursor-pointer"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile slide-down drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-[var(--ga-hairline)] bg-paper px-4 py-4 space-y-3">
          <nav aria-label="Mobile public navigation" className="flex flex-col gap-2.5">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className="inline-block"
              >
                <SlashBadge prefix="/" label={item.label} active={pathname === item.to} />
              </Link>
            ))}
          </nav>
          <div className="pt-3 border-t border-[var(--ga-hairline)] flex flex-wrap gap-2.5">
            {isAuthenticated ? (
              <Link to="/app/dashboard" onClick={() => setMobileOpen(false)}>
                <SlashBadge prefix=">" label="workspace" active />
              </Link>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)}>
                  <SlashBadge prefix="/" label="login" active={pathname === '/login'} />
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex items-center h-7 px-3 bg-primary-600 text-surface font-mono text-xs uppercase tracking-[0.06em] rounded-[2px]"
                >
                  get started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
