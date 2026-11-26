import React from 'react';
import { Link } from 'react-router-dom';
import { SlashBadge } from '@/components/ui';
import { BrandMark } from './BrandMark';

/**
 * Inverted Carbon Footer
 *
 * Separates from the paper canvas with a tactile halftone raster edge,
 * providing quick navigation, local-first stack summary, and CTA entry.
 */
export const Footer: React.FC = () => {
  return (
    <footer className="mt-20">
      <div className="raster-divider" aria-hidden="true" />
      <div className="bg-ink text-surface">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-14 sm:py-16 space-y-12">
          {/* Top callout row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pb-10 border-b border-white/15">
            <div className="lg:col-span-7 space-y-3">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-primary-200">
                FREE TO RUN LOCALLY · NO PAID API KEYS NEEDED
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-[-0.03em] leading-tight">
                Start with your GitHub repository.
              </h2>
              <p className="text-sm sm:text-base text-white/70 max-w-xl">
                Connect a project, ask questions in everyday English, and review pull requests
                with clear pointers to the exact file and line.
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-3">
              <div className="w-full sm:w-auto px-4 py-2.5 bg-white/5 border border-white/20 font-mono text-xs text-white/90 rounded-[2px]">
                $ docker compose -f docker/docker-compose.dev.yml up -d
              </div>
              <Link
                to="/register"
                className="inline-flex items-center justify-center h-11 px-6 bg-surface text-ink font-semibold text-sm rounded-[2px] hover:bg-primary-200 transition-colors"
              >
                Try Demo Workspace →
              </Link>
            </div>
          </div>

          {/* Bottom links & brand */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/features">
                <SlashBadge prefix="/" label="features" darkSurface />
              </Link>
              <Link to="/architecture">
                <SlashBadge prefix="/" label="architecture" darkSurface />
              </Link>
              <Link to="/about">
                <SlashBadge prefix="/" label="about" darkSurface />
              </Link>
              <Link to="/login">
                <SlashBadge prefix="/" label="login" darkSurface />
              </Link>
            </div>

            <div className="flex items-center justify-between md:justify-end gap-6">
              <BrandMark inverted />
              <span className="font-mono text-xs text-white/55">
                React · Express · FastAPI · Qdrant
              </span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
};
