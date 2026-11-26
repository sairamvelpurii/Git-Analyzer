import React from 'react';
import { Card } from '@/components/ui';
import { ArchitectureFlow } from '@/components/features/architecture/ArchitectureFlow';

export const ArchitecturePage: React.FC = () => {
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-8 py-14 sm:py-20 space-y-12">
      <header className="max-w-3xl space-y-3">
        <p className="font-mono text-xs uppercase tracking-[0.1em] text-primary-700 font-medium">
          / architecture
        </p>
        <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-ink">
          How the three parts work together.
        </h1>
        <p className="text-base sm:text-lg text-body">
          A clean three-part system: a fast React website, a Node.js server that talks to GitHub,
          and a Python AI service that searches code and writes reviews.
        </p>
      </header>

      <ArchitectureFlow />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-6 border-t border-[var(--ga-hairline)]">
        <Card variant="paper" className="space-y-2">
          <p className="font-mono text-xs uppercase text-primary-700">MongoDB · App Memory</p>
          <h3 className="text-base font-semibold text-ink">Saves Accounts &amp; History</h3>
          <p className="text-sm text-body">
            Keeps your user profile, connected repos, chat threads, and saved pull request reviews
            organized safely per user.
          </p>
        </Card>

        <Card variant="paper" className="space-y-2">
          <p className="font-mono text-xs uppercase text-primary-700">Qdrant · Code Search</p>
          <h3 className="text-base font-semibold text-ink">Finds Matching Code Fast</h3>
          <p className="text-sm text-body">
            Turns your questions and code functions into searchable vectors so the AI finds the
            right files in milliseconds.
          </p>
        </Card>

        <Card variant="paper" className="space-y-2">
          <p className="font-mono text-xs uppercase text-primary-700">Redis + BullMQ · Job Queue</p>
          <h3 className="text-base font-semibold text-ink">Runs Heavy Scans Quietly</h3>
          <p className="text-sm text-body">
            Handles big repo scans and pull request checks in the background so pages load
            instantly.
          </p>
        </Card>
      </div>
    </div>
  );
};
