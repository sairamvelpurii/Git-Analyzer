import { Router } from 'express';
import { z } from 'zod';
import * as githubController from '../controllers/github.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const installQuerySchema = {
  query: z.object({
    redirectTo: z.string().optional(),
    redirect: z.enum(['true', 'false']).optional(),
  }),
};

const callbackQuerySchema = {
  query: z.object({
    code: z.string().optional(),
    installation_id: z.string().optional(),
    setup_action: z.string().optional(),
    state: z.string().min(1, 'Missing OAuth state'),
  }),
};

router.get(
  '/install',
  requireAuth,
  validate(installQuerySchema),
  githubController.getInstallUrl,
);

router.get(
  '/callback',
  validate(callbackQuerySchema),
  githubController.handleCallback,
);

router.get('/repositories', requireAuth, githubController.listGitHubRepositories);

export default router;
