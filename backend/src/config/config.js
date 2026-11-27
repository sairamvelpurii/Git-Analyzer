import dotenv from 'dotenv';

// Load variables from `.env` into `process.env` before reading them below.
dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

const jwtSecret =
  process.env.JWT_SECRET ||
  (isProduction ? '' : 'dev-only-jwt-secret-change-me-before-production-32chars');

const tokenEncryptionKey =
  process.env.TOKEN_ENCRYPTION_KEY ||
  (isProduction
    ? ''
    : '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');

// Fail fast in production if critical secrets are missing or too short.
if (isProduction && jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
}
if (isProduction && !/^[0-9a-f]{64}$/i.test(tokenEncryptionKey)) {
  throw new Error(
    'TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes) in production.',
  );
}

/**
 * Centralized Runtime Configuration
 *
 * All modules import settings from here instead of reading `process.env` directly.
 * Making the object frozen prevents accidental mutation at runtime.
 */
const corsOriginRaw = process.env.CORS_ORIGIN || 'http://localhost:5173';
const corsOrigins = corsOriginRaw
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const config = Object.freeze({
  nodeEnv,
  isProduction,
  isTest: nodeEnv === 'test',
  port: Number.parseInt(process.env.PORT || '3001', 10),
  corsOrigin: corsOrigins[0] || 'http://localhost:5173',
  corsOrigins,
  frontendUrl: process.env.FRONTEND_URL || corsOrigins[0] || 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/git-analyzer',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  tokenEncryptionKey,
  logLevel: process.env.LOG_LEVEL || 'info',
  github: Object.freeze({
    appId: process.env.GITHUB_APP_ID || '',
    appSlug: process.env.GITHUB_APP_SLUG || '',
    clientId: process.env.GITHUB_CLIENT_ID || '',
    clientSecret: process.env.GITHUB_CLIENT_SECRET || '',
    webhookSecret: process.env.GITHUB_WEBHOOK_SECRET || '',
    callbackUrl:
      process.env.GITHUB_CALLBACK_URL || 'http://localhost:3001/api/github/callback',
    privateKeyPath: process.env.GITHUB_PRIVATE_KEY_PATH || '',
    privateKey: process.env.GITHUB_PRIVATE_KEY || '',
  }),
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  allowInProcessQueueFallback: process.env.ALLOW_IN_PROCESS_QUEUE_FALLBACK === 'true',
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
  aiInternalSecret: process.env.AI_INTERNAL_SECRET || '',
  defaultLlmProvider: process.env.DEFAULT_LLM_PROVIDER || '',
  defaultLlmModel: process.env.DEFAULT_LLM_MODEL || '',
});
