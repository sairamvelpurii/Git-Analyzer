import IORedis from 'ioredis';
import { config } from './config.js';

/**
 * Redis Connection Helpers for BullMQ Queues & Workers
 *
 * BullMQ requires `maxRetriesPerRequest: null` on worker/queue connections so
 * blocking commands (like `BZPOPMIN`) do not fail after fixed retry counts.
 */

/**
 * Parses `config.redisUrl` into an ioredis/BullMQ connection options object.
 */
export function getRedisConnectionOptions(overrides = {}) {
  const parsed = new URL(config.redisUrl);
  const options = {
    host: parsed.hostname || '127.0.0.1',
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    ...overrides,
  };

  if (parsed.username) {
    options.username = decodeURIComponent(parsed.username);
  }
  if (parsed.password) {
    options.password = decodeURIComponent(parsed.password);
  }
  if (parsed.protocol === 'rediss:') {
    options.tls = {};
  }

  return options;
}

/**
 * Performs a fast non-blocking Redis PING check (max ~400ms timeout).
 * Returns `true` if Redis responds with PONG, `false` otherwise.
 */
export async function pingRedis(timeoutMs = 400) {
  const client = new IORedis({
    ...getRedisConnectionOptions(),
    maxRetriesPerRequest: 1,
    connectTimeout: timeoutMs,
    lazyConnect: true,
    retryStrategy: () => null,
  });

  // Prevent unhandled `'error'` crashes when Redis is down locally
  client.on('error', () => {});

  try {
    await Promise.race([
      (async () => {
        await client.connect();
        await client.ping();
      })(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Redis ping timeout')), timeoutMs),
      ),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    client.disconnect();
  }
}
