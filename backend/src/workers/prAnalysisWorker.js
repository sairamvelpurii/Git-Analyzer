import { Worker } from 'bullmq';
import { getRedisConnectionOptions } from '../config/redis.js';
import { processPrAnalysisJob } from '../services/pullRequests.service.js';
import { PR_ANALYSIS_QUEUE } from '../services/queue.service.js';
import { logger } from '../utils/logger.js';

export function startPrAnalysisWorker() {
  const worker = new Worker(
    PR_ANALYSIS_QUEUE,
    async (job) => {
      logger.info('BullMQ PR analysis worker picked up job', {
        bullJobId: job.id,
        pullRequestId: job.data.pullRequestId,
      });
      return processPrAnalysisJob(job.data);
    },
    {
      connection: getRedisConnectionOptions(),
      concurrency: 3,
      lockDuration: 10 * 60 * 1000,
    },
  );

  worker.on('completed', (job) => {
    logger.info('BullMQ PR analysis completed', { bullJobId: job.id });
  });

  worker.on('failed', (job, err) => {
    logger.error('BullMQ PR analysis failed', {
      bullJobId: job?.id,
      error: err.message,
    });
  });

  worker.on('error', (err) => {
    logger.warn('BullMQ PR worker Redis connection issue', { error: err.message });
  });

  return worker;
}
