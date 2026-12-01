import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FolderGit2, Search, Plus } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Input, Select, Skeleton } from '@/components/ui';
import { ConnectRepoModal } from '@/components/features/repos/ConnectRepoModal';
import { RepoCard } from '@/components/features/repos/RepoCard';
import { useRepositories } from '@/hooks/useWorkspace';
import { ApiClientError } from '@/services/apiClient';
import { useUiStore } from '@/stores/uiStore';

export const RepoListPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { repositories, isLoading, connectPublicRepository, triggerIndexing, deleteRepository } =
    useRepositories();
  const addToast = useUiStore((s) => s.addToast);

  const [quickUrl, setQuickUrl] = useState(searchParams.get('url') || '');
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [connectOpen, setConnectOpen] = useState(false);

  useEffect(() => {
    const paramUrl = searchParams.get('url');
    if (paramUrl) {
      setQuickUrl(paramUrl);
    }
  }, [searchParams]);

  const filtered = useMemo(() => {
    return repositories.filter((repo) => {
      const matchesSearch =
        !search.trim() ||
        repo.fullName.toLowerCase().includes(search.trim().toLowerCase()) ||
        repo.description.toLowerCase().includes(search.trim().toLowerCase());
      const matchesStatus =
        statusFilter === 'all' || repo.indexingStatus === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [repositories, search, statusFilter]);

  const handleQuickAdd = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!quickUrl.trim()) return;
    setQuickError(null);
    setIsQuickAdding(true);

    try {
      const repo = await connectPublicRepository(quickUrl.trim());
      await triggerIndexing(repo.id);
      setQuickUrl('');
      if (searchParams.has('url')) {
        searchParams.delete('url');
        setSearchParams(searchParams, { replace: true });
      }
      addToast({
        title: `Connected ${repo.fullName}`,
        description: 'Indexing source files in the background.',
        variant: 'success',
      });
    } catch (err) {
      setQuickError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to connect repository. Verify the URL points to a public GitHub repository.',
      );
    } finally {
      setIsQuickAdding(false);
    }
  };

  const handleTriggerIndex = async (repositoryId: string): Promise<void> => {
    try {
      const res = await triggerIndexing(repositoryId);
      addToast({
        title: res.alreadyUpToDate
          ? 'Already up to date'
          : res.alreadyInProgress
            ? 'Indexing already running'
            : 'Indexing started',
        description: res.alreadyUpToDate
          ? 'This repository is already indexed at its latest commit.'
          : 'Downloading files and generating embeddings...',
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

  const handleDelete = async (repositoryId: string): Promise<void> => {
    try {
      await deleteRepository(repositoryId);
      addToast({
        title: 'Repository removed',
        description: 'Repository, chat threads, and vector embeddings were deleted.',
        variant: 'info',
      });
    } catch (err) {
      addToast({
        title: 'Delete failed',
        description:
          err instanceof ApiClientError ? err.message : 'Could not delete repository.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--ga-hairline)]">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
            REPOSITORIES
          </p>
          <h1 className="text-2xl font-bold tracking-[-0.03em] text-ink">
            Public GitHub Repositories
          </h1>
          <p className="text-sm text-muted">
            Paste any public GitHub URL to index its source files and start asking questions.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          leftIcon={<Plus className="h-3.5 w-3.5" />}
          onClick={() => setConnectOpen(true)}
        >
          Preview & Connect
        </Button>
      </div>

      {/* Inline Public GitHub URL Bar */}
      <Card variant="paper" padding="md" className="border-ink space-y-3">
        {quickError && (
          <Alert variant="error" title="Could not add repository">
            {quickError}
          </Alert>
        )}

        <form
          onSubmit={handleQuickAdd}
          className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end"
        >
          <div className="flex-1">
            <Input
              label="Add a Public GitHub Repository"
              placeholder="https://github.com/owner/repository"
              value={quickUrl}
              onChange={(e) => {
                setQuickUrl(e.target.value);
                if (quickError) setQuickError(null);
              }}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            isLoading={isQuickAdding}
            disabled={!quickUrl.trim()}
          >
            Connect & Index
          </Button>
        </form>
      </Card>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <Input
            placeholder="Filter connected repositories..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            rightElement={<Search className="h-4 w-4 text-quiet" />}
            aria-label="Filter repositories"
          />
        </div>
        <div className="w-full sm:w-52">
          <Select
            aria-label="Filter by indexing status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'completed', label: 'Indexed' },
              { value: 'indexing', label: 'Indexing' },
              { value: 'pending', label: 'Pending' },
              { value: 'failed', label: 'Failed' },
            ]}
          />
        </div>
      </div>

      {/* Repository Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FolderGit2 className="h-5 w-5" />}
          title={
            repositories.length === 0
              ? 'No repositories connected yet'
              : 'No repositories match your filter'
          }
          description="Enter any public GitHub URL above (for example https://github.com/expressjs/express) to index and chat with its code."
          primaryAction={{ label: 'Add Public Repository', onClick: () => setConnectOpen(true) }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((repo) => (
            <RepoCard
              key={repo.id}
              repository={repo}
              onTriggerIndex={handleTriggerIndex}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <ConnectRepoModal open={connectOpen} onClose={() => setConnectOpen(false)} />
    </div>
  );
};
