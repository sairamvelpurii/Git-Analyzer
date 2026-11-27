import * as indexingService from '../services/indexing.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/repositories/:id/index
 */
export const triggerRepositoryIndexing = asyncHandler(async (req, res) => {
  const body = req.validated?.body || req.body || {};
  const result = await indexingService.triggerIndexing(req.user._id, req.params.id, {
    branch: body.branch,
    force: Boolean(body.force),
  });

  return sendSuccess(res, {
    statusCode: 202,
    data: {
      alreadyUpToDate: result.alreadyUpToDate,
      alreadyInProgress: Boolean(result.alreadyInProgress),
      job: result.job,
    },
    message: result.alreadyUpToDate
      ? 'Repository is already indexed at the latest commit'
      : result.alreadyInProgress
        ? 'Repository indexing is already in progress'
        : 'Repository indexing job queued',
  });
});

/**
 * GET /api/repositories/:id/index/status (and alias GET /api/repositories/:id/status)
 */
export const getRepositoryIndexingStatus = asyncHandler(async (req, res) => {
  const statusPayload = await indexingService.getIndexingStatus(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: statusPayload,
    message: 'Repository indexing status retrieved',
  });
});

/**
 * GET /api/indexing-jobs
 */
export const listUserIndexingJobs = asyncHandler(async (req, res) => {
  const jobs = await indexingService.listUserIndexingJobs(req.user._id);

  return sendSuccess(res, {
    statusCode: 200,
    data: { jobs },
    message: 'Indexing jobs retrieved',
  });
});
