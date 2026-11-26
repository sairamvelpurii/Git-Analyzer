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
 * GET /api/repositories/:id/files
 */
export const getRepositoryFiles = asyncHandler(async (req, res) => {
  const result = await repositoryService.getRepositoryFiles(
    req.user._id,
    req.params.id,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Repository file tree retrieved',
  });
});

/**
 * GET /api/repositories/:id/file?path=...
 */
export const getRepositoryFile = asyncHandler(async (req, res) => {
  const { path: filePath } = req.validated?.query || req.query;
  const file = await repositoryService.getRepositoryFileContent(
    req.user._id,
    req.params.id,
    filePath,
  );

  return sendSuccess(res, {
    statusCode: 200,
    data: { file },
    message: 'Repository file retrieved',
  });
});
