import app from './app.js';
import { config } from './config/config.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { closeQueues } from './services/queue.service.js';
import { logger } from './utils/logger.js';
import { startWorkersIfAvailable, stopWorkers } from './workers/index.js';

let server;

async function startServer() {
  try {
    await connectDatabase();
    await startWorkersIfAvailable();

    server = app.listen(config.port, () => {
      logger.info('Backend server listening', {
        port: config.port,
        env: config.nodeEnv,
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
  await stopWorkers();
  await closeQueues();
  await disconnectDatabase();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
