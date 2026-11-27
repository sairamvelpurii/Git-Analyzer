import { Queue } from 'bullmq';
import { config } from '../config/config.js';
import { getRedisConnectionOptions, pingRedis } from '../config/redis.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { logger } from '../utils/logger.js';

/**
 * BullMQ Job Producer Service
 *
 * Decouples fast HTTP endpoints (`202 Accepted`) from heavy background tasks
 * (`repo-indexing` and `pr-analysis`). Queues are initialized lazily and only
 * open Redis sockets when jobs are dispatched or explicitly closed at shutdown.
 */

export const REPO_INDEXING_QUEUE = 'repo-indexing';
export const PR_ANALYSIS_QUEUE = 'pr-analysis';

const queues = new Map();

function getOrCreateQueue(name) {
  if (queues.has(name)) {
    return queues.get(name);
  }

  const queue = new Queue(name, {
    connection: getRedisConnectionOptions(),
  });
  queue.on('error', (err) => {
    logger.warn(`BullMQ queue [${name}] Redis error`, { error: err.message });
  });

  queues.set(name, queue);
  return queue;
}

/**
 * Enqueues a `repo-indexing` job in BullMQ.
 * In `development` mode only, falls back cleanly to an in-process async runner if
 * no Redis server is running locally so developers can test without Redis/Docker.
 */
export async function enqueueRepoIndexing(payload, devFallbackRunner) {
  const redisUp = await pingRedis();
  if (!redisUp) {
    if (
      (config.nodeEnv === 'development' || config.allowInProcessQueueFallback) &&
      typeof devFallbackRunner === 'function'
    ) {
      logger.warn(
        'Redis unavailable — running repo indexing job in local in-process fallback',
        { indexingJobId: payload.indexingJobId },
      );
      const fallbackJobId = `dev-local-${payload.indexingJobId}`;
      setImmediate(() => {
        devFallbackRunner(payload).catch((err) =>
          logger.error('In-process indexing fallback failed', { error: err.message }),
        );
      });
      return { bullJobId: fallbackJobId, mode: 'in_process_dev' };
    }

    throw new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      'Redis job queue is unavailable. Start Redis or Docker Compose to process indexing jobs.',
    );
  }

  const queue = getOrCreateQueue(REPO_INDEXING_QUEUE);
  const job = await queue.add('index-repository', payload, {
    jobId: `repo-index-${payload.repositoryId}-${Date.now()}`,
    attempts: 3,
    backoff: {
      type: 'indexingBackoff',
      delay: 60000,
    },
    removeOnComplete: 50,
    removeOnFail: 100,
  });

  return { bullJobId: job.id, mode: 'bullmq' };
}

/**
 * Enqueues a `pr-analysis` job in BullMQ (with local dev fallback when Redis is off).
 */
export async function enqueuePrAnalysis(payload, devFallbackRunner) {
  const redisUp = await pingRedis();
  if (!redisUp) {
    if (
      (config.nodeEnv === 'development' || config.allowInProcessQueueFallback) &&
      typeof devFallbackRunner === 'function'
    ) {
      logger.warn(
        'Redis unavailable — running PR analysis job in local in-process fallback',
        { pullRequestId: payload.pullRequestId },
      );
      const fallbackJobId = `dev-pr-${payload.pullRequestId}`;
      setImmediate(() => {
        devFallbackRunner(payload).catch((err) =>
          logger.error('In-process PR analysis fallback failed', { error: err.message }),
        );
      });
      return { bullJobId: fallbackJobId, mode: 'in_process_dev' };
    }

    throw new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      'Redis job queue is unavailable. Start Redis or Docker Compose to analyze Pull Requests.',
    );
  }

  const queue = getOrCreateQueue(PR_ANALYSIS_QUEUE);
  const job = await queue.add('analyze-pull-request', payload, {
    jobId: `pr-analysis-${payload.pullRequestId}-${Date.now()}`,
    attempts: 2,
    backoff: {
      type: 'exponential',
      delay: 30000,
    },
    removeOnComplete: 50,
    removeOnFail: 100,
  });

  return { bullJobId: job.id, mode: 'bullmq' };
}

/**
 * Closes all open BullMQ Queue producers cleanly on server shutdown.
 */
export async function closeQueues() {
  const closing = [...queues.values()].map((q) => q.close().catch(() => {}));
  await Promise.all(closing);
  queues.clear();
}
