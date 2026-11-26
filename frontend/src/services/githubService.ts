import { apiRequest } from './apiClient';

export interface GitHubRepoItem {
  githubId: number;
  name: string;
  owner: string;
  fullName: string;
  description: string;
  defaultBranch: string;
  language: string | null;
  isPrivate: boolean;
  installationId: number;
  htmlUrl: string;
  alreadyConnected: boolean;
  connectedRepoId: string | null;
}

/**
 * GitHub Integration API Service (`/api/github/*`)
 */
export const githubService = {
  async getInstallUrl(redirectTo = '/app/repos') {
    const res = await apiRequest<{ installUrl: string }>(
      `/github/install?redirectTo=${encodeURIComponent(redirectTo)}`,
    );
    return res.data.installUrl;
  },

  async listAccessibleRepositories() {
    const res = await apiRequest<{ repositories: GitHubRepoItem[] }>(
      '/github/repositories',
    );
    return res.data.repositories;
  },
};
