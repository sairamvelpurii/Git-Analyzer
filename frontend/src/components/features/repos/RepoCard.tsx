import React from 'react';
import { Link } from 'react-router-dom';
import {
  GitBranch,
  MessageSquareCode,
  RefreshCw,
  Star,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import type { Repository } from '@/types';
import { Badge, Button, Card, StatusIndicator } from '@/components/ui';
import { formatRelativeTime } from '@/utils/cn';

export interface RepoCardProps {
  repository: Repository;
  onTriggerIndex?: (repositoryId: string) => void;
  onDelete?: (repositoryId: string) => void;
  isIndexingAction?: boolean;
}

export const RepoCard: React.FC<RepoCardProps> = ({
  repository,
  onTriggerIndex,
  onDelete,
  isIndexingAction = false,
}) => {
  const isBusy =
    repository.indexingStatus === 'queued' || repository.indexingStatus === 'indexing';
  const canChat = repository.indexingStatus === 'completed';
  const repoHref =
    repository.htmlUrl || `https://github.com/${repository.fullName}`;

  return (
    <Card variant="default" padding="md" className="flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              to={`/app/repos/${repository.id}`}
              className="font-mono text-sm font-semibold text-ink hover:text-primary-700 transition-colors truncate block"
            >
              {repository.fullName}
            </Link>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <Badge variant="neutral">Public</Badge>
              {repository.language && <Badge variant="info">{repository.language}</Badge>}
              {typeof repository.stars === 'number' && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-quiet">
                  <Star className="h-3 w-3 text-amber-500" />
                  {repository.stars.toLocaleString()}
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-quiet">
                <GitBranch className="h-3 w-3" />
                {repository.defaultBranch}
              </span>
            </div>
          </div>

          <StatusIndicator status={repository.indexingStatus} />
        </div>

        <p className="text-sm text-muted line-clamp-2 min-h-[2.5rem]">
          {repository.description || 'No description provided for this repository.'}
        </p>

        {repository.indexingStatus === 'failed' && repository.indexingError && (
          <p className="font-mono text-xs text-danger-700 bg-danger-100/60 px-2.5 py-1.5 rounded-[2px] line-clamp-2">
            {repository.indexingError}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--ga-hairline)] font-mono text-xs">
          <div>
            <p className="text-[10px] uppercase tracking-[0.06em] text-quiet">Files</p>
            <p className="font-semibold text-ink">{repository.totalFiles}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.06em] text-quiet">Chunks</p>
            <p className="font-semibold text-ink">{repository.totalChunks}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.06em] text-quiet">Chats</p>
            <p className="font-semibold text-ink">{repository.conversationCount}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ga-hairline)]">
        <span className="font-mono text-[11px] text-quiet">
          {repository.lastIndexedAt
            ? `Indexed ${formatRelativeTime(repository.lastIndexedAt)}`
            : 'Not indexed yet'}
        </span>

        <div className="flex items-center gap-1.5">
          {canChat ? (
            <Link to={`/app/repos/${repository.id}/chat`}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<MessageSquareCode className="h-3.5 w-3.5" />}
              >
                Ask AI
              </Button>
            </Link>
          ) : (
            <Button
              variant="primary"
              size="sm"
              isLoading={isBusy || isIndexingAction}
              onClick={() => onTriggerIndex?.(repository.id)}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              {isBusy ? 'Indexing...' : 'Index Code'}
            </Button>
          )}

          <Link to={`/app/repos/${repository.id}`}>
            <Button variant="outline" size="sm">
              Details
            </Button>
          </Link>

          <a
            href={repoHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${repository.fullName} on GitHub`}
            className="p-1.5 text-quiet hover:text-ink border border-[var(--ga-hairline)] rounded-[2px]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>

          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(repository.id)}
              aria-label={`Delete ${repository.fullName}`}
              className="p-1.5 text-quiet hover:text-danger-700 border border-[var(--ga-hairline)] rounded-[2px] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </Card>
  );
};
