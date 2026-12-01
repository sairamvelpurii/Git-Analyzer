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
  const result = await repositoryService.disconnectRepository(req.user._id, req.params.id);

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
