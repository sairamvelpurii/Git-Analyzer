import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { QdrantClient } from '@qdrant/js-client-rest';
import { config } from '../../config/config.js';
import { ApiError } from '../../utils/apiError.js';
import { ERROR_CODES } from '../../utils/constants.js';

/**
 * Vector Database Client (`vectorStoreClient.js`)
 *
 * Wraps `@qdrant/js-client-rest` for Qdrant Cloud / Qdrant Server and provides
 * a local/in-memory cosine store (`QDRANT_URL=local` or `:memory:`) for local
 * development and automated Jest tests.
 */

const UUID_NAMESPACE_BYTES = Buffer.from('6ba7b8119dad11d180b400c04fd430c8', 'hex');

function deterministicUuidV5(input) {
  const hash = crypto
    .createHash('sha1')
    .update(UUID_NAMESPACE_BYTES)
    .update(String(input), 'utf8')
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function cosineSimilarity(a, b) {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function buildScopeFilter(repositoryId, userId) {
  const must = [{ key: 'repositoryId', match: { value: String(repositoryId) } }];
  if (userId) {
    must.push({ key: 'userId', match: { value: String(userId) } });
  }
  return { must };
}

class LocalVectorStore {
  constructor(filePath = null) {
    this.filePath = filePath;
    this.points = new Map();
    this.loaded = false;
  }

  async _load() {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.filePath) return;
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const items = JSON.parse(raw);
      for (const item of items) {
        this.points.set(item.id, item);
      }
    } catch {
      // First run: no local vector file yet
    }
  }

  async _save() {
    if (!this.filePath) return;
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify([...this.points.values()]), 'utf8');
  }

  async healthCheck() {
    return true;
  }

  async deleteRepositoryVectors(repositoryId, userId = null) {
    await this._load();
    const repoStr = String(repositoryId);
    const userStr = userId ? String(userId) : null;
    for (const [id, pt] of this.points.entries()) {
      if (pt.payload.repositoryId === repoStr && (!userStr || pt.payload.userId === userStr)) {
        this.points.delete(id);
      }
    }
    await this._save();
  }

  async upsertChunks({
    repositoryId,
    userId,
    commitSha,
    branch = 'main',
    chunks,
    vectors,
    replaceExisting = true,
  }) {
    await this._load();
    if (chunks.length !== vectors.length) {
      throw new Error('chunks and vectors lengths must match');
    }
    if (replaceExisting) {
      await this.deleteRepositoryVectors(repositoryId, userId);
    }
    const nowIso = new Date().toISOString();
    for (let idx = 0; idx < chunks.length; idx += 1) {
      const chunk = chunks[idx];
      const id = deterministicUuidV5(
        `${repositoryId}:${branch}:${chunk.filePath}:${chunk.startLine}:${chunk.endLine}:${idx}`,
      );
      this.points.set(id, {
        id,
        vector: vectors[idx],
        payload: {
          repositoryId: String(repositoryId),
          userId: String(userId),
          chunkId: chunk.chunkId || `${chunk.filePath}:${chunk.startLine}-${chunk.endLine}`,
          filePath: chunk.filePath,
          language: chunk.language,
          chunkType: chunk.chunkType,
          symbolName: chunk.symbolName || null,
          content: chunk.content,
          startLine: chunk.startLine,
          endLine: chunk.endLine,
          commitSha: commitSha || '',
          branch,
          lastUpdated: nowIso,
        },
      });
    }
    await this._save();
    return chunks.length;
  }

  async search({ repositoryId, userId, queryVector, topK = 6 }) {
    await this._load();
    const repoStr = String(repositoryId);
    const userStr = userId ? String(userId) : null;
    const scored = [];

    for (const pt of this.points.values()) {
      if (pt.payload.repositoryId !== repoStr) continue;
      if (userStr && pt.payload.userId !== userStr) continue;
      const score = cosineSimilarity(queryVector, pt.vector);
      scored.push({
        id: pt.id,
        score: Number(score.toFixed(4)),
        filePath: pt.payload.filePath,
        symbolName: pt.payload.symbolName || null,
        language: pt.payload.language || 'text',
        chunkType: pt.payload.chunkType || 'sliding_window',
        startLine: Number(pt.payload.startLine || 1),
        endLine: Number(pt.payload.endLine || 1),
        branch: pt.payload.branch || 'main',
        content: pt.payload.content || '',
      });
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }
}

class QdrantHttpVectorStore {
  constructor({ qdrantUrl, apiKey, collectionName, dimension }) {
    this.collectionName = collectionName;
    this.dimension = dimension;
    this.client = new QdrantClient({
      url: qdrantUrl,
      ...(apiKey ? { apiKey } : {}),
      timeout: 30000,
    });
  }

