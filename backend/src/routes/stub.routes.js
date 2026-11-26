import { Router } from 'express';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';

/**
 * Creates a clear 501 placeholder router for upcoming phases (GitHub, Repos, Chat, PRs, Webhooks)
 * so the REST namespace exists and fails loudly instead of silently returning 404.
 */
export function createNotImplementedRouter(featureName, targetPhase) {
  const router = Router();
  router.use((_req, _res, next) => {
    next(
      new ApiError(
        501,
        ERROR_CODES.NOT_IMPLEMENTED,
        `${featureName} endpoints are scheduled for ${targetPhase}.`,
      ),
    );
  });
  return router;
}
