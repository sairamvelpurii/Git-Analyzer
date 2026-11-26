import mongoose from 'mongoose';
import { Router } from 'express';
import * as indexingController from '../controllers/indexing.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { sendSuccess } from '../utils/apiResponse.js';
import aiRoutes from './ai.routes.js';
import authRoutes from './auth.routes.js';
import conversationsRoutes from './conversations.routes.js';
import githubRoutes from './github.routes.js';
import pullRequestsRoutes from './pullRequests.routes.js';
import repositoriesRoutes from './repositories.routes.js';
import webhooksRoutes from './webhooks.routes.js';

const router = Router();

/**
 * GET /api/health
 * Public readiness check reporting server status and MongoDB connectivity.
 */
router.get('/health', (_req, res) => {
  const dbReadyState = mongoose.connection.readyState;
  const dbStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  return sendSuccess(res, {
    statusCode: 200,
    data: {
      status: 'ok',
      service: 'git-analyzer-backend',
      database: dbStates[dbReadyState] || 'unknown',
      uptimeSeconds: Math.round(process.uptime()),
    },
    message: 'Backend API is healthy',
  });
});

// Full feature routes (Phases 2–6)
router.use('/auth', authRoutes);
router.use('/github', githubRoutes);
router.use('/repositories', repositoriesRoutes);
router.get('/indexing-jobs', requireAuth, indexingController.listUserIndexingJobs);
router.use('/conversations', conversationsRoutes);
router.use('/ai', aiRoutes);
router.use('/pull-requests', pullRequestsRoutes);
router.use('/pulls', pullRequestsRoutes);
router.use('/webhooks', webhooksRoutes);

export default router;
