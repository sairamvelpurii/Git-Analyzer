import { Router } from 'express';
import { z } from 'zod';
import * as conversationsController from '../controllers/conversations.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';

const router = Router();
const objectIdRegex = /^[0-9a-f]{24}$/i;

const idParamSchema = {
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid conversation ID format'),
  }),
};

const listSchema = {
  query: z.object({
    repositoryId: z.string().regex(objectIdRegex, 'Invalid repositoryId').optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

const createSchema = {
  body: z.object({
    repositoryId: z.string().regex(objectIdRegex, 'Invalid repositoryId'),
    title: z.string().trim().min(1).max(160).optional(),
  }),
};

const messageSchema = {
  params: idParamSchema.params,
  body: z.object({
    content: z.string().trim().min(1, 'Question cannot be empty').max(2000),
    topK: z.coerce.number().int().min(1).max(20).default(6),
    branch: z.string().trim().min(1).max(100).optional(),
  }),
};

router.use(requireAuth);

router.get('/', validate(listSchema), conversationsController.listConversations);
router.post('/', validate(createSchema), conversationsController.createConversation);
router.get('/:id', validate(idParamSchema), conversationsController.getConversation);
router.delete('/:id', validate(idParamSchema), conversationsController.deleteConversation);
router.post(
  '/:id/messages',
  aiRateLimiter,
  validate(messageSchema),
  conversationsController.postMessage,
);
router.post(
  '/:id/messages/stream',
  aiRateLimiter,
  validate(messageSchema),
  conversationsController.streamMessage,
);

export default router;
