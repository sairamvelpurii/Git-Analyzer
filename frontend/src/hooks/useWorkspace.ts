import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { chatService } from '@/services/chatService';
import { githubService } from '@/services/githubService';
import { prService } from '@/services/prService';
import { repoService } from '@/services/repoService';
import { useAuthStore } from '@/stores/authStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import type { IndexingJob } from '@/types';
import { DEMO_BRANCHES, DEMO_INSIGHTS, DEMO_SYMBOLS } from '@/utils/mockData';
import { apiRequest } from '@/services/apiClient';

/**
 * Unified Workspace Data & Mutation Hooks
 *
 * When signed in with a real Express JWT (`!isDemoMode`), hooks read/write
 * live `/api/*` endpoints via TanStack Query with automatic background polling
 * for active indexing and PR analysis jobs.
 *
 * When exploring Demo Mode (`isDemoMode`), hooks transparently use local
 * in-memory state so users can test every workflow offline with zero setup.
 */

export function useRepositories() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const user = useAuthStore((s) => s.user);

  const demoRepos = useWorkspaceStore((s) => s.repositories);
  const demoAvailable = useWorkspaceStore((s) => s.availableGithubRepos);
  const demoConnect = useWorkspaceStore((s) => s.connectRepository);
  const demoConnectPublic = useWorkspaceStore((s) => s.connectPublicRepository);
  const demoTriggerIndex = useWorkspaceStore((s) => s.triggerIndexing);
  const demoUpdateSettings = useWorkspaceStore((s) => s.updateDemoRepoSettings);

  const liveEnabled = isAuthenticated && !isDemoMode;

  const reposQuery = useQuery({
    queryKey: ['repositories', liveEnabled],
    enabled: liveEnabled,
    queryFn: () => repoService.listRepositories(),
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      return list.some(
        (r) => r.indexingStatus === 'queued' || r.indexingStatus === 'indexing',
      )
        ? 4000
        : false;
    },
  });

  const githubReposQuery = useQuery({
    queryKey: ['github-available-repos', liveEnabled, user?.installationId],
    enabled: liveEnabled && Boolean(user?.githubConnected),
    retry: false,
    queryFn: () => githubService.listAccessibleRepositories(),
  });

  const repositories = isDemoMode ? demoRepos : (reposQuery.data ?? []);
  const availableGithubRepos = isDemoMode
    ? demoAvailable
    : (githubReposQuery.data ?? []).filter((r) => !r.alreadyConnected);

  const connectRepository = useCallback(
    async (githubId: number) => {
      if (isDemoMode) {
        return demoConnect(githubId);
      }
      const candidate = (githubReposQuery.data ?? []).find(
        (r) => r.githubId === githubId,
      );
      if (!candidate) return null;
      const connected = await repoService.connectRepository({
        githubId: candidate.githubId,
        fullName: candidate.fullName,
        defaultBranch: candidate.defaultBranch,
      });
      await repoService.triggerIndexing(connected.id, false).catch(() => null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['github-available-repos'] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
      ]);
      return connected;
    },
    [isDemoMode, demoConnect, githubReposQuery.data, queryClient],
  );

  const connectByUrl = useCallback(
    async (repoUrl: string) => {
      if (isDemoMode) {
        return demoConnectPublic(repoUrl);
      }
      const connected = await repoService.connectRepository({ repoUrl });
      await repoService.triggerIndexing(connected.id, false).catch(() => null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
      ]);
      return connected;
    },
    [isDemoMode, demoConnectPublic, queryClient],
  );

  const triggerIndexing = useCallback(
    async (
      repositoryId: string,
      options: boolean | { branch?: string; force?: boolean } = true,
    ) => {
      if (isDemoMode) {
        const branch = typeof options === 'object' ? options.branch : undefined;
        demoTriggerIndex(repositoryId, branch);
        return;
      }
      await repoService.triggerIndexing(repositoryId, options);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['repo-branches', repositoryId] }),
      ]);
    },
    [isDemoMode, demoTriggerIndex, queryClient],
  );

  const disconnectRepository = useCallback(
    async (repositoryId: string) => {
      if (isDemoMode) return;
      await repoService.disconnectRepository(repositoryId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['github-available-repos'] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['pull-requests'] }),
      ]);
    },
    [isDemoMode, queryClient],
  );

  const updateRepoSettings = useCallback(
    async (
      repositoryId: string,
      settings: { autoPublishPrReviews?: boolean; defaultBranch?: string },
    ) => {
      if (isDemoMode) {
        demoUpdateSettings(repositoryId, settings);
        return;
      }
      await repoService.updateSettings(repositoryId, settings);
      await queryClient.invalidateQueries({ queryKey: ['repositories'] });
    },
    [isDemoMode, demoUpdateSettings, queryClient],
  );

  return {
    repositories,
    isLoading: isDemoMode ? false : reposQuery.isLoading,
    availableGithubRepos,
    triggerIndexing,
    connectRepository,
    connectByUrl,
    disconnectRepository,
    updateRepoSettings,
  };
}

