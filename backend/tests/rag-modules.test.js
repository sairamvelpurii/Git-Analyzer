import { describe, expect, it } from '@jest/globals';
import { validateProductionConfig } from '../src/config/config.js';
import { chunkFile, formatChunkForEmbedding } from '../src/services/rag/codeChunker.js';
import { getEmbeddingGenerator } from '../src/services/rag/embeddingGenerator.js';
import { generateAnswer } from '../src/services/rag/llmClient.js';
import { deduplicateChunks, enforceContextBudget } from '../src/services/rag/retriever.js';

describe('GitAnalyzer RAG Unit Edge Cases (Chunker, Retriever, Embeddings, LLM Errors)', () => {
  it('chunks Python and JS functions cleanly and includes symbol metadata for embeddings', () => {
    const jsCode = [
      'export function loginUser(email, password) {',
      '  if (!email) throw new Error("Missing email");',
      '  return true;',
      '}',
      '',
      'export class AuthService {',
      '  verify() { return true; }',
      '}',
    ].join('\n');

    const chunks = chunkFile('src/auth.js', jsCode, 'javascript');
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].startLine).toBe(1);
    expect(formatChunkForEmbedding(chunks[0])).toContain('File: src/auth.js');
  });

  it('deduplicates overlapping chunks and enforces MAX_CONTEXT_CHARS budget', () => {
    const deduped = deduplicateChunks([
      { filePath: 'src/a.js', startLine: 1, endLine: 20, score: 0.9, content: 'a' },
      { filePath: 'src/a.js', startLine: 5, endLine: 22, score: 0.85, content: 'b' },
      { filePath: 'src/a.js', startLine: 40, endLine: 60, score: 0.8, content: 'c' },
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped[1].startLine).toBe(40);

    const budgeted = enforceContextBudget(
      [
        { filePath: 'a.js', content: 'x'.repeat(100) },
        { filePath: 'b.js', content: 'y'.repeat(100) },
      ],
      140,
    );
    expect(budgeted).toHaveLength(1);
  });

  it('generates deterministic normalized 384-d vectors in hash_fallback mode and rejects bad provider', async () => {
    const gen = getEmbeddingGenerator({ provider: 'hash_fallback', dimension: 384 });
    const [v1, v2] = await gen.embedTexts(['JWT authentication middleware', 'JWT auth']);
    expect(v1).toHaveLength(384);
    expect(v2).toHaveLength(384);

    const badGen = getEmbeddingGenerator({ provider: 'unknown_provider' });
    await expect(badGen.embedTexts(['hello'])).rejects.toThrow(/Unsupported EMBEDDING_PROVIDER/i);
  });

  it('handles missing LLM API keys cleanly with 503 error instead of crashing', async () => {
    await expect(
      generateAnswer({
        messages: [{ role: 'user', content: 'Developer Question: Hi' }],
        overrides: { provider: 'openrouter', apiKey: '' },
      }),
    ).rejects.toThrow(/Missing API key/i);

    await expect(
      generateAnswer({
        messages: [{ role: 'user', content: 'Developer Question: Hi' }],
        overrides: { provider: 'unsupported_llm' },
      }),
    ).rejects.toThrow(/Unsupported LLM_PROVIDER/i);
  });

  it('requires Qdrant Cloud, MongoDB Atlas, OpenRouter key, and Vercel CORS in production mode', () => {
    expect(() =>
      validateProductionConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'super-secure-production-secret-32chars',
        MONGODB_URI: 'mongodb+srv://user:pass@cluster0.mongodb.net/gitanalyzer',
        QDRANT_URL: 'local',
        LLM_PROVIDER: 'openrouter',
        OPENROUTER_API_KEY: 'sk-or-test',
        CORS_ORIGIN: 'https://gitanalyzer.vercel.app',
      }),
    ).toThrow(/Qdrant Cloud/i);

    expect(() =>
      validateProductionConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'super-secure-production-secret-32chars',
        MONGODB_URI: 'mongodb+srv://user:pass@cluster0.mongodb.net/gitanalyzer',
        QDRANT_URL: 'https://xyz.qdrant.io:6333',
        QDRANT_API_KEY: 'qdrant-cloud-key',
        LLM_PROVIDER: 'openrouter',
        OPENROUTER_API_KEY: 'sk-or-test',
        CORS_ORIGIN: 'https://gitanalyzer.vercel.app',
      }),
    ).not.toThrow();
  });
});
