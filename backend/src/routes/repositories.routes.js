import { Router } from 'express';
import { z } from 'zod';
import * as indexingController from '../controllers/indexing.controller.js';
import * as pullRequestsController from '../controllers/pullRequests.controller.js';
import * as repoController from '../controllers/repositories.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { INDEXING_STATUSES, PR_STATES } from '../utils/constants.js';

const router = Router();

const objectIdRegex = /^[0-9a-f]{24}$/i;

const repoIdParamsSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid repository ID format'),
  }),
};

const listQuerySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(INDEXING_STATUSES).optional(),
    language: z.string().max(50).optional(),
    search: z.string().max(100).optional(),
  }),
};

const connectRepoSchema = {
  body: z
    .object({
      githubId: z.number().int().positive().optional(),
      repoUrl: z.string().trim().min(3).max(300).optional(),
      fullName: z.string().trim().min(3).max(200).optional(),
      defaultBranch: z.string().trim().min(1).max(100).optional(),
    })
    .refine((data) => Boolean(data.repoUrl || data.fullName), {
      message: 'Provide either repoUrl (https://github.com/owner/repo) or fullName (owner/repo)',
    }),
};

const filesQuerySchema = {
  params: repoIdParamsSchema.params,
  query: z.object({
    branch: z.string().trim().min(1).max(100).optional(),
  }),
};

const fileQuerySchema = {
  params: repoIdParamsSchema.params,
  query: z.object({
    path: z.string().min(1, 'Query parameter path is required').max(500),
    branch: z.string().trim().min(1).max(100).optional(),
  }),
};

const symbolsQuerySchema = {
  params: repoIdParamsSchema.params,
  query: z.object({
    q: z.string().max(200).optional().default(''),
    branch: z.string().trim().min(1).max(100).optional(),
    language: z.string().trim().min(1).max(50).optional(),
    chunkType: z.string().trim().min(1).max(40).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
  }),
};

const triggerIndexSchema = {
  params: repoIdParamsSchema.params,
  body: z.object({
    branch: z.string().trim().min(1).max(100).optional(),
    force: z.boolean().optional(),
  }),
};

const settingsUpdateSchema = {
  params: repoIdParamsSchema.params,
  body: z
    .object({
      autoPublishPrReviews: z.boolean().optional(),
      defaultBranch: z.string().trim().min(1).max(100).optional(),
    })
    .refine(
      (data) =>
        data.autoPublishPrReviews !== undefined || data.defaultBranch !== undefined,
      { message: 'Provide at least one setting field to update' },
    ),
};

const repoPrListSchema = {
  params: repoIdParamsSchema.params,
  query: z.object({
    state: z.enum(['all', ...PR_STATES]).default('all'),
    sync: z.coerce.boolean().default(false),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

// Every repository route requires a valid JWT
router.use(requireAuth);

router.get('/', validate(listQuerySchema), repoController.listRepositories);
router.post('/', validate(connectRepoSchema), repoController.connectRepository);
router.get('/:id', validate(repoIdParamsSchema), repoController.getRepository);
router.patch('/:id/settings', validate(settingsUpdateSchema), repoController.updateRepositorySettings);
router.delete('/:id', validate(repoIdParamsSchema), repoController.deleteRepository);
router.get('/:id/branches', validate(repoIdParamsSchema), repoController.getRepositoryBranches);
router.get('/:id/symbols', validate(symbolsQuerySchema), repoController.searchRepositorySymbols);
router.get('/:id/insights', validate(filesQuerySchema), repoController.getRepositoryInsights);
router.get('/:id/files', validate(filesQuerySchema), repoController.getRepositoryFiles);
router.get('/:id/file', validate(fileQuerySchema), repoController.getRepositoryFile);
router.get(
  '/:id/pull-requests',
  validate(repoPrListSchema),
  pullRequestsController.listRepoPullRequests,
);
router.post(
  '/:id/pull-requests/sync',
  validate(repoIdParamsSchema),
  pullRequestsController.syncRepoPullRequests,
);
router.post(
  '/:id/index',
  validate(triggerIndexSchema),
  indexingController.triggerRepositoryIndexing,
);
router.get(
  '/:id/index/status',
  validate(repoIdParamsSchema),
  indexingController.getRepositoryIndexingStatus,
);
router.get(
  '/:id/status',
  validate(repoIdParamsSchema),
  indexingController.getRepositoryIndexingStatus,
);

export default router;
