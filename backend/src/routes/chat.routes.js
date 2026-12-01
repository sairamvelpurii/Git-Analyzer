import { Router } from 'express';
import { z } from 'zod';
import * as conversationsController from '../controllers/conversations.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';

const router = Router();
const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const chatBodySchema = {
  body: z
    .object({
      repositoryId: objectIdSchema.optional(),
      conversationId: objectIdSchema.optional(),
      question: z.string().trim().min(1).max(4000).optional(),
      content: z.string().trim().min(1).max(4000).optional(),
    })
    .refine((d) => Boolean(d.conversationId || d.repositoryId), {
      message: 'Either repositoryId or conversationId is required',
    })
    .refine((d) => Boolean(d.question || d.content), {
      message: 'Question text is required',
    }),
};

const conversationParamsSchema = {
  params: z.object({ conversationId: objectIdSchema }),
};

const repositoryParamsSchema = {
  params: z.object({ repositoryId: objectIdSchema }),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
};

router.use(requireAuth);

router.post('/', aiRateLimiter, validate(chatBodySchema), conversationsController.quickAiChat);
router.get(
  '/conversations/:conversationId',
  validate(conversationParamsSchema),
  conversationsController.getConversation,
);
router.delete(
  '/conversations/:conversationId',
  validate(conversationParamsSchema),
  conversationsController.deleteConversation,
);
router.get(
  '/:repositoryId',
  validate(repositoryParamsSchema),
  conversationsController.listRepositoryConversations,
);

export default router;
