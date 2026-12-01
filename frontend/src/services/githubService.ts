import { apiRequest } from './apiClient';
import type { ValidatedGitHubRepo } from '@/types';

export const githubService = {
  /**
   * Validates a public GitHub URL and returns its metadata (stars, language, description, branch).
   */
  async validatePublicRepo(url: string): Promise<ValidatedGitHubRepo> {
    const res = await apiRequest<ValidatedGitHubRepo>('/github/validate', {
      method: 'POST',
      body: JSON.stringify({ url }),
    });
    return res.data;
  },

  /**
   * Fetches public GitHub repository metadata using GET /api/github/repository.
   */
  async fetchPublicRepo(url: string): Promise<ValidatedGitHubRepo> {
    const encoded = encodeURIComponent(url.trim());
    const res = await apiRequest<{ repository: ValidatedGitHubRepo }>(
      `/github/repository?url=${encoded}`,
    );
    return res.data.repository;
  },
};
