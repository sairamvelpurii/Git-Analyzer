import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { GitPullRequest, RefreshCw } from 'lucide-react';
import { Button, EmptyState, Input, Select, Tabs } from '@/components/ui';
import { PRTable } from '@/components/features/pulls/PRTable';
import { usePullRequests, useRepositories } from '@/hooks/useWorkspace';
import { prService } from '@/services/prService';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';

export const PRListPage: React.FC = () => {
  const { repoId } = useParams<{ repoId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isDemoMode = useAuthStore((s) => s.isDemoMode);

  const { repositories } = useRepositories();
  const { data: pullRequests = [] } = usePullRequests(repoId);
  const demoTriggerPrAnalysis = useWorkspaceStore((s) => s.triggerPrAnalysis);
  const addToast = useUiStore((s) => s.addToast);

  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [analysisFilter, setAnalysisFilter] = useState('all');
  const [isSyncing, setIsSyncing] = useState(false);

  const repository = repoId ? repositories.find((r) => r.id === repoId) : null;

  const filtered = useMemo(() => {
    return pullRequests.filter((pr) => {
      const matchesSearch =
        !search.trim() ||
        pr.title.toLowerCase().includes(search.toLowerCase()) ||
        String(pr.githubPrNumber).includes(search.trim());
      const matchesState = stateFilter === 'all' || pr.state === stateFilter;
      const matchesAnalysis =
        analysisFilter === 'all' || pr.analysisStatus === analysisFilter;
      return matchesSearch && matchesState && matchesAnalysis;
    });
  }, [pullRequests, search, stateFilter, analysisFilter]);

  const handleAnalyze = async (prId: string): Promise<void> => {
    if (isDemoMode) {
      demoTriggerPrAnalysis(prId);
      addToast({
        variant: 'info',
        title: 'PR review started',
        description: 'Inspecting code changes in Demo Mode.',
      });
      return;
    }

    try {
      await prService.triggerAnalyze(prId);
      await queryClient.invalidateQueries({ queryKey: ['pull-requests'] });
      addToast({
        variant: 'info',
        title: 'PR review queued',
        description: 'Reviewing changed lines against your repository context.',
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Could not start PR review',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  const handleSyncFromGitHub = async (): Promise<void> => {
    if (isDemoMode) {
      addToast({
        variant: 'info',
        title: 'Demo Mode active',
        description: 'Sign up with a free account to sync live pull requests from GitHub.',
      });
      return;
    }

    const targets = repoId ? [repoId] : repositories.map((r) => r.id);
    if (targets.length === 0) {
      addToast({
        variant: 'warning',
        title: 'No connected repositories',
        description: 'Connect a repository first before syncing pull requests.',
      });
      return;
    }

    setIsSyncing(true);
    try {
      await Promise.all(
        targets.map((id) => prService.syncRepositoryPullRequests(id)),
      );
      await queryClient.invalidateQueries({ queryKey: ['pull-requests'] });
      addToast({
        variant: 'success',
        title: 'Pull requests synced',
        description: 'Fetched latest pull requests from GitHub.',
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'GitHub sync failed',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-ink">
            {repository ? `${repository.fullName} · Pull Requests` : 'Pull Requests'}
          </h1>
          <p className="text-sm text-body mt-0.5">
            GitHub pull requests with automatic or one-click AI code review notes.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          isLoading={isSyncing}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void handleSyncFromGitHub()}
        >
          Sync from GitHub
        </Button>
      </div>

      {repoId && (
        <Tabs
          variant="underline"
          activeTab="pulls"
          onChange={(tab) => {
            if (tab === 'overview') navigate(`/app/repos/${repoId}`);
            if (tab === 'files') navigate(`/app/repos/${repoId}/files`);
            if (tab === 'chat') navigate(`/app/repos/${repoId}/chat`);
          }}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'files', label: 'Files' },
            { id: 'chat', label: 'AI Chat' },
            { id: 'pulls', label: 'Pull Requests', count: pullRequests.length },
          ]}
        />
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          placeholder="Search PR title or #number..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search pull requests"
        />
        <Select
          aria-label="Filter by PR state"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          options={[
            { value: 'all', label: 'PR State: All' },
            { value: 'open', label: 'Open' },
            { value: 'merged', label: 'Merged' },
            { value: 'closed', label: 'Closed' },
          ]}
        />
        <Select
          aria-label="Filter by AI review status"
          value={analysisFilter}
          onChange={(e) => setAnalysisFilter(e.target.value)}
          options={[
            { value: 'all', label: 'AI Review: All' },
            { value: 'completed', label: 'Completed' },
            { value: 'analyzing', label: 'Analyzing' },
            { value: 'pending', label: 'Pending' },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<GitPullRequest className="h-6 w-6" />}
          title="No pull requests match"
          description="Try clearing your filters or syncing pull requests from GitHub."
          primaryAction={{
            label: 'Reset Filters',
            onClick: () => {
              setSearch('');
              setStateFilter('all');
              setAnalysisFilter('all');
            },
          }}
        />
      ) : (
        <PRTable pullRequests={filtered} onAnalyze={(id) => void handleAnalyze(id)} />
      )}
    </div>
  );
};
