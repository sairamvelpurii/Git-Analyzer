import { fileURLToPath } from 'node:url';
import { config } from '../config/config.js';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { pingRedis } from '../config/redis.js';
import { logger } from '../utils/logger.js';
import { startIndexingWorker } from './indexingWorker.js';
import { startPrAnalysisWorker } from './prAnalysisWorker.js';

/**
 * BullMQ Worker Bootstrap (`src/workers/index.js`)
 *
 * Can run co-located with Express (`startWorkersIfAvailable()`) OR as a dedicated
 * standalone worker process (`node src/workers/index.js`) in production.
 */

const activeWorkers = [];

export async function startWorkersIfAvailable() {
  if (config.isTest) return [];
  const redisUp = await pingRedis();
  if (!redisUp) {
    logger.info(
      'Redis not detected on startup; BullMQ workers deferred (dev fallback remains active)',
    );
    return [];
  }

  if (activeWorkers.length === 0) {
    activeWorkers.push(startIndexingWorker(), startPrAnalysisWorker());
    logger.info('BullMQ background workers started', {
      workers: activeWorkers.length,
    });
  }
  return activeWorkers;
}

export async function stopWorkers() {
  if (activeWorkers.length === 0) return;
  await Promise.all(activeWorkers.map((worker) => worker.close().catch(() => {})));
  activeWorkers.length = 0;
}

// Allow standalone worker process execution: `node src/workers/index.js`
const isEntrypoint = process.argv[1] === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  (async () => {
    await connectDatabase();
    const workers = await startWorkersIfAvailable();
    if (workers.length === 0) {
      logger.error('Standalone worker process exiting because Redis is unreachable');
      process.exit(1);
    }

    const handleSignal = async (signal) => {
      logger.info(`Worker process received ${signal}, shutting down...`);
      await stopWorkers();
      await disconnectDatabase();
      process.exit(0);
    };
    process.on('SIGINT', () => handleSignal('SIGINT'));
    process.on('SIGTERM', () => handleSignal('SIGTERM'));
  })();
}
