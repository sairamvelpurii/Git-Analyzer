import React, { useMemo, useState } from 'react';
import { FolderGit2, Plus } from 'lucide-react';
import { Button, EmptyState, Input, Select } from '@/components/ui';
import { ConnectRepoModal } from '@/components/features/repos/ConnectRepoModal';
import { IndexingProgressCard } from '@/components/features/repos/IndexingProgressCard';
import { RepoCard } from '@/components/features/repos/RepoCard';
import { useIndexingJobs, useRepositories } from '@/hooks/useWorkspace';
import { githubService } from '@/services/githubService';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export const RepoListPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const {
    repositories,
    availableGithubRepos,
    connectRepository,
    connectByUrl,
    triggerIndexing,
  } = useRepositories();
  const { data: indexingJobs = [] } = useIndexingJobs();
  const addToast = useUiStore((s) => s.addToast);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [languageFilter, setLanguageFilter] = useState('all');
  const [isModalOpen, setIsModalOpen] = useState(false);

  const languages = useMemo(() => {
    const set = new Set<string>();
    repositories.forEach((r) => {
      if (r.language) set.add(r.language);
    });
    return Array.from(set);
  }, [repositories]);

  const filteredRepos = useMemo(() => {
    return repositories.filter((repo) => {
      const matchesSearch =
        !search.trim() ||
        repo.fullName.toLowerCase().includes(search.toLowerCase()) ||
        repo.description.toLowerCase().includes(search.toLowerCase());
      const matchesStatus =
        statusFilter === 'all' || repo.indexingStatus === statusFilter;
      const matchesLang =
        languageFilter === 'all' || repo.language === languageFilter;
      return matchesSearch && matchesStatus && matchesLang;
    });
  }, [repositories, search, statusFilter, languageFilter]);

  const activeJobs = indexingJobs.filter(
    (j) => j.status === 'processing' || j.status === 'queued',
  );

  const handleInstallGitHubApp = async (): Promise<void> => {
    if (isDemoMode) {
      addToast({
        variant: 'info',
        title: 'Demo Mode active',
        description: 'Sign up for a free account to connect your real GitHub repositories.',
      });
      return;
    }
    try {
      const installUrl = await githubService.getInstallUrl('/app/repos');
      window.location.href = installUrl;
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'GitHub App setup required',
        description:
          err instanceof Error
            ? err.message
            : 'Add GitHub App credentials in backend/.env to connect live repositories.',
      });
    }
  };

  const handleConnect = async (githubId: number): Promise<void> => {
    try {
      const connected = await connectRepository(githubId);
      if (connected) {
        addToast({
          variant: 'success',
          title: `Connected ${connected.fullName}`,
          description: 'Your repository scan is queued in the background.',
        });
      }
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Could not connect repository',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  const handleConnectByUrl = async (repoUrl: string): Promise<void> => {
    const connected = await connectByUrl(repoUrl);
    if (connected) {
      addToast({
        variant: 'success',
        title: `Connected ${connected.fullName}`,
        description: 'Downloading repository source files and indexing chunks...',
      });
    }
  };

  const handleReindex = async (repositoryId: string): Promise<void> => {
    try {
      await triggerIndexing(repositoryId);
      addToast({
        variant: 'info',
        title: 'Code scan started',
        description: 'Reading files and updating searchable code blocks.',
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Could not start scan',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-ink">
            Repositories
          </h1>
          <p className="text-sm text-body">
            Manage connected GitHub repositories, inspect indexed code blocks, and refresh scans.
          </p>
        </div>

        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setIsModalOpen(true)}
        >
          Connect Repository
        </Button>
      </div>

      {activeJobs.length > 0 && (
        <div className="space-y-2.5">
          {activeJobs.map((job) => (
            <IndexingProgressCard key={job.id} job={job} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          placeholder="Search owner/repo or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search repositories"
        />

        <Select
          aria-label="Filter by indexing status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          options={[
            { value: 'all', label: 'Status: All' },
            { value: 'completed', label: 'Indexed' },
            { value: 'indexing', label: 'Indexing' },
            { value: 'queued', label: 'Queued' },
            { value: 'failed', label: 'Failed' },
          ]}
        />

        <Select
          aria-label="Filter by language"
          value={languageFilter}
          onChange={(e) => setLanguageFilter(e.target.value)}
          options={[
            { value: 'all', label: 'Language: All' },
            ...languages.map((lang) => ({ value: lang, label: lang })),
          ]}
        />
      </div>

      {filteredRepos.length === 0 ? (
        <EmptyState
          icon={<FolderGit2 className="h-6 w-6" />}
          title="No matching repositories"
          description="Clear your filters or connect a repository from your GitHub account."
          primaryAction={{
            label: 'Connect Repository',
            onClick: () => setIsModalOpen(true),
          }}
          secondaryAction={{
            label: 'Reset Filters',
            onClick: () => {
              setSearch('');
              setStatusFilter('all');
              setLanguageFilter('all');
            },
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredRepos.map((repo) => (
            <RepoCard
              key={repo.id}
              repository={repo}
              onReindex={(id) => void handleReindex(id)}
            />
          ))}
        </div>
      )}

      <ConnectRepoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        availableRepos={availableGithubRepos}
        onConnect={handleConnect}
        onConnectByUrl={handleConnectByUrl}
        installationId={user?.installationId}
        onInstallGitHubApp={() => void handleInstallGitHubApp()}
      />
    </div>
  );
};
