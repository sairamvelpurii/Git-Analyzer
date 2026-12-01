import * as githubService from '../services/github.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * POST /api/github/validate
 */
export const validateRepository = asyncHandler(async (req, res) => {
  const result = await githubService.validatePublicRepository(req.body.url);
  return sendSuccess(res, {
    statusCode: 200,
    data: result,
    message: 'Public GitHub repository validated',
  });
});

/**
 * GET /api/github/repository?url=...
 */
export const fetchPublicRepository = asyncHandler(async (req, res) => {
  const result = await githubService.validatePublicRepository(req.query.url);
  return sendSuccess(res, {
    statusCode: 200,
    data: { repository: result },
    message: 'Public GitHub repository metadata retrieved',
  });
});
