import * as aiService from '../services/ai.service.js';
import * as repositoryService from '../services/repository.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * GET /api/repositories
 */
export const listRepositories = asyncHandler(async (req, res) => {
  const query = req.validated?.query || {};
  const result = await repositoryService.listRepositories(req.user._id, query);

  return sendSuccess(res, {
    statusCode: 200,
    data: { repositories: result.repositories },
    pagination: result.pagination,
    message: 'Repositories retrieved successfully',
  });
});

/**
 * POST /api/repositories
 */
export const connectRepository = asyncHandler(async (req, res) => {
  const repository = await repositoryService.connectRepository(req.user, req.body);

  return sendSuccess(res, {
    statusCode: 201,
    data: { repository },
    message: 'Repository connected successfully',
  });
});

/**
 * GET /api/repositories/:id
 */
export const getRepository = asyncHandler(async (req, res) => {
  const repository = await repositoryService.getOwnedRepository(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { repository },
    message: 'Repository details retrieved',
  });
});

/**
 * DELETE /api/repositories/:id
 */
export const deleteRepository = asyncHandler(async (req, res) => {
  const userId = req.user._id.toString();
  const result = await repositoryService.disconnectRepository(
    req.user._id,
    req.params.id,
    (repoId) => aiService.deleteRepositoryVectors(repoId, userId),
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Repository disconnected and associated records deleted',
  });
});

/**
 * GET /api/repositories/:id/files?branch=...
 */
export const getRepositoryFiles = asyncHandler(async (req, res) => {
  const { branch } = req.validated?.query || req.query;
  const result = await repositoryService.getRepositoryFiles(
    req.user._id,
    req.params.id,
    { branch },
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Repository file tree retrieved',
  });
});

/**
 * GET /api/repositories/:id/file?path=...&branch=...
 */
export const getRepositoryFile = asyncHandler(async (req, res) => {
  const { path: filePath, branch } = req.validated?.query || req.query;
  const file = await repositoryService.getRepositoryFileContent(
    req.user._id,
    req.params.id,
    filePath,
    { branch },
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { file },
    message: 'Repository file retrieved',
  });
});

/**
 * GET /api/repositories/:id/branches
 */
export const getRepositoryBranches = asyncHandler(async (req, res) => {
  const result = await repositoryService.getRepositoryBranches(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Repository branches retrieved',
  });
});

/**
 * GET /api/repositories/:id/symbols?q=...&branch=...
 */
export const searchRepositorySymbols = asyncHandler(async (req, res) => {
  const query = req.validated?.query || req.query;
  const result = await repositoryService.searchRepositorySymbols(
    req.user._id,
    req.params.id,
    {
      query: query.q || '',
      branch: query.branch,
      language: query.language,
      chunkType: query.chunkType,
      limit: query.limit,
    },
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Repository symbols retrieved',
  });
});

/**
 * PATCH /api/repositories/:id/settings
 */
export const updateRepositorySettings = asyncHandler(async (req, res) => {
  const repository = await repositoryService.updateRepositorySettings(
    req.user._id,
    req.params.id,
    req.body,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { repository },
    message: 'Repository settings updated',
  });
});

/**
 * GET /api/repositories/:id/insights?branch=...
 */
export const getRepositoryInsights = asyncHandler(async (req, res) => {
  const { branch } = req.validated?.query || req.query;
  const insights = await repositoryService.getRepositoryInsights(
    req.user._id,
    req.params.id,
    { branch },
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: insights,
    message: 'Repository insights retrieved',
  });
});
