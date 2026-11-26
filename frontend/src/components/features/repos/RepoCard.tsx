import React from 'react';
import { Link } from 'react-router-dom';
import { GitBranch, Lock, Globe, MessageSquare, RefreshCw, ArrowUpRight } from 'lucide-react';
import type { Repository } from '@/types';
import { Badge, Button, Card, StatusIndicator } from '@/components/ui';
import { formatRelativeTime } from '@/utils/cn';

export interface RepoCardProps {
  repository: Repository;
  onReindex?: (repositoryId: string) => void;
}

/**
 * RepoCard Feature Component
 *
 * Renders a connected GitHub repository summary card on Dashboard & Repo List pages.
 */
export const RepoCard: React.FC<RepoCardProps> = ({ repository, onReindex }) => {
  const isIndexing = repository.indexingStatus === 'indexing' || repository.indexingStatus === 'queued';

  return (
    <Card variant="interactive" className="flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              to={`/app/repos/${repository.id}`}
              className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-ink hover:text-primary-700 transition-colors break-all"
            >
              <span>{repository.fullName}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-quiet">
              <span className="inline-flex items-center gap-1 font-mono">
                {repository.isPrivate ? (
                  <Lock className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Globe className="h-3 w-3" aria-hidden="true" />
                )}
                {repository.isPrivate ? 'private' : 'public'}
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 font-mono">
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                {repository.defaultBranch}
              </span>
              {repository.language && (
                <>
                  <span>·</span>
                  <Badge variant="neutral">{repository.language}</Badge>
                </>
              )}
            </div>
          </div>

          <StatusIndicator status={repository.indexingStatus} />
        </div>

        <p className="text-sm text-body line-clamp-2">
          {repository.description || 'No repository description provided.'}
        </p>
      </div>

      {/* Metrics & Actions Footer */}
      <div className="pt-3 border-t border-[var(--ga-hairline)] space-y-3">
        <div className="grid grid-cols-3 gap-2 font-mono text-xs">
          <div>
            <span className="block text-[10px] uppercase text-quiet">Files</span>
            <span className="font-medium text-ink">{repository.totalFiles}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase text-quiet">Chunks</span>
            <span className="font-medium text-ink">{repository.totalChunks}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase text-quiet">Indexed</span>
            <span className="font-medium text-ink">
              {formatRelativeTime(repository.lastIndexedAt)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/app/repos/${repository.id}`}
            className="inline-flex items-center justify-center h-8 px-3 text-xs font-medium bg-ink text-surface rounded-[2px] hover:bg-body transition-colors"
          >
            Inspect
          </Link>
          <Link
            to={`/app/repos/${repository.id}/chat`}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium border border-[var(--ga-border)] bg-surface text-ink rounded-[2px] hover:border-ink transition-colors"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ask AI</span>
          </Link>
          {onReindex && (
            <Button
              variant="ghost"
              size="sm"
              disabled={isIndexing}
              onClick={() => onReindex(repository.id)}
              leftIcon={
                <RefreshCw
                  className={isIndexing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
                />
              }
            >
              {isIndexing ? 'Running...' : 'Re-index'}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
};