export function useIndexingJobs() {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const demoJobs = useWorkspaceStore((s) => s.indexingJobs);

  const liveEnabled = isAuthenticated && !isDemoMode;

  const query = useQuery({
    queryKey: ['indexing-jobs', liveEnabled],
    enabled: liveEnabled,
    queryFn: async () => {
      const res = await apiRequest<{ jobs: IndexingJob[] }>('/indexing-jobs');
      return res.data.jobs;
    },
    refetchInterval: (q) => {
      const jobs = q.state.data ?? [];
      const active = jobs.some(
        (j) => j.status === 'queued' || j.status === 'processing',
      );
      if (!active && jobs.length > 0) {
        queryClient.invalidateQueries({ queryKey: ['repositories'] });
      }
      return active ? 3000 : false;
    },
  });

  if (isDemoMode) {
    return { data: demoJobs, isLoading: false };
  }
  return { data: query.data ?? [], isLoading: query.isLoading };
}

export function useConversations(repositoryId?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const allDemo = useWorkspaceStore((s) => s.conversations);
  const filteredDemo = repositoryId
    ? allDemo.filter((c) => c.repositoryId === repositoryId)
    : allDemo;

  const liveEnabled = isAuthenticated && !isDemoMode;

  const query = useQuery({
    queryKey: ['conversations', repositoryId ?? 'all', liveEnabled],
    enabled: liveEnabled,
    queryFn: () => chatService.listConversations(repositoryId),
  });

  if (isDemoMode) {
    return { data: filteredDemo, isLoading: false };
  }
  return { data: query.data ?? [], isLoading: query.isLoading };
}

export function useConversationMessages(conversationId: string | null) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const demoMessages = useWorkspaceStore((s) => s.messagesByConversation);

  const liveEnabled = isAuthenticated && !isDemoMode && Boolean(conversationId);

  const query = useQuery({
    queryKey: ['conversation-messages', conversationId, liveEnabled],
    enabled: liveEnabled,
    queryFn: () => chatService.getConversation(conversationId!),
  });

  if (isDemoMode) {
    return {
      messages: conversationId ? (demoMessages[conversationId] ?? []) : [],
      isLoading: false,
    };
  }

  return {
    messages: query.data?.messages ?? [],
    isLoading: query.isLoading,
  };
}

export function usePullRequests(repositoryId?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const allDemo = useWorkspaceStore((s) => s.pullRequests);
  const filteredDemo = repositoryId
    ? allDemo.filter((p) => p.repositoryId === repositoryId)
    : allDemo;

  const liveEnabled = isAuthenticated && !isDemoMode;

  const query = useQuery({
    queryKey: ['pull-requests', repositoryId ?? 'all', liveEnabled],
    enabled: liveEnabled,
    queryFn: () => prService.listPullRequests(repositoryId),
    refetchInterval: (q) => {
      const prs = q.state.data ?? [];
      return prs.some((p) => p.analysisStatus === 'analyzing') ? 4000 : false;
    },
  });

  if (isDemoMode) {
    return { data: filteredDemo, isLoading: false };
  }
  return { data: query.data ?? [], isLoading: query.isLoading };
}

