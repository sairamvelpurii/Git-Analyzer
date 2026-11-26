import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { chatService } from '@/services/chatService';
import { githubService } from '@/services/githubService';
import { prService } from '@/services/prService';
import { repoService } from '@/services/repoService';
import { useAuthStore } from '@/stores/authStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import type { IndexingJob } from '@/types';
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
  const demoTriggerIndex = useWorkspaceStore((s) => s.triggerIndexing);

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

  const triggerIndexing = useCallback(
    async (repositoryId: string, force = true) => {
      if (isDemoMode) {
        demoTriggerIndex(repositoryId);
        return;
      }
      await repoService.triggerIndexing(repositoryId, force);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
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

  return {
    repositories,
    isLoading: isDemoMode ? false : reposQuery.isLoading,
    availableGithubRepos,
    triggerIndexing,
    connectRepository,
    disconnectRepository,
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
