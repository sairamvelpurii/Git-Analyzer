import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.js';
import { processIndexingJob } from '../services/indexing.service.js';
import { REPO_INDEXING_QUEUE } from '../services/queue.service.js';
import { logger } from '../utils/logger.js';

/**
 * Custom backoff schedule specified in `docs/09-BACKGROUND-JOBS.md`:
 * attempt 1 -> 1m, attempt 2 -> 5m, attempt 3 -> 15m.
 */
const BACKOFF_DELAYS_MS = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];

export function startIndexingWorker() {
  const worker = new Worker(
    REPO_INDEXING_QUEUE,
    async (job) => {
      logger.info('BullMQ indexing worker picked up job', {
        bullJobId: job.id,
        repositoryId: job.data.repositoryId,
      });
      return processIndexingJob(job.data, {
        reportProgress: (progress) => job.updateProgress(progress),
      });
    },
    {
      connection: getRedisConnectionOptions(),
      concurrency: 2,
      lockDuration: 30 * 60 * 1000,
      settings: {
        backoffStrategy: (attemptsMade) =>
          BACKOFF_DELAYS_MS[attemptsMade - 1] ?? 15 * 60 * 1000,
      },
    },
  );

  worker.on('completed', (job, result) => {
    logger.info('BullMQ indexing job completed', {
      bullJobId: job.id,
      filesProcessed: result?.filesProcessed,
      chunksCreated: result?.chunksCreated,
    });
  });

  worker.on('failed', (job, err) => {
    logger.error('BullMQ indexing job failed', {
      bullJobId: job?.id,
      error: err.message,
    });
  });

  worker.on('error', (err) => {
    logger.warn('BullMQ indexing worker Redis connection issue', {
      error: err.message,
    });
  });

  return worker;
}