  async ensureCollection() {
    try {
      const { collections } = await this.client.getCollections();
      const exists = (collections || []).some((c) => c.name === this.collectionName);
      if (!exists) {
        await this.client.createCollection(this.collectionName, {
          vectors: { size: this.dimension, distance: 'Cosine' },
        });
        for (const field of ['repositoryId', 'userId', 'filePath', 'language']) {
          try {
            await this.client.createPayloadIndex(this.collectionName, {
              field_name: field,
              field_schema: 'keyword',
            });
          } catch {
            // Index may already exist
          }
        }
      }
    } catch (err) {
      throw new ApiError(
        503,
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        `Qdrant vector database unavailable: ${err.message}`,
      );
    }
  }

  async healthCheck() {
    try {
      await this.client.getCollections();
      return { ok: true, mode: 'qdrant_cloud' };
    } catch (err) {
      return { ok: false, mode: 'qdrant_cloud', error: err.message };
    }
  }

  async deleteRepositoryVectors(repositoryId, userId = null) {
    await this.ensureCollection();
    try {
      await this.client.delete(this.collectionName, {
        wait: true,
        filter: buildScopeFilter(repositoryId, userId),
      });
    } catch (err) {
      throw new ApiError(
        503,
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        `Failed to delete Qdrant vectors: ${err.message}`,
      );
    }
  }

  async upsertChunks({
    repositoryId,
    userId,
    commitSha,
    branch = 'main',
    chunks,
    vectors,
    replaceExisting = true,
  }) {
    if (chunks.length !== vectors.length) {
      throw new Error('chunks and vectors lengths must match');
    }
    await this.ensureCollection();
    if (replaceExisting) {
      await this.deleteRepositoryVectors(repositoryId, userId);
    }
    if (chunks.length === 0) return 0;

    const nowIso = new Date().toISOString();
    const points = chunks.map((chunk, idx) => ({
      id: deterministicUuidV5(
        `${repositoryId}:${branch}:${chunk.filePath}:${chunk.startLine}:${chunk.endLine}:${idx}`,
      ),
      vector: vectors[idx],
      payload: {
        repositoryId: String(repositoryId),
        userId: String(userId),
        chunkId: chunk.chunkId || `${chunk.filePath}:${chunk.startLine}-${chunk.endLine}`,
        filePath: chunk.filePath,
        language: chunk.language,
        chunkType: chunk.chunkType,
        symbolName: chunk.symbolName || null,
        content: chunk.content,
        startLine: chunk.startLine,
        endLine: chunk.endLine,
        commitSha: commitSha || '',
        branch,
        lastUpdated: nowIso,
      },
    }));

    const batchSize = 100;
    try {
      for (let i = 0; i < points.length; i += batchSize) {
        await this.client.upsert(this.collectionName, {
          wait: true,
          points: points.slice(i, i + batchSize),
        });
      }
      return points.length;
    } catch (err) {
      throw new ApiError(
        503,
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        `Failed to store vectors in Qdrant: ${err.message}`,
      );
    }
  }

  async search({ repositoryId, userId, queryVector, topK = 6 }) {
    await this.ensureCollection();
    try {
      const hits = await this.client.search(this.collectionName, {
        vector: queryVector,
        filter: buildScopeFilter(repositoryId, userId),
        limit: topK,
        with_payload: true,
      });

      return (hits || []).map((pt) => {
        const payload = pt.payload || {};
        const clampedScore = Math.max(0, Math.min(1, Number(pt.score || 0)));
        return {
          id: String(pt.id),
          score: Number(clampedScore.toFixed(4)),
          filePath: String(payload.filePath || ''),
          symbolName: payload.symbolName || null,
          language: String(payload.language || 'text'),
          chunkType: String(payload.chunkType || 'sliding_window'),
          startLine: Math.max(1, Number(payload.startLine || 1)),
          endLine: Math.max(1, Number(payload.endLine || 1)),
          branch: String(payload.branch || 'main'),
          content: String(payload.content || ''),
        };
      });
    } catch (err) {
      throw new ApiError(
        503,
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        `Qdrant vector search failed: ${err.message}`,
      );
    }
  }
}

let cachedStore = null;
let cachedStoreKey = null;

export function getVectorStoreClient() {
  const url = config.qdrant.url || 'local';
  const apiKey = config.qdrant.apiKey || '';
  const collectionName = config.qdrant.collectionName || 'code_embeddings';
  const dimension = config.ai.embeddingDimension || 384;
  const key = `${url}|${collectionName}|${dimension}|${Boolean(apiKey)}`;

  if (cachedStore && cachedStoreKey === key) {
    return cachedStore;
  }

  cachedStoreKey = key;
  if (url === ':memory:') {
    cachedStore = new LocalVectorStore(null);
  } else if (url === 'local') {
    cachedStore = new LocalVectorStore(path.resolve('.qdrant_local.json'));
  } else {
    cachedStore = new QdrantHttpVectorStore({
      qdrantUrl: url,
      apiKey,
      collectionName,
      dimension,
    });
  }

  return cachedStore;
}

export function resetVectorStoreCache() {
  cachedStore = null;
  cachedStoreKey = null;
}
