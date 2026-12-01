import { Router } from 'express';
import { z } from 'zod';
import * as conversationsController from '../controllers/conversations.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { aiRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';

const router = Router();
const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const listSchema = {
  query: z.object({
    repositoryId: objectIdSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
};

const createSchema = {
  body: z.object({
    repositoryId: objectIdSchema,
    title: z.string().trim().min(1).max(160).optional(),
  }),
};

const idParamsSchema = {
  params: z.object({ id: objectIdSchema }),
};

const messageSchema = {
  params: idParamsSchema.params,
  body: z
    .object({
      content: z.string().trim().min(1).max(4000).optional(),
      question: z.string().trim().min(1).max(4000).optional(),
    })
    .refine((d) => Boolean(d.content || d.question), {
      message: 'Question content is required',
    }),
};

router.use(requireAuth);

router.get('/', validate(listSchema), conversationsController.listConversations);
router.post('/', validate(createSchema), conversationsController.createConversation);
router.get('/:id', validate(idParamsSchema), conversationsController.getConversation);
router.delete('/:id', validate(idParamsSchema), conversationsController.deleteConversation);
router.post('/:id/messages', aiRateLimiter, validate(messageSchema), conversationsController.postMessage);
router.post(
  '/:id/messages/stream',
  aiRateLimiter,
  validate(messageSchema),
  conversationsController.streamMessage,
);

export default router;
