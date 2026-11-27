import { Router } from 'express';
import { z } from 'zod';
import * as pullRequestsController from '../controllers/pullRequests.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { PR_STATES } from '../utils/constants.js';

const router = Router();
const objectIdRegex = /^[0-9a-f]{24}$/i;

const idParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid pull request ID format'),
  }),
};

const publishReviewSchema = {
  params: idParamSchema.params,
  body: z
    .object({
      reviewId: z.string().regex(objectIdRegex, 'Invalid review ID format').optional(),
    })
    .optional(),
};

const listSchema = {
  query: z.object({
    repositoryId: z.string().regex(objectIdRegex, 'Invalid repositoryId').optional(),
    state: z.enum(['all', ...PR_STATES]).default('all'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

router.use(requireAuth);

router.get('/', validate(listSchema), pullRequestsController.listPullRequests);
router.get('/:id', validate(idParamSchema), pullRequestsController.getPullRequestDetail);
router.get('/:id/reviews', validate(idParamSchema), pullRequestsController.getPullRequestReviews);
router.post(
  '/:id/analyze',
  aiRateLimiter,
  validate(idParamSchema),
  pullRequestsController.triggerAnalyze,
);
router.post(
  '/:id/publish',
  validate(publishReviewSchema),
  pullRequestsController.publishReview,
);

export default router;
