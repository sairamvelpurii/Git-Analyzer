import { apiRequest } from './apiClient';
import type { FileTreeNode, IndexingJob, Repository } from '@/types';

export interface ConnectRepoPayload {
  repoUrl: string;
  branch?: string;
}

export interface IndexingStatusPayload {
  repositoryId: string;
  indexingStatus: Repository['indexingStatus'];
  indexingError: string | null;
  lastIndexedAt: string | null;
  lastIndexedCommit: string | null;
  totalFiles: number;
  totalChunks: number;
  latestJob: IndexingJob | null;
}

export function normalizeIndexingJob(job: IndexingJob, repositoryFullName?: string): IndexingJob {
  const totalFiles = job.progress?.totalFiles ?? 0;
  const processedFiles = job.progress?.processedFiles ?? 0;

  let progressPercent = 10;
  if (job.status === 'completed') {
    progressPercent = 100;
  } else if (job.stage === 'chunking_and_embedding') {
    progressPercent = 75;
  } else if (job.stage === 'fetching_files') {
    progressPercent =
      totalFiles > 0 ? Math.min(60, Math.round((processedFiles / totalFiles) * 50) + 15) : 25;
  }

  return {
    ...job,
    repositoryFullName: job.repositoryFullName || repositoryFullName,
    progressPercent,
  };
}

export const repoService = {
  async listRepositories(): Promise<Repository[]> {
    const res = await apiRequest<{ repositories: Repository[] }>('/repositories?limit=50');
    return res.data.repositories;
  },

  async connectPublicRepository(payload: ConnectRepoPayload): Promise<Repository> {
    const res = await apiRequest<{ repository: Repository }>('/repositories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data.repository;
  },

  async getRepository(repoId: string): Promise<Repository> {
    const res = await apiRequest<{ repository: Repository }>(`/repositories/${repoId}`);
    return res.data.repository;
  },

  async deleteRepository(repoId: string): Promise<void> {
    await apiRequest(`/repositories/${repoId}`, { method: 'DELETE' });
  },

  async triggerIndexing(
    repoId: string,
    options: { branch?: string; force?: boolean } = {},
  ): Promise<{ alreadyUpToDate: boolean; alreadyInProgress: boolean; job: IndexingJob }> {
    const res = await apiRequest<{
      alreadyUpToDate: boolean;
      alreadyInProgress: boolean;
      job: IndexingJob;
    }>(`/repositories/${repoId}/index`, {
      method: 'POST',
      body: JSON.stringify(options),
    });
    return res.data;
  },

  async getIndexingStatus(repoId: string): Promise<IndexingStatusPayload> {
    const res = await apiRequest<IndexingStatusPayload>(
      `/repositories/${repoId}/index-status`,
    );
    return res.data;
  },

  async listIndexingJobs(): Promise<IndexingJob[]> {
    const res = await apiRequest<{ jobs: IndexingJob[] }>('/indexing-jobs');
    return res.data.jobs;
  },

  async getRepositoryFiles(
    repoId: string,
    branch?: string,
  ): Promise<{ branch: string; totalFiles: number; tree: FileTreeNode[] }> {
    const qs = branch ? `?branch=${encodeURIComponent(branch)}` : '';
    const res = await apiRequest<{ branch: string; totalFiles: number; tree: FileTreeNode[] }>(
      `/repositories/${repoId}/files${qs}`,
    );
    return res.data;
  },
};
