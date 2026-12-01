import crypto from 'node:crypto';
import axios from 'axios';
import { config } from '../../config/config.js';
import { ApiError } from '../../utils/apiError.js';
import { ERROR_CODES } from '../../utils/constants.js';

/**
 * Embedding Generator (`embeddingGenerator.js`)
 *
 * Converts code chunks and natural-language developer questions into fixed-length
 * normalized float vectors (default: 384 dimensions via `Xenova/all-MiniLM-L6-v2`).
 *
 * Providers configured via `EMBEDDING_PROVIDER`:
 * - `transformers`: Local CPU ONNX embeddings via `@huggingface/transformers` (free, zero API keys).
 * - `openai_compatible`: External OpenAI-format `/embeddings` endpoint (e.g., Ollama `/v1/embeddings` or OpenAI).
 * - `hash_fallback`: Deterministic 384-d lexical/subword cosine vectors for fast offline Jest tests.
 */

const TOKEN_SPLIT_RE = /[A-Za-z_][A-Za-z0-9_]*|\d+/g;
const CAMEL_BOUNDARY_RE = /(?<=[a-z0-9])(?=[A-Z])/g;

function tokenizeForHash(text) {
  const tokens = [];
  const matches = text.match(TOKEN_SPLIT_RE) || [];
  for (const raw of matches) {
    tokens.push(raw.toLowerCase());
    const subwords = raw
      .replace(CAMEL_BOUNDARY_RE, '_')
      .split('_')
      .map((part) => part.toLowerCase())
      .filter((part) => part.length >= 2);
    tokens.push(...subwords);
  }
  return tokens;
}

function hashEmbedOne(text, dimension) {
  const vec = new Array(dimension).fill(0);
  const tokens = tokenizeForHash(text);
  if (tokens.length === 0) {
    vec[0] = 1;
    return vec;
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const digest = crypto.createHash('sha256').update(tok).digest();
    const bucket = digest.readUInt32BE(0) % dimension;
    const sign = (digest[4] & 1) === 0 ? 1 : -1;
    vec[bucket] += sign;

    if (i + 1 < tokens.length) {
      const bigram = `${tok}:${tokens[i + 1]}`;
      const bDigest = crypto.createHash('sha256').update(bigram).digest();
      const bBucket = bDigest.readUInt32BE(0) % dimension;
      const bSign = (bDigest[4] & 1) === 0 ? 1 : -1;
      vec[bBucket] += 0.5 * bSign;
    }
  }

  const norm = Math.sqrt(vec.reduce((sum, val) => sum + val * val, 0));
  if (norm === 0) {
    vec[0] = 1;
    return vec;
  }
  return vec.map((val) => val / norm);
}

let cachedExtractorPromise = null;
let cachedExtractorModel = null;

async function getTransformersExtractor(modelName) {
  if (cachedExtractorPromise && cachedExtractorModel === modelName) {
    return cachedExtractorPromise;
  }

  cachedExtractorModel = modelName;
  cachedExtractorPromise = (async () => {
    const { pipeline } = await import('@huggingface/transformers');
    return pipeline('feature-extraction', modelName, { dtype: 'q8' });
  })().catch((err) => {
    cachedExtractorPromise = null;
    cachedExtractorModel = null;
    throw new ApiError(
      503,
      ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      `Failed to initialize embedding model "${modelName}": ${err.message}`,
    );
  });

  return cachedExtractorPromise;
}

export class EmbeddingGenerator {
  constructor({
    provider = config.ai.embeddingProvider,
    model = config.ai.embeddingModel,
    dimension = config.ai.embeddingDimension,
    apiUrl = config.ai.embeddingApiUrl,
    apiKey = config.ai.embeddingApiKey,
  } = {}) {
    this.provider = String(provider || 'transformers').toLowerCase();
    this.model = model || 'Xenova/all-MiniLM-L6-v2';
    this.dimension = Number(dimension) || 384;
    this.apiUrl = apiUrl || '';
    this.apiKey = apiKey || '';
  }

  async embedTexts(texts) {
    if (!Array.isArray(texts) || texts.length === 0) {
      return [];
    }

    if (this.provider === 'hash_fallback') {
      return texts.map((txt) => hashEmbedOne(String(txt || ''), this.dimension));
    }

    if (this.provider === 'transformers') {
      const extractor = await getTransformersExtractor(this.model);
      const vectors = [];
      // Process sequentially in small batches to stay comfortably inside 512 MB Render memory limits
      const batchSize = 6;
      for (let i = 0; i < texts.length; i += batchSize) {
        const batch = texts.slice(i, i + batchSize).map((t) => String(t || '').slice(0, 4000));
        const output = await extractor(batch, { pooling: 'mean', normalize: true });
        const rawData = output.data;
        const dims = output.dims?.[output.dims.length - 1] || this.dimension;
        for (let row = 0; row < batch.length; row += 1) {
          const slice = rawData.slice(row * dims, (row + 1) * dims);
          vectors.push(Array.from(slice));
        }
      }
      return vectors;
    }

    if (this.provider === 'openai_compatible') {
      if (!this.apiUrl) {
        throw new ApiError(
          503,
          ERROR_CODES.EXTERNAL_SERVICE_ERROR,
          'EMBEDDING_API_URL is required when EMBEDDING_PROVIDER=openai_compatible',
        );
      }
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
        const { data } = await axios.post(
          this.apiUrl,
          { model: this.model, input: texts },
          { headers, timeout: 60000 },
        );
        return (data?.data || []).map((item) => item.embedding);
      } catch (err) {
        throw new ApiError(
          502,
          ERROR_CODES.EXTERNAL_SERVICE_ERROR,
          `Embedding API request failed: ${err.response?.data?.error?.message || err.message}`,
        );
      }
    }

    throw new ApiError(
      500,
      ERROR_CODES.INTERNAL_ERROR,
      `Unsupported EMBEDDING_PROVIDER: ${this.provider}`,
    );
  }

  async embedQuery(text) {
    const vectors = await this.embedTexts([text]);
    return vectors[0] || new Array(this.dimension).fill(0);
  }
}

export function getEmbeddingGenerator(overrides) {
  return new EmbeddingGenerator(overrides);
}
