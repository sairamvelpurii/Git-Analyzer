import { config } from '../config/config.js';
import { Repository } from '../models/Repository.js';
import { User } from '../models/User.js';
import * as githubService from '../services/github.service.js';
import { ApiError } from '../utils/apiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ERROR_CODES } from '../utils/constants.js';
import { encryptToken } from '../utils/crypto.js';

/**
 * GET /api/github/install
 * Returns the GitHub App installation URL (or redirects directly if `?redirect=true`).
 */
export const getInstallUrl = asyncHandler(async (req, res) => {
  const { redirectTo, redirect } = req.validated?.query || req.query;
  const installUrl = githubService.buildInstallUrl(req.user._id, redirectTo);

  if (redirect === 'true' || redirect === true) {
    return res.redirect(302, installUrl);
  }

  return sendSuccess(res, {
    statusCode: 200,
    data: { installUrl },
    message: 'GitHub App installation URL generated',
  });
});

/**
 * GET /api/github/callback
 * Processes GitHub's redirect after installing/updating the GitHub App.
 */
export const handleCallback = asyncHandler(async (req, res) => {
  const { code, installation_id: installationIdRaw, setup_action: setupAction, state } =
    req.validated?.query || req.query;

  const { userId, redirectTo } = githubService.consumeOAuthState(state);

  if (setupAction === 'request' || !installationIdRaw) {
    return res.redirect(
      302,
      `${config.frontendUrl}${redirectTo}?github=pending_approval`,
    );
  }

  const installationId = Number.parseInt(String(installationIdRaw), 10);
  if (Number.isNaN(installationId) || installationId <= 0) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid installation_id');
  }

  const updates = {
    installationId,
    connectedAt: new Date(),
  };

  if (code) {
    const ghProfile = await githubService.exchangeOAuthCode(String(code));
    updates.githubId = ghProfile.githubId;
    updates.githubUsername = ghProfile.githubUsername;
    updates.avatarUrl = ghProfile.avatarUrl;
    updates.githubAccessToken = encryptToken(ghProfile.accessToken);
  }

  await User.findByIdAndUpdate(userId, { $set: updates }, { runValidators: true });

  return res.redirect(302, `${config.frontendUrl}${redirectTo}?github=connected`);
});

/**
 * GET /api/github/repositories
 * Lists GitHub repositories accessible to the user's linked installation.
 */
export const listGitHubRepositories = asyncHandler(async (req, res) => {
  if (!req.user.installationId) {
    throw new ApiError(
      400,
      ERROR_CODES.GITHUB_NOT_CONNECTED,
      'GitHub App is not installed on your account yet.',
    );
  }

  const ghRepos = await githubService.listInstallationRepositories(req.user.installationId);
  const connectedDocs = await Repository.find({ userId: req.user._id }).select('githubId _id');
  const connectedMap = new Map(
    connectedDocs.map((d) => [d.githubId, d._id.toString()]),
  );

  const enriched = ghRepos.map((repo) => ({
    ...repo,
    alreadyConnected: connectedMap.has(repo.githubId),
    connectedRepoId: connectedMap.get(repo.githubId) || null,
  }));

  return sendSuccess(res, {
    statusCode: 200,
    data: { repositories: enriched },
    message: 'GitHub repositories retrieved successfully',
  });
});
