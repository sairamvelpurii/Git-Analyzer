/**
 * Shared Domain Enums & Error Codes
 *
 * Keeping status values in one constants file ensures Mongoose models,
 * Zod validators, controllers, and BullMQ workers stay strictly aligned.
 */

export const USER_ROLES = ['user', 'admin'];

export const INDEXING_STATUSES = [
  'pending',
  'queued',
  'indexing',
  'completed',
  'failed',
  'stale',
];

export const JOB_STATUSES = ['queued', 'processing', 'completed', 'failed'];

export const JOB_STAGES = [
  'queued',
  'fetching_files',
  'chunking_and_embedding',
  'completed',
  'failed',
];

export const PR_STATES = ['open', 'closed', 'merged'];

export const ANALYSIS_STATUSES = ['pending', 'analyzing', 'completed', 'failed'];

export const SEVERITY_LEVELS = ['critical', 'high', 'medium', 'low'];

export const RISK_LEVELS = ['low', 'medium', 'high', 'critical'];

export const FINDING_CATEGORIES = [
  'security',
  'bug',
  'performance',
  'maintainability',
  'testing',
  'style',
];

export const LLM_PROVIDERS = ['ollama', 'groq', 'openrouter'];

export const ERROR_CODES = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_ID: 'INVALID_ID',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',
  RATE_LIMITED: 'RATE_LIMITED',
  GITHUB_NOT_CONFIGURED: 'GITHUB_NOT_CONFIGURED',
  GITHUB_NOT_CONNECTED: 'GITHUB_NOT_CONNECTED',
  GITHUB_API_ERROR: 'GITHUB_API_ERROR',
  INVALID_OAUTH_STATE: 'INVALID_OAUTH_STATE',
  EXTERNAL_SERVICE_ERROR: 'EXTERNAL_SERVICE_ERROR',
  AI_SERVICE_TIMEOUT: 'AI_SERVICE_TIMEOUT',
  REPOSITORY_NOT_INDEXED: 'REPOSITORY_NOT_INDEXED',
  NOT_IMPLEMENTED: 'NOT_IMPLEMENTED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
});
