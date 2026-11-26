import type { FileTreeNode, IndexingJob, Repository } from '@/types';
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
    githubId: number;
    fullName: string;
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

  async getFileTree(repoId: string) {
    const res = await apiRequest<{ tree: FileTreeNode[]; commitSha: string }>(
      `/repositories/${repoId}/files`,
    );
    return res.data;
  },

  async getFileContent(repoId: string, filePath: string) {
    const res = await apiRequest<{
      file: { path: string; content: string; language: string; size: number };
    }>(`/repositories/${repoId}/file?path=${encodeURIComponent(filePath)}`);
    return res.data.file;
  },

  async triggerIndexing(repoId: string, force = false) {
    const res = await apiRequest<{ job: IndexingJob }>(
      `/repositories/${repoId}/index`,
      {
        method: 'POST',
        body: JSON.stringify({ force }),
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
};
