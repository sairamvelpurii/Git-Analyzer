import React from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ExternalLink,
  GitBranch,
  RefreshCw,
  MessageSquareCode,
  Star,
  FileCode2,
  Trash2,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Skeleton,
  StatusIndicator,
} from '@/components/ui';
import { IndexingProgressCard } from '@/components/features/repos/IndexingProgressCard';
import {
  useConversations,
  useIndexingJobs,
  useRepositories,
  useRepositoryDetail,
} from '@/hooks/useWorkspace';
import { ApiClientError } from '@/services/apiClient';
import { normalizeIndexingJob } from '@/services/repoService';
import { useUiStore } from '@/stores/uiStore';
import type { FileTreeNode } from '@/types';
import { formatRelativeTime } from '@/utils/cn';

function flattenFilePaths(nodes: FileTreeNode[], max = 40): string[] {
  const paths: string[] = [];
  const walk = (items: FileTreeNode[]) => {
    for (const item of items) {
      if (paths.length >= max) return;
      if (item.type === 'file') {
        paths.push(item.path);
      } else if (item.children?.length) {
        walk(item.children);
      }
    }
  };
  walk(nodes);
  return paths;
}

export const RepoDetailPage: React.FC = () => {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const addToast = useUiStore((s) => s.addToast);

  const { triggerIndexing, deleteRepository } = useRepositories();
  const { repository, isLoading, error, fileTree, totalIndexableFiles, isFilesLoading } =
    useRepositoryDetail(repoId);
  const { conversations } = useConversations(repoId);
  const jobs = useIndexingJobs(repository ? [repository] : []);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !repository) {
    return (
      <EmptyState
        icon={<GitBranch className="h-5 w-5" />}
        title="Repository not found"
        description="This repository may have been deleted or belongs to another account."
        primaryAction={{ label: 'Back to Repositories', onClick: () => navigate('/app/repos') }}
      />
    );
  }

  const latestJob =
    jobs.find((j) => j.repositoryId === repository.id) ||
    (repository.latestIndexingJob
      ? normalizeIndexingJob(repository.latestIndexingJob, repository.fullName)
      : null);

  const isBusy =
    repository.indexingStatus === 'queued' || repository.indexingStatus === 'indexing';
  const canChat = repository.indexingStatus === 'completed';
  const previewFiles = flattenFilePaths(fileTree, 45);
  const githubHref = repository.htmlUrl || `https://github.com/${repository.fullName}`;

  const handleIndex = async (force = false): Promise<void> => {
    try {
      const res = await triggerIndexing(repository.id, repository.defaultBranch, force);
      addToast({
        title: res.alreadyUpToDate
          ? 'Already up to date'
          : res.alreadyInProgress
            ? 'Indexing in progress'
            : 'Indexing started',
        description: res.alreadyUpToDate
          ? 'This repository is already indexed at its latest commit.'
          : 'Fetching files and building vector embeddings...',
        variant: 'info',
      });
    } catch (err) {
      addToast({
        title: 'Indexing failed to start',
        description:
          err instanceof ApiClientError ? err.message : 'Unable to start indexing right now.',
        variant: 'error',
      });
    }
  };

  const handleDelete = async (): Promise<void> => {
    try {
      await deleteRepository(repository.id);
      addToast({
        title: `Removed ${repository.fullName}`,
        description: 'Repository and all saved chat history deleted.',
        variant: 'info',
      });
      navigate('/app/repos');
    } catch (err) {
      addToast({
        title: 'Could not delete repository',
        description: err instanceof ApiClientError ? err.message : 'Delete failed.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-6 border-b border-[var(--ga-hairline)]">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-ink truncate">
              {repository.fullName}
            </h1>
            <StatusIndicator status={repository.indexingStatus} />
            <Badge variant="neutral">Public</Badge>
            {repository.language && <Badge variant="info">{repository.language}</Badge>}
          </div>

          <p className="text-sm text-muted max-w-2xl">
            {repository.description || 'No description provided on GitHub.'}
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-xs text-quiet">
            {typeof repository.stars === 'number' && (
              <span className="inline-flex items-center gap-1 text-ink">
                <Star className="h-3.5 w-3.5 text-amber-500" />
                {repository.stars.toLocaleString()} stars
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <GitBranch className="h-3.5 w-3.5" />
              {repository.defaultBranch}
            </span>
            <a
              href={githubHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary-700 hover:underline"
            >
              View on GitHub <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            isLoading={isBusy}
            onClick={() => handleIndex(repository.indexingStatus === 'completed')}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            {repository.indexingStatus === 'completed' ? 'Re-index' : 'Index Repository'}
          </Button>

          {canChat && (
            <Link to={`/app/repos/${repository.id}/chat`}>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<MessageSquareCode className="h-3.5 w-3.5" />}
              >
                Ask AI About Code
              </Button>
            </Link>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={handleDelete}
            leftIcon={<Trash2 className="h-3.5 w-3.5 text-danger-700" />}
          >
            Remove
          </Button>
        </div>
      </div>

      {/* Indexing Error / Progress */}
      {repository.indexingStatus === 'failed' && (
        <Alert variant="error" title="Indexing failed">
          {repository.indexingError ||
            'An error occurred while indexing this repository. Click Re-index to try again.'}
        </Alert>
      )}

      {latestJob && <IndexingProgressCard job={latestJob} />}

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card variant="default" padding="md">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            Indexed Source Files
          </p>
          <p className="text-2xl font-bold text-ink mt-1">{repository.totalFiles}</p>
        </Card>
        <Card variant="default" padding="md">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            Vector Code Chunks
          </p>
          <p className="text-2xl font-bold text-ink mt-1">{repository.totalChunks}</p>
        </Card>
        <Card variant="default" padding="md">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            Last Indexed
          </p>
          <p className="text-lg font-semibold text-ink mt-1">
            {repository.lastIndexedAt
              ? formatRelativeTime(repository.lastIndexedAt)
              : 'Not indexed yet'}
          </p>
        </Card>
      </div>

      {/* Two-Column Source Preview & Saved Chats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card variant="default" padding="md" className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink flex items-center gap-2">
              <FileCode2 className="h-4 w-4 text-primary-700" />
              Indexable Source Files ({totalIndexableFiles})
            </h2>
            <span className="font-mono text-[11px] text-quiet">{repository.defaultBranch}</span>
          </div>

          {isFilesLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : previewFiles.length === 0 ? (
            <p className="text-xs text-muted">
              No supported source files detected in the default branch.
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-[var(--ga-hairline)] border border-[var(--ga-hairline)] rounded-[2px]">
              {previewFiles.map((filePath) => (
                <li
                  key={filePath}
                  className="px-3 py-1.5 font-mono text-xs text-ink flex items-center justify-between gap-2"
                >
                  <span className="truncate">{filePath}</span>
                  <a
                    href={`${githubHref}/blob/${encodeURIComponent(
                      repository.defaultBranch,
                    )}/${filePath}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary-700 hover:underline shrink-0 text-[11px]"
                  >
                    Open
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card variant="default" padding="md" className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink flex items-center gap-2">
              <MessageSquareCode className="h-4 w-4 text-primary-700" />
              Conversations ({conversations.length})
            </h2>
            {canChat && (
              <Link
                to={`/app/repos/${repository.id}/chat`}
                className="font-mono text-xs text-primary-700 hover:underline"
              >
                New Chat →
              </Link>
            )}
          </div>

          {conversations.length === 0 ? (
            <p className="text-sm text-muted">
              {canChat
                ? 'No saved conversations yet. Start asking questions about this repository.'
                : 'Finish indexing this repository first, then open AI Chat to ask questions.'}
            </p>
          ) : (
            <div className="space-y-2">
              {conversations.map((conv) => (
                <Link
                  key={conv.id}
                  to={`/app/repos/${repository.id}/chat?conversationId=${conv.id}`}
                  className="block p-3 border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] transition-colors"
                >
                  <p className="text-sm font-medium text-ink truncate">{conv.title}</p>
                  <p className="font-mono text-[11px] text-quiet mt-0.5">
                    {conv.messageCount} messages · {formatRelativeTime(conv.lastMessageAt)}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
