import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { chatService } from '@/services/chatService';
import { normalizeIndexingJob, repoService } from '@/services/repoService';
import { useAuthStore } from '@/stores/authStore';
import type { IndexingJob, Repository } from '@/types';

/**
 * Loads repositories owned by the signed-in user and polls automatically while indexing runs.
 */
export function useRepositories() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();

  const reposQuery = useQuery({
    queryKey: ['repositories'],
    queryFn: () => repoService.listRepositories(),
    enabled: isAuthenticated,
    refetchInterval: (query) => {
      const list = query.state.data ?? [];
      return list.some((r) => r.indexingStatus === 'queued' || r.indexingStatus === 'indexing')
        ? 2500
        : false;
    },
  });

  const connectPublicRepository = useCallback(
    async (repoUrl: string, branch?: string): Promise<Repository> => {
      const repo = await repoService.connectPublicRepository({ repoUrl, branch });
      await queryClient.invalidateQueries({ queryKey: ['repositories'] });
      return repo;
    },
    [queryClient],
  );

  const triggerIndexing = useCallback(
    async (repositoryId: string, branch?: string, force = false) => {
      const result = await repoService.triggerIndexing(repositoryId, { branch, force });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['repository', repositoryId] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
      ]);
      return result;
    },
    [queryClient],
  );

  const deleteRepository = useCallback(
    async (repositoryId: string) => {
      await repoService.deleteRepository(repositoryId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['repositories'] }),
        queryClient.invalidateQueries({ queryKey: ['conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['indexing-jobs'] }),
      ]);
    },
    [queryClient],
  );

  return {
    repositories: reposQuery.data ?? [],
    connectPublicRepository,
    triggerIndexing,
    deleteRepository,
    isLoading: reposQuery.isLoading,
    error: reposQuery.error,
    refetch: reposQuery.refetch,
  };
}

/**
 * Loads details for one repository owned by the user, polling while indexing is active.
 */
export function useRepositoryDetail(repositoryId?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const repoQuery = useQuery({
    queryKey: ['repository', repositoryId],
    queryFn: () => repoService.getRepository(repositoryId!),
    enabled: isAuthenticated && Boolean(repositoryId),
    refetchInterval: (query) => {
      const st = query.state.data?.indexingStatus;
      return st === 'queued' || st === 'indexing' ? 2000 : false;
    },
  });

  const filesQuery = useQuery({
    queryKey: ['repository-files', repositoryId, repoQuery.data?.defaultBranch],
    queryFn: () => repoService.getRepositoryFiles(repositoryId!, repoQuery.data?.defaultBranch),
    enabled: isAuthenticated && Boolean(repositoryId) && Boolean(repoQuery.data),
    staleTime: 60_000,
  });

  return {
    repository: repoQuery.data ?? null,
    isLoading: repoQuery.isLoading,
    error: repoQuery.error,
    refetch: repoQuery.refetch,
    fileTree: filesQuery.data?.tree ?? [],
    totalIndexableFiles: filesQuery.data?.totalFiles ?? 0,
    isFilesLoading: filesQuery.isLoading,
  };
}

/**
 * Loads recent background indexing jobs enriched with repository name & progress %.
 */
export function useIndexingJobs(repositories: Repository[] = []) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const query = useQuery({
    queryKey: ['indexing-jobs'],
    queryFn: () => repoService.listIndexingJobs(),
    enabled: isAuthenticated,
    refetchInterval: (q) => {
      const list = q.state.data ?? [];
      return list.some((j) => j.status === 'queued' || j.status === 'processing') ? 2000 : false;
    },
  });

  return useMemo<IndexingJob[]>(() => {
    const repoNameMap = new Map(repositories.map((r) => [r.id, r.fullName]));
    return (query.data ?? []).map((job) =>
      normalizeIndexingJob(job, repoNameMap.get(job.repositoryId)),
    );
  }, [query.data, repositories]);
}

/**
 * Loads saved conversations, optionally scoped to one repository.
 */
export function useConversations(repositoryId?: string) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const query = useQuery({
    queryKey: ['conversations', repositoryId ?? 'all'],
    queryFn: () => chatService.listConversations(repositoryId),
    enabled: isAuthenticated,
  });

  return {
    conversations: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/**
 * Loads messages inside a selected conversation.
 */
export function useMessages(conversationId?: string | null) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const query = useQuery({
    queryKey: ['conversation-messages', conversationId],
    queryFn: () => chatService.getConversation(conversationId!),
    enabled: isAuthenticated && Boolean(conversationId),
  });

  return {
    conversation: query.data?.conversation ?? null,
    messages: query.data?.messages ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