export function usePullRequestDetail(pullRequestId?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const demoPrs = useWorkspaceStore((s) => s.pullRequests);
  const demoReviews = useWorkspaceStore((s) => s.reviewsByPr);

  const liveEnabled = isAuthenticated && !isDemoMode && Boolean(pullRequestId);

  const query = useQuery({
    queryKey: ['pull-request-detail', pullRequestId, liveEnabled],
    enabled: liveEnabled,
    queryFn: () => prService.getPullRequestDetail(pullRequestId!),
    refetchInterval: (q) =>
      q.state.data?.pullRequest?.analysisStatus === 'analyzing' ? 4000 : false,
  });

  if (isDemoMode) {
    const pr = demoPrs.find((p) => p.id === pullRequestId);
    const review = pr ? demoReviews[pr.id] : undefined;
    return {
      pullRequest: pr ?? null,
      reviews: review ? [review] : [],
      isLoading: false,
    };
  }

  return {
    pullRequest: query.data?.pullRequest ?? null,
    reviews: query.data?.reviews ?? [],
    isLoading: query.isLoading,
  };
}

export function useRepositoryBranches(repositoryId?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const demoRepos = useWorkspaceStore((s) => s.repositories);
  const liveEnabled = isAuthenticated && !isDemoMode && Boolean(repositoryId);

  const query = useQuery({
    queryKey: ['repo-branches', repositoryId, liveEnabled],
    enabled: liveEnabled,
    queryFn: () => repoService.getBranches(repositoryId!),
  });

  if (isDemoMode) {
    const repo = demoRepos.find((r) => r.id === repositoryId);
    const indexed = new Set(repo?.indexedBranches ?? [repo?.defaultBranch ?? 'main']);
    return {
      defaultBranch: repo?.defaultBranch ?? 'main',
      indexedBranches: [...indexed],
      branches: DEMO_BRANCHES.map((b) => ({
        ...b,
        isIndexed: indexed.has(b.name),
      })),
      isLoading: false,
    };
  }

  return {
    defaultBranch: query.data?.defaultBranch ?? 'main',
    indexedBranches: query.data?.indexedBranches ?? [],
    branches: query.data?.branches ?? [],
    isLoading: query.isLoading,
  };
}

export function useRepositorySymbols(
  repositoryId?: string,
  searchQuery = '',
  branch?: string,
) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const liveEnabled = isAuthenticated && !isDemoMode && Boolean(repositoryId);

  const query = useQuery({
    queryKey: ['repo-symbols', repositoryId, searchQuery, branch ?? 'all', liveEnabled],
    enabled: liveEnabled,
    queryFn: () =>
      repoService.searchSymbols(repositoryId!, {
        query: searchQuery,
        branch,
        limit: 80,
      }),
  });

  if (isDemoMode) {
    const q = searchQuery.trim().toLowerCase();
    const filtered = DEMO_SYMBOLS.filter((s) => {
      if (branch && s.branch !== branch) return false;
      if (!q) return true;
      return (
        s.symbolName.toLowerCase().includes(q) ||
        s.filePath.toLowerCase().includes(q)
      );
    });
    return {
      symbols: filtered,
      total: filtered.length,
      isLoading: false,
    };
  }

  return {
    symbols: query.data?.symbols ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
  };
}

export function useRepositoryInsights(repositoryId?: string, branch?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const liveEnabled = isAuthenticated && !isDemoMode && Boolean(repositoryId);

  const query = useQuery({
    queryKey: ['repo-insights', repositoryId, branch ?? 'all', liveEnabled],
    enabled: liveEnabled,
    queryFn: () => repoService.getInsights(repositoryId!, branch),
  });

  if (isDemoMode) {
    return { insights: DEMO_INSIGHTS, isLoading: false };
  }

  return {
    insights: query.data ?? null,
    isLoading: query.isLoading,
  };
}
