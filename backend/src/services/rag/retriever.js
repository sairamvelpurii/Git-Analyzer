import { getEmbeddingGenerator } from './embeddingGenerator.js';
import { getVectorStoreClient } from './vectorStoreClient.js';

export const DEFAULT_TOP_K = 6;
export const MAX_CONTEXT_CHARS = 14000;

/**
 * Compute line-overlap ratio between two chunks in the same file.
 * Returns overlap / min(lenA, lenB) so mostly-redundant chunks are filtered out.
 */
function lineOverlapRatio(a, b) {
  const startA = Number(a.startLine || 1);
  const endA = Number(a.endLine || startA);
  const startB = Number(b.startLine || 1);
  const endB = Number(b.endLine || startB);

  const overlapStart = Math.max(startA, startB);
  const overlapEnd = Math.min(endA, endB);
  if (overlapEnd < overlapStart) {
    return 0;
  }

  const overlapLines = overlapEnd - overlapStart + 1;
  const lenA = Math.max(1, endA - startA + 1);
  const lenB = Math.max(1, endB - startB + 1);
  return overlapLines / Math.min(lenA, lenB);
}

/**
 * Remove chunks that overlap >= 50% with an already-selected higher-scoring chunk.
 */
export function deduplicateChunks(chunks) {
  const selected = [];
  for (const candidate of chunks) {
    const isDuplicate = selected.some(
      (kept) =>
        kept.filePath === candidate.filePath &&
        lineOverlapRatio(kept, candidate) >= 0.5,
    );
    if (!isDuplicate) {
      selected.push(candidate);
    }
  }
  return selected;
}

/**
 * Enforce an upper character budget across retrieved chunks so the LLM context stays bounded.
 */
export function enforceContextBudget(chunks, maxChars = MAX_CONTEXT_CHARS) {
  const accepted = [];
  let usedChars = 0;

  for (const chunk of chunks) {
    const content = chunk.content || '';
    if (!content.trim()) {
      continue;
    }

    if (usedChars + content.length <= maxChars) {
      accepted.push(chunk);
      usedChars += content.length;
      continue;
    }

    const remaining = maxChars - usedChars;
    if (remaining >= 240 && accepted.length === 0) {
      accepted.push({
        ...chunk,
        content: `${content.slice(0, remaining - 20)}\n... [truncated]`,
      });
    }
    break;
  }

  return accepted;
}

/**
 * Embed a user question and retrieve the most relevant repository code chunks.
 */
export async function retrieveRelevantCode({
  repositoryId,
  userId,
  question,
  topK = DEFAULT_TOP_K,
  maxContextChars = MAX_CONTEXT_CHARS,
  embeddingGenerator = getEmbeddingGenerator(),
  vectorStore = getVectorStoreClient(),
}) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    return [];
  }

  const queryVector = await embeddingGenerator.embedQuery(cleanQuestion);
  const overfetchLimit = Math.min(Math.max(topK * 2, topK), 20);

  const rawMatches = await vectorStore.search({
    repositoryId: String(repositoryId),
    userId: userId ? String(userId) : undefined,
    queryVector,
    topK: overfetchLimit,
  });

  const sorted = [...rawMatches].sort((a, b) => (b.score || 0) - (a.score || 0));
  const deduplicated = deduplicateChunks(sorted).slice(0, topK);
  return enforceContextBudget(deduplicated, maxContextChars);
}
