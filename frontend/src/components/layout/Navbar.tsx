import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { BrandMark } from './BrandMark';

/**
 * Top Sticky Editorial Navbar for public pages.
 */
export const Navbar: React.FC = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const logout = useAuthStore((s) => s.logout);

  const handleLogout = (): void => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 h-16 bg-paper/95 backdrop-blur-sm border-b border-[var(--ga-hairline)]">
      <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-8 flex items-center justify-between gap-4">
        <Link to="/" aria-label="GitAnalyzer home" className="shrink-0">
          <BrandMark showText />
        </Link>

        <nav className="hidden md:flex items-center gap-6" aria-label="Main navigation">
          <a
            href="#how-it-works"
            className="text-sm font-medium text-body hover:text-ink transition-colors"
          >
            How It Works
          </a>
          <a
            href="#why-gitanalyzer"
            className="text-sm font-medium text-body hover:text-ink transition-colors"
          >
            Why GitAnalyzer
          </a>
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {isAuthenticated ? (
            <>
              <Button variant="outline" size="sm" onClick={handleLogout}>
                Log out
              </Button>
              <Link to="/app">
                <Button variant="primary" size="sm">
                  Open Workspace →
                </Button>
              </Link>
            </>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/register">
                <Button variant="primary" size="sm">
                  Get Started →
                </Button>
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="md:hidden p-2 text-ink border border-[var(--ga-hairline)] rounded-[2px]"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden bg-surface border-b border-ink px-4 py-4 space-y-4">
          <div className="flex flex-col gap-3">
            <a
              href="#how-it-works"
              onClick={() => setMobileOpen(false)}
              className="text-sm font-medium text-ink py-1"
            >
              How It Works
            </a>
            <a
              href="#why-gitanalyzer"
              onClick={() => setMobileOpen(false)}
              className="text-sm font-medium text-ink py-1"
            >
              Why GitAnalyzer
            </a>
          </div>
          <div className="pt-3 border-t border-[var(--ga-hairline)] flex flex-col gap-2">
            {isAuthenticated ? (
              <>
                <Link to="/app" onClick={() => setMobileOpen(false)}>
                  <Button variant="primary" className="w-full">
                    Open Workspace →
                  </Button>
                </Link>
                <Button variant="outline" onClick={handleLogout} className="w-full">
                  Log out
                </Button>
              </>
            ) : (
              <>
                <Link to="/login" onClick={() => setMobileOpen(false)}>
                  <Button variant="outline" className="w-full">
                    Sign in
                  </Button>
                </Link>
                <Link to="/register" onClick={() => setMobileOpen(false)}>
                  <Button variant="primary" className="w-full">
                    Get Started →
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
