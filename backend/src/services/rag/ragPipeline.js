import { retrieveRelevantCode, DEFAULT_TOP_K } from './retriever.js';
import { buildRagPrompt } from './promptBuilder.js';
import { generateAnswer, streamAnswer } from './llmClient.js';
import {
  formatRagResponse,
  formatSources,
  INSUFFICIENT_EVIDENCE_MESSAGE,
} from './responseFormatter.js';

const MIN_RELEVANCE_SCORE = 0.05;

function hasRelevantChunks(chunks) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return false;
  }
  return chunks.some((chunk) => (chunk.score ?? 1) >= MIN_RELEVANCE_SCORE);
}

/**
 * Full synchronous RAG pipeline: retrieve -> build prompt -> call LLM -> format grounded citations.
 */
export async function answerRepositoryQuestion({
  repository,
  userId,
  question,
  history = [],
  topK = DEFAULT_TOP_K,
}) {
  const chunks = await retrieveRelevantCode({
    repositoryId: repository._id || repository.id,
    userId,
    question,
    topK,
  });

  if (!hasRelevantChunks(chunks)) {
    return {
      answer: INSUFFICIENT_EVIDENCE_MESSAGE,
      sources: [],
      citations: [],
      modelUsed: null,
      providerUsed: null,
    };
  }

  const messages = buildRagPrompt({
    repositoryName: repository.fullName || repository.name,
    question,
    chunks,
    history,
  });

  const llmResult = await generateAnswer({ messages });

  return formatRagResponse({
    answer: llmResult.content,
    chunks,
    repository,
    modelUsed: llmResult.model,
    providerUsed: llmResult.provider,
  });
}

/**
 * Streaming RAG pipeline yielding { type: 'citations' | 'chunk' | 'done', ... } events.
 */
export async function* streamRepositoryQuestion({
  repository,
  userId,
  question,
  history = [],
  topK = DEFAULT_TOP_K,
}) {
  const chunks = await retrieveRelevantCode({
    repositoryId: repository._id || repository.id,
    userId,
    question,
    topK,
  });

  if (!hasRelevantChunks(chunks)) {
    yield { type: 'citations', citations: [], sources: [] };
    yield { type: 'chunk', content: INSUFFICIENT_EVIDENCE_MESSAGE };
    yield {
      type: 'done',
      answer: INSUFFICIENT_EVIDENCE_MESSAGE,
      sources: [],
      citations: [],
      modelUsed: null,
      providerUsed: null,
    };
    return;
  }

  const sources = formatSources(chunks, {
    fullName: repository.fullName,
    defaultBranch: repository.defaultBranch || 'main',
  });

  yield { type: 'citations', citations: sources, sources };

  const messages = buildRagPrompt({
    repositoryName: repository.fullName || repository.name,
    question,
    chunks,
    history,
  });

  let fullContent = '';
  let modelUsed = null;
  let providerUsed = null;

  for await (const part of streamAnswer({ messages })) {
    if (part.delta) {
      fullContent += part.delta;
      yield { type: 'chunk', content: part.delta };
    }
    if (part.model) modelUsed = part.model;
    if (part.provider) providerUsed = part.provider;
  }

  yield {
    type: 'done',
    answer: fullContent.trim() || INSUFFICIENT_EVIDENCE_MESSAGE,
    sources,
    citations: sources,
    modelUsed,
    providerUsed,
  };
}
