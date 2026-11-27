import { Router } from 'express';
import { z } from 'zod';
import * as conversationsController from '../controllers/conversations.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';

const router = Router();
const objectIdRegex = /^[0-9a-f]{24}$/i;

const chatSchema = {
  body: z.object({
    repositoryId: z.string().regex(objectIdRegex, 'Invalid repositoryId'),
    conversationId: z.string().regex(objectIdRegex, 'Invalid conversationId').optional(),
    message: z.string().trim().min(1, 'Question cannot be empty').max(2000),
    topK: z.coerce.number().int().min(1).max(20).default(6),
    branch: z.string().trim().min(1).max(100).optional(),
  }),
};

router.use(requireAuth);

router.post('/chat', aiRateLimiter, validate(chatSchema), conversationsController.quickAiChat);

export default router;
