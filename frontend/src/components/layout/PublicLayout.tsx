import React from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

/**
 * PublicLayout Shell
 *
 * Wraps public showcase and marketing pages (`/`, `/features`, `/architecture`, `/about`)
 * with skip-to-content accessibility support, sticky top bar, and dark inverted footer.
 */
export const PublicLayout: React.FC = () => {
  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-ink focus:text-surface focus:font-mono focus:text-xs"
      >
        Skip to main content
      </a>

      <Navbar />

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <Footer />
    </div>
  );
};
