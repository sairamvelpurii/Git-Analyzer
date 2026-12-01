import app from './app.js';
import { config } from './config/config.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { logger } from './utils/logger.js';

let server;

async function startServer() {
  try {
    await connectDatabase();

    server = app.listen(config.port, '0.0.0.0', () => {
      logger.info('GitAnalyzer backend server listening', {
        host: '0.0.0.0',
        port: config.port,
        env: config.nodeEnv,
        vectorStore: config.qdrant.url === 'local' ? 'local' : 'qdrant',
        llmProvider: config.ai.llmProvider,
      });
    });
  } catch (err) {
    logger.error('Failed to start backend server', { message: err.message });
    process.exit(1);
  }
}

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully...`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
