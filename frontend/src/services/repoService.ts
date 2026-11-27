import type {
  CodeSymbol,
  FileTreeNode,
  IndexingJob,
  Repository,
  RepositoryBranchesResponse,
  RepositoryInsights,
} from '@/types';
import { apiRequest } from './apiClient';

/**
 * Connected Repositories API Service (`/api/repositories/*`)
 */
export const repoService = {
  async listRepositories() {
    const res = await apiRequest<{ repositories: Repository[] }>('/repositories');
    return res.data.repositories;
  },

  async getRepository(repoId: string) {
    const res = await apiRequest<{ repository: Repository }>(`/repositories/${repoId}`);
    return res.data.repository;
  },

  async connectRepository(payload: {
    githubId?: number;
    repoUrl?: string;
    fullName?: string;
    defaultBranch?: string;
  }) {
    const res = await apiRequest<{ repository: Repository }>('/repositories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data.repository;
  },

  async disconnectRepository(repoId: string) {
    await apiRequest(`/repositories/${repoId}`, { method: 'DELETE' });
  },

  async getBranches(repoId: string) {
    const res = await apiRequest<RepositoryBranchesResponse>(
      `/repositories/${repoId}/branches`,
    );
    return res.data;
  },

  async searchSymbols(
    repoId: string,
    params: { query?: string; branch?: string; language?: string; limit?: number } = {},
  ) {
    const qs = new URLSearchParams();
    if (params.query) qs.set('q', params.query);
    if (params.branch) qs.set('branch', params.branch);
    if (params.language) qs.set('language', params.language);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    const res = await apiRequest<{
      repositoryId: string;
      query: string;
      total: number;
      symbols: CodeSymbol[];
    }>(`/repositories/${repoId}/symbols${suffix}`);
    return res.data;
  },

  async getFileTree(repoId: string, branch?: string) {
    const suffix = branch ? `?branch=${encodeURIComponent(branch)}` : '';
    const res = await apiRequest<{ tree: FileTreeNode[]; commitSha: string }>(
      `/repositories/${repoId}/files${suffix}`,
    );
    return res.data;
  },

  async getFileContent(repoId: string, filePath: string, branch?: string) {
    const qs = new URLSearchParams({ path: filePath });
    if (branch) qs.set('branch', branch);
    const res = await apiRequest<{
      file: { path: string; content: string; language: string; size: number };
    }>(`/repositories/${repoId}/file?${qs.toString()}`);
    return res.data.file;
  },

  async triggerIndexing(
    repoId: string,
    options: boolean | { branch?: string; force?: boolean } = false,
  ) {
    const payload =
      typeof options === 'boolean'
        ? { force: options }
        : {
            force: options.force ?? true,
            ...(options.branch ? { branch: options.branch } : {}),
          };
    const res = await apiRequest<{ job: IndexingJob }>(
      `/repositories/${repoId}/index`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
    return res.data.job;
  },

  async getIndexingStatus(repoId: string) {
    const res = await apiRequest<{
      repositoryId: string;
      indexingStatus: Repository['indexingStatus'];
      job: IndexingJob | null;
    }>(`/repositories/${repoId}/index/status`);
    return res.data;
  },

  async updateSettings(
    repoId: string,
    payload: { autoPublishPrReviews?: boolean; defaultBranch?: string },
  ) {
    const res = await apiRequest<{ repository: Repository }>(
      `/repositories/${repoId}/settings`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    );
    return res.data.repository;
  },

  async getInsights(repoId: string, branch?: string) {
    const suffix = branch ? `?branch=${encodeURIComponent(branch)}` : '';
    const res = await apiRequest<RepositoryInsights>(
      `/repositories/${repoId}/insights${suffix}`,
    );
    return res.data;
  },
};
