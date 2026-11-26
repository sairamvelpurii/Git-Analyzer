import { Router } from 'express';
import * as webhooksController from '../controllers/webhooks.controller.js';
import { verifyGitHubSignature } from '../middleware/verifyWebhook.js';

const router = Router();

// GitHub webhook authentication uses raw HMAC-SHA256 signature verification, never JWTs.
router.post('/github', verifyGitHubSignature, webhooksController.receiveGitHubWebhook);

export default router;
