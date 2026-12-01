import { Router } from 'express';
import { z } from 'zod';
import * as githubController from '../controllers/github.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';

const router = Router();

const validateRepoSchema = {
  body: z.object({
    url: z.string().trim().min(1, 'GitHub repository URL is required').max(300),
  }),
};

const fetchRepoQuerySchema = {
  query: z.object({
    url: z.string().trim().min(1, 'GitHub repository URL query parameter is required').max(300),
  }),
};

router.post('/validate', requireAuth, validate(validateRepoSchema), githubController.validateRepository);
router.get(
  '/repository',
  requireAuth,
  validate(fetchRepoQuerySchema),
  githubController.fetchPublicRepository,
);

export default router;
