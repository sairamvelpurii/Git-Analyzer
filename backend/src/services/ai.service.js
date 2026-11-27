import axios from 'axios';
import { config } from '../config/config.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { logger } from '../utils/logger.js';

/**
 * Internal Python FastAPI AI Service Client
 *
 * Acts as the single proxy between Express/BullMQ and `ai-service/`.
 * Translates Axios network/timeout errors into standardized `ApiError` objects.
 */

function buildClient(timeoutMs = 120000) {
  const headers = { 'Content-Type': 'application/json' };
  if (config.aiInternalSecret) {
    headers['X-Internal-Secret'] = config.aiInternalSecret;
  }

  return axios.create({
    baseURL: config.aiServiceUrl,
    timeout: timeoutMs,
    headers,
  });
}

function handleAiServiceError(err, fallbackMessage) {
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    throw new ApiError(
      504,
      ERROR_CODES.AI_SERVICE_TIMEOUT,
      'The AI service timed out while processing your request. Please try again.',
    );
  }

  const upstreamDetail = err.response?.data?.detail || err.message;
  throw new ApiError(
    502,
    ERROR_CODES.EXTERNAL_SERVICE_ERROR,
    `${fallbackMessage}: ${upstreamDetail}`,
  );
}

/**
 * Checks Python AI service readiness (`GET /api/v1/health`).
 */
export async function checkAiHealth() {
  try {
    const client = buildClient(3000);
    const { data } = await client.get('/api/v1/health');
    return data;
  } catch (err) {
    logger.warn('AI service health probe failed', { error: err.message });
    return { status: 'unreachable', qdrant_connected: false };
  }
}

/**
 * Sends repository files to `POST /api/v1/index` for chunking, embedding, and Qdrant upsert.
 */
export async function indexRepositoryFiles({
  repositoryId,
  userId,
  commitSha,
  branch,
  files,
}) {
  try {
    const client = buildClient(180000);
    const { data } = await client.post('/api/v1/index', {
      repository_id: repositoryId.toString(),
      user_id: userId.toString(),
      commit_sha: commitSha,
      branch,
      files,
    });
    return {
      repositoryId: data.repository_id,
      filesProcessed: data.files_processed,
      chunksCreated: data.chunks_created,
      collection: data.collection,
    };
  } catch (err) {
    handleAiServiceError(err, 'Failed to index repository code vectors');
  }
}

/**
 * Incrementally re-indexes modified/added files and removes deleted paths from Qdrant.
 */
export async function incrementalIndexRepository({
  repositoryId,
  userId,
  commitSha,
  branch,
  modifiedFiles = [],
  removedPaths = [],
}) {
  try {
    const client = buildClient(120000);
    const { data } = await client.post('/api/v1/index/incremental', {
      repository_id: repositoryId.toString(),
      user_id: userId.toString(),
      commit_sha: commitSha,
      branch,
      modified_files: modifiedFiles,
      removed_paths: removedPaths,
    });
    return {
      repositoryId: data.repository_id,
      filesUpdated: data.files_updated,
      filesRemoved: data.files_removed,
      chunksUpserted: data.chunks_upserted,
      totalChunks: data.total_chunks,
    };
  } catch (err) {
    handleAiServiceError(err, 'Failed to incrementally update repository code vectors');
  }
}

/**
 * Deletes Qdrant vectors scoped to `(repositoryId, userId)` (or one branch if given).
 * Logs a warning rather than blocking repository deletion if the AI service is offline.
 */
export async function deleteRepositoryVectors(repositoryId, userId, branch = null) {
  try {
    const client = buildClient(10000);
    await client.delete(`/api/v1/index/${encodeURIComponent(repositoryId.toString())}`, {
      params: {
        user_id: userId.toString(),
        ...(branch ? { branch } : {}),
      },
    });
    return true;
  } catch (err) {
    logger.warn('Could not purge Qdrant vectors during repository disconnect', {
      repositoryId: repositoryId.toString(),
      error: err.message,
    });
    return false;
  }
}

/**
 * Queries AST/brace-extracted symbols stored in Qdrant (`GET /api/v1/symbols`).
 */
