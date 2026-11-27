import type { PullRequest, Review } from '@/types';
import { apiRequest } from './apiClient';

/**
 * Pull Requests & AI Reviews API Service (`/api/pulls/*`, `/api/repositories/:id/pull-requests`)
 */
export const prService = {
  async listPullRequests(repositoryId?: string) {
    const path = repositoryId
      ? `/repositories/${repositoryId}/pull-requests`
      : '/pulls';
    const res = await apiRequest<{ pullRequests: PullRequest[] }>(path);
    return res.data.pullRequests;
  },

  async syncRepositoryPullRequests(repoId: string) {
    const res = await apiRequest<{ pullRequests: PullRequest[] }>(
      `/repositories/${repoId}/pull-requests/sync`,
      { method: 'POST' },
    );
    return res.data.pullRequests;
  },

  async getPullRequestDetail(pullRequestId: string) {
    const res = await apiRequest<{
      pullRequest: PullRequest;
      reviews: Review[];
    }>(`/pulls/${pullRequestId}`);
    return res.data;
  },

  async triggerAnalyze(pullRequestId: string) {
    const res = await apiRequest<{ pullRequest: PullRequest; queued: boolean }>(
      `/pulls/${pullRequestId}/analyze`,
      { method: 'POST' },
    );
    return res.data;
  },

  async publishReview(pullRequestId: string, reviewId?: string) {
    const res = await apiRequest<{ review: Review }>(
      `/pulls/${pullRequestId}/publish`,
      {
        method: 'POST',
        body: JSON.stringify(reviewId ? { reviewId } : {}),
      },
    );
    return res.data.review;
  },
};
