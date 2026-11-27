import * as pullRequestsService from '../services/pullRequests.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/pulls or GET /api/pull-requests
 */
export const listPullRequests = asyncHandler(async (req, res) => {
  const query = req.validated?.query || {};
  const result = await pullRequestsService.listPullRequests(req.user._id, query);

  return sendSuccess(res, {
    statusCode: 200,
    data: { pullRequests: result.pullRequests },
    pagination: result.pagination,
    message: 'Pull requests retrieved',
  });
});

/**
 * GET /api/repositories/:id/pull-requests
 */
export const listRepoPullRequests = asyncHandler(async (req, res) => {
  const query = req.validated?.query || {};
  const result = await pullRequestsService.listPullRequests(req.user._id, {
    ...query,
    repositoryId: req.params.id,
  });

  return sendSuccess(res, {
    statusCode: 200,
    data: { pullRequests: result.pullRequests },
    pagination: result.pagination,
    message: 'Repository pull requests retrieved',
  });
});

/**
 * POST /api/repositories/:id/pull-requests/sync
 */
export const syncRepoPullRequests = asyncHandler(async (req, res) => {
  const pullRequests = await pullRequestsService.syncRepositoryPullRequests(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { pullRequests },
    message: 'Pull requests synchronized from GitHub',
  });
});

/**
 * GET /api/pull-requests/:id (and /api/pulls/:id)
 */
export const getPullRequestDetail = asyncHandler(async (req, res) => {
  const result = await pullRequestsService.getPullRequestDetail(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Pull request details retrieved',
  });
});

/**
 * POST /api/pull-requests/:id/analyze (and /api/pulls/:id/analyze)
 */
export const triggerAnalyze = asyncHandler(async (req, res) => {
  const result = await pullRequestsService.triggerPullRequestAnalysis(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 202,
    data: result,
    message: 'Pull request analysis queued',
  });
});

/**
 * GET /api/pull-requests/:id/reviews
 */
export const getPullRequestReviews = asyncHandler(async (req, res) => {
  const result = await pullRequestsService.getPullRequestDetail(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { reviews: result.reviews },
    message: 'Pull request reviews retrieved',
  });
});

/**
 * POST /api/pull-requests/:id/publish (and /api/pulls/:id/publish)
 */
export const publishReview = asyncHandler(async (req, res) => {
  const review = await pullRequestsService.publishReviewToGitHub(
    req.user._id,
    req.params.id,
    { reviewId: req.body?.reviewId },
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { review },
    message: 'Pull request review published to GitHub',
  });
});
