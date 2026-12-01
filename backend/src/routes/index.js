import mongoose from 'mongoose';
import { Router } from 'express';
import { config } from '../config/config.js';
import * as indexingController from '../controllers/indexing.controller.js';
import { requireAuth } from '../middleware/authenticate.js';
import { getVectorStoreClient } from '../services/rag/vectorStoreClient.js';
import { sendSuccess } from '../utils/apiResponse.js';
import authRoutes from './auth.routes.js';
import chatRoutes from './chat.routes.js';
import conversationsRoutes from './conversations.routes.js';
import githubRoutes from './github.routes.js';
import repositoriesRoutes from './repositories.routes.js';

const router = Router();

router.get('/health', async (_req, res) => {
  const readyStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const mongoState = readyStates[mongoose.connection.readyState] || 'unknown';
  const vectorStore = await getVectorStoreClient().healthCheck();

  const status = mongoState === 'connected' && vectorStore.ok ? 'ok' : 'degraded';

  return sendSuccess(res, {
    statusCode: 200,
    data: {
      service: 'gitanalyzer-backend',
      status,
      database: mongoState,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: {
        mongodb: mongoState,
        vectorStore: vectorStore.mode,
        vectorStoreOk: vectorStore.ok,
        llmProvider: config.ai.llmProvider,
        embeddingProvider: config.ai.embeddingProvider,
      },
    },
    message: 'GitAnalyzer API health check passed',
  });
});

router.use('/auth', authRoutes);
router.use('/github', githubRoutes);
router.use('/repositories', repositoriesRoutes);
router.get('/indexing-jobs', requireAuth, indexingController.listUserIndexingJobs);
router.use('/conversations', conversationsRoutes);
router.use('/chat', chatRoutes);

export default router;
