import React from 'react';
import { Link } from 'react-router-dom';
import { SlashBadge } from '@/components/ui';
import { BrandMark } from './BrandMark';

/**
 * Editorial Footer for GitAnalyzer with creator details below footer navigation.
 */
export const Footer: React.FC = () => {
  return (
    <footer className="mt-20">
      <div className="raster-divider" aria-hidden="true" />
      <div className="bg-ink text-surface">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-14 sm:py-16 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start pb-10 border-b border-white/15">
            <div className="lg:col-span-7 space-y-3">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-primary-200">
                UNDERSTAND ANY PUBLIC GITHUB REPOSITORY
              </p>
              <h2 className="text-3xl sm:text-4xl font-semibold tracking-[-0.02em] leading-tight">
                Start asking questions about any codebase.
              </h2>
              <p className="text-sm sm:text-base text-white/70 max-w-xl">
                Paste a public GitHub URL, index source files with vector embeddings, and get
                plain-English explanations backed by exact file paths and line numbers.
              </p>
            </div>

            <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col items-start lg:items-end gap-3">
              <div className="w-full sm:w-auto px-4 py-2.5 bg-white/5 border border-white/20 font-mono text-xs text-white/90 rounded-[2px]">
                https://github.com/owner/repository
              </div>
              <Link
                to="/register"
                className="inline-flex items-center justify-center h-11 px-6 bg-surface text-ink font-semibold text-sm rounded-[2px] hover:bg-primary-200 transition-colors"
              >
                Create Free Account →
              </Link>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/login">
                <SlashBadge prefix="/" label="login" darkSurface />
              </Link>
              <Link to="/register">
                <SlashBadge prefix="/" label="register" darkSurface />
              </Link>
              <Link to="/app">
                <SlashBadge prefix="/" label="workspace" darkSurface />
              </Link>
            </div>

            <div className="flex items-center justify-between md:justify-end gap-6">
              <BrandMark inverted />
              <span className="font-mono text-xs text-white/55">
                React · Express · MongoDB · Qdrant · Node RAG
              </span>
            </div>
          </div>

          {/* Below Footer Author & Contact Section */}
          <div className="pt-6 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono text-xs text-white/75">
            <span>SairamVelpuri · A Recent Graduate</span>
            <a
              href="mailto:velpurisairam.dev@gmail.com"
              className="text-primary-200 hover:text-surface underline underline-offset-4 transition-colors"
            >
              Contact: velpurisairam.dev@gmail.com
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
