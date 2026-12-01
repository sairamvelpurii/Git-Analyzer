import { Router } from 'express';
import { z } from 'zod';
import * as indexingController from '../controllers/indexing.controller.js';
import * as repositoriesController from '../controllers/repositories.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import { INDEXING_STATUSES } from '../utils/constants.js';

const router = Router();
const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid resource ID format');

const repoIdParamsSchema = {
  params: z.object({ id: objectIdSchema }),
};

const listReposSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z.enum(INDEXING_STATUSES).optional(),
    search: z.string().trim().max(100).optional(),
  }),
};

const connectRepoSchema = {
  body: z
    .object({
      repoUrl: z.string().trim().max(300).optional(),
      owner: z.string().trim().max(100).optional(),
      name: z.string().trim().max(100).optional(),
      branch: z.string().trim().max(120).optional(),
    })
    .refine((data) => Boolean(data.repoUrl || (data.owner && data.name)), {
      message: 'Provide a public GitHub URL (repoUrl) or owner and name',
    }),
};

const filesQuerySchema = {
  params: repoIdParamsSchema.params,
  query: z.object({ branch: z.string().trim().max(120).optional() }),
};

const fileContentQuerySchema = {
  params: repoIdParamsSchema.params,
  query: z.object({
    path: z.string().trim().min(1, 'File path query parameter is required').max(500),
    branch: z.string().trim().max(120).optional(),
  }),
};

const triggerIndexSchema = {
  params: repoIdParamsSchema.params,
  body: z
    .object({
      branch: z.string().trim().max(120).optional(),
      force: z.boolean().optional(),
    })
    .optional(),
};

const updateSettingsSchema = {
  params: repoIdParamsSchema.params,
  body: z
    .object({
      defaultBranch: z.string().trim().min(1).max(120).optional(),
    })
    .refine((data) => data.defaultBranch !== undefined, {
      message: 'Provide defaultBranch to update',
    }),
};

router.use(requireAuth);

router.get('/', validate(listReposSchema), repositoriesController.listRepositories);
router.post('/', validate(connectRepoSchema), repositoriesController.connectRepository);
router.get('/:id', validate(repoIdParamsSchema), repositoriesController.getRepository);
router.delete('/:id', validate(repoIdParamsSchema), repositoriesController.deleteRepository);
router.patch('/:id/settings', validate(updateSettingsSchema), repositoriesController.updateRepositorySettings);

router.post('/:id/index', aiRateLimiter, validate(triggerIndexSchema), indexingController.triggerRepositoryIndexing);
router.get('/:id/index/status', validate(repoIdParamsSchema), indexingController.getRepositoryIndexingStatus);
router.get('/:id/index-status', validate(repoIdParamsSchema), indexingController.getRepositoryIndexingStatus);
router.get('/:id/status', validate(repoIdParamsSchema), indexingController.getRepositoryIndexingStatus);

router.get('/:id/files', validate(filesQuerySchema), repositoriesController.getRepositoryFiles);
router.get('/:id/file', validate(fileContentQuerySchema), repositoriesController.getRepositoryFile);

export default router;
