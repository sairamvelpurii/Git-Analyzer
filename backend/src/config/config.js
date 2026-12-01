import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

function parseNumber(val, fallback) {
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeOrigins(rawCorsOrigin, rawFrontendUrl, devMode) {
  const entries = [
    ...String(rawCorsOrigin || '').split(','),
    String(rawFrontendUrl || ''),
  ]
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (devMode) {
    entries.push('http://localhost:5173', 'http://127.0.0.1:5173');
  }

  return [...new Set(entries)];
}

const liveAiInTest = process.env.GITANALYZER_TEST_LIVE_AI === 'true';

const defaultLlmProvider = (
  isTest && !liveAiInTest ? 'mock' : process.env.LLM_PROVIDER || 'openrouter'
).toLowerCase();

const defaultLlmModel =
  (defaultLlmProvider === 'openrouter' ? process.env.OPENROUTER_MODEL : '') ||
  process.env.LLM_MODEL ||
  (defaultLlmProvider === 'openrouter'
    ? 'openrouter/free'
    : defaultLlmProvider === 'groq'
      ? 'llama-3.1-8b-instant'
      : 'llama3.2');

const defaultEmbeddingProvider = (
  isTest && !liveAiInTest ? 'hash_fallback' : process.env.EMBEDDING_PROVIDER || 'transformers'
).toLowerCase();

const defaultQdrantUrl =
  isTest && !liveAiInTest ? ':memory:' : process.env.QDRANT_URL || 'local';

const corsOrigins = normalizeOrigins(
  process.env.CORS_ORIGIN,
  process.env.FRONTEND_URL,
  !isProduction,
);

const jwtSecret =
  process.env.JWT_SECRET ||
  (isProduction ? '' : 'gitanalyzer-dev-only-jwt-secret-change-me');

/**
 * Validates required production environment variables so Render fails fast with clear errors
 * instead of silently falling back to temporary local storage or insecure defaults.
 */
export function validateProductionConfig(env = process.env) {
  if ((env.NODE_ENV || 'development') !== 'production') {
    return;
  }

  const errors = [];

  if (!env.JWT_SECRET || String(env.JWT_SECRET).trim().length < 16) {
    errors.push('JWT_SECRET must be set to a secure random string (at least 16 characters).');
  }

  if (!env.MONGODB_URI || /127\.0\.0\.1|localhost/.test(env.MONGODB_URI)) {
    errors.push('MONGODB_URI must be set to your MongoDB Atlas connection string.');
  }

  const qdrantUrl = String(env.QDRANT_URL || '').trim();
  if (!qdrantUrl || qdrantUrl === 'local' || qdrantUrl === ':memory:' || !/^https?:\/\//i.test(qdrantUrl)) {
    errors.push(
      'QDRANT_URL must point to Qdrant Cloud (https://...) in production. Local/in-memory vector storage is unsuitable on ephemeral Render disks.',
    );
  } else if (/^https:\/\//i.test(qdrantUrl) && !String(env.QDRANT_API_KEY || '').trim()) {
    errors.push('QDRANT_API_KEY is required when connecting to Qdrant Cloud over HTTPS.');
  }

  const llmProvider = String(env.LLM_PROVIDER || 'openrouter').toLowerCase();
  if (llmProvider === 'openrouter' && !String(env.OPENROUTER_API_KEY || '').trim()) {
    errors.push('OPENROUTER_API_KEY is required in production when LLM_PROVIDER=openrouter.');
  } else if (llmProvider === 'groq' && !String(env.GROQ_API_KEY || '').trim()) {
    errors.push('GROQ_API_KEY is required in production when LLM_PROVIDER=groq.');
  }

  if (!String(env.CORS_ORIGIN || '').trim() && !String(env.FRONTEND_URL || '').trim()) {
    errors.push('CORS_ORIGIN (or FRONTEND_URL) must be set to your deployed Vercel frontend URL.');
  }

  if (errors.length > 0) {
    throw new Error(`Invalid production configuration:\n- ${errors.join('\n- ')}`);
  }
}

if (isProduction) {
  validateProductionConfig(process.env);
}

export const config = {
  nodeEnv,
  isProduction,
  isTest,
  port: parseNumber(process.env.PORT, 3001),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/gitanalyzer',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: corsOrigins[0] || 'http://localhost:5173',
  corsOrigins,
  frontendUrl:
    String(process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '') ||
    corsOrigins[0] ||
    'http://localhost:5173',
  githubPublicToken: process.env.GITHUB_PUBLIC_TOKEN || '',
  defaultLlmProvider: process.env.LLM_PROVIDER || 'openrouter',
  defaultLlmModel: process.env.OPENROUTER_MODEL || process.env.LLM_MODEL || 'openrouter/free',
  qdrant: {
    url: defaultQdrantUrl,
    apiKey: process.env.QDRANT_API_KEY || '',
    collectionName: process.env.QDRANT_COLLECTION_NAME || 'code_embeddings',
  },
  ai: {
    embeddingProvider: defaultEmbeddingProvider,
    embeddingModel: process.env.EMBEDDING_MODEL || 'Xenova/all-MiniLM-L6-v2',
    embeddingDimension: parseNumber(process.env.EMBEDDING_DIMENSION, 384),
    embeddingApiUrl: process.env.EMBEDDING_API_URL || '',
    embeddingApiKey: process.env.EMBEDDING_API_KEY || '',
    llmProvider: defaultLlmProvider,
    llmModel: defaultLlmModel,
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    openrouterBaseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    groqApiKey: process.env.GROQ_API_KEY || '',
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    llmTimeoutMs: parseNumber(process.env.LLM_TIMEOUT_MS, 60000),
    llmTemperature:
      process.env.LLM_TEMPERATURE !== undefined ? Number(process.env.LLM_TEMPERATURE) : 0.2,
    llmMaxTokens: parseNumber(process.env.LLM_MAX_TOKENS, 1400),
  },
};
