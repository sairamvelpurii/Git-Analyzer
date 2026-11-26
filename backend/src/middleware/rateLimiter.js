import rateLimit from 'express-rate-limit';
import { config } from '../config/config.js';
import { ERROR_CODES } from '../utils/constants.js';

function createRateLimitHandler(message) {
  return (_req, res) => {
    res.status(429).json({
      success: false,
      error: {
        code: ERROR_CODES.RATE_LIMITED,
        message,
        details: [],
      },
    });
  };
}

/**
 * Strict limiter for login & registration routes to slow down brute-force attempts.
 * Skipped automatically in `NODE_ENV=test` so integration tests stay deterministic.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: createRateLimitHandler(
    'Too many authentication attempts. Please wait 15 minutes and try again.',
  ),
});

/**
 * General baseline limiter for all `/api/*` endpoints.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: createRateLimitHandler(
    'Too many requests from this IP. Please slow down and try again shortly.',
  ),
});

/**
 * Dedicated rate limiter for expensive AI inference endpoints (chat & PR triggers).
 */
export const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: createRateLimitHandler(
    'Too many AI requests in one minute. Please wait a moment before sending another.',
  ),
});