export async function searchSymbols({
  repositoryId,
  userId,
  query = '',
  branch = null,
  language = null,
  chunkType = null,
  limit = 50,
}) {
  try {
    const client = buildClient(15000);
    const { data } = await client.get('/api/v1/symbols', {
      params: {
        repository_id: repositoryId.toString(),
        user_id: userId.toString(),
        q: query,
        ...(branch ? { branch } : {}),
        ...(language ? { language } : {}),
        ...(chunkType ? { chunk_type: chunkType } : {}),
        limit,
      },
    });
    return {
      repositoryId: data.repository_id,
      query: data.query,
      total: data.total,
      symbols: (data.symbols || []).map((s) => ({
        filePath: s.file_path,
        symbolName: s.symbol_name,
        chunkType: s.chunk_type,
        language: s.language,
        startLine: s.start_line,
        endLine: s.end_line,
        branch: s.branch,
      })),
    };
  } catch (err) {
    handleAiServiceError(err, 'Failed to search repository symbols');
  }
}

/**
 * Fetches structural codebase metrics (`GET /api/v1/index/:repositoryId/insights`).
 */
export async function getRepositoryInsights({
  repositoryId,
  userId,
  branch = null,
}) {
  try {
    const client = buildClient(15000);
    const { data } = await client.get(
      `/api/v1/index/${encodeURIComponent(repositoryId.toString())}/insights`,
      {
        params: {
          user_id: userId.toString(),
          ...(branch ? { branch } : {}),
        },
      },
    );
    return {
      repositoryId: data.repository_id,
      totalFiles: data.total_files,
      totalChunks: data.total_chunks,
      languages: data.languages || [],
      directories: data.directories || [],
      symbolBreakdown: data.symbol_breakdown || {},
    };
  } catch (err) {
    handleAiServiceError(err, 'Failed to compute repository architecture insights');
  }
}

/**
 * Executes a RAG question against `POST /api/v1/query`.
 */
export async function queryCodebase({
  repositoryId,
  userId,
  repositoryName,
  question,
  topK = 6,
  branch = null,
  history = [],
  llmProvider,
  llmModel,
}) {
  try {
    const client = buildClient(120000);
    const { data } = await client.post('/api/v1/query', {
      repository_id: repositoryId.toString(),
      user_id: userId.toString(),
      repository_name: repositoryName,
      question,
      top_k: topK,
      branch: branch || null,
      history,
      llm_provider: llmProvider || null,
      llm_model: llmModel || null,
    });
    return data;
  } catch (err) {
    handleAiServiceError(err, 'Failed to generate AI codebase answer');
  }
}

/**
 * Opens an SSE stream against FastAPI `POST /api/v1/query/stream`.
 */
export async function openRagStream({
  repositoryId,
  userId,
  repositoryName,
  question,
  topK = 6,
  branch = null,
  history = [],
  llmProvider,
  llmModel,
}) {
  try {
    const client = buildClient(120000);
    const response = await client.post(
      '/api/v1/query/stream',
      {
        repository_id: repositoryId.toString(),
        user_id: userId.toString(),
        repository_name: repositoryName,
        question,
        top_k: topK,
        branch: branch || null,
        history,
        llm_provider: llmProvider || null,
        llm_model: llmModel || null,
      },
      { responseType: 'stream' },
    );
    return response.data;
  } catch (err) {
    handleAiServiceError(err, 'Failed to stream AI codebase answer');
  }
}

/**
 * Analyzes a Pull Request diff against Qdrant codebase context (`POST /api/v1/analyze-pr`).
 */
export async function analyzePullRequest({
  repositoryId,
  userId,
  prNumber,
  title,
  description,
  files,
  llmProvider,
  llmModel,
}) {
  try {
    const client = buildClient(180000);
    const { data } = await client.post('/api/v1/analyze-pr', {
      repository_id: repositoryId.toString(),
      user_id: userId.toString(),
      pr_number: prNumber,
      title,
      description: description || '',
      files,
      llm_provider: llmProvider || null,
      llm_model: llmModel || null,
    });
    return data;
  } catch (err) {
    handleAiServiceError(err, 'Failed to analyze Pull Request diff');
  }
}
