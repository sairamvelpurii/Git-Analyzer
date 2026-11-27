import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { Repository } from '../models/Repository.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import * as aiService from './ai.service.js';

/**
 * Codebase Q&A Conversations Service
 *
 * Manages persisted multi-turn conversations and grounded citations in MongoDB
 * while enforcing repository indexing status and strict `userId` isolation.
 */

function serializeConversation(doc, repositoryFullName = '') {
  return {
    id: doc._id.toString(),
    repositoryId: doc.repositoryId.toString(),
    repositoryFullName,
    title: doc.title,
    messageCount: doc.messageCount || 0,
    lastMessageAt: doc.lastMessageAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeMessage(doc, extras = {}) {
  return {
    id: doc._id.toString(),
    conversationId: doc.conversationId.toString(),
    role: doc.role,
    content: doc.content,
    citations: (doc.citations || []).map((c) => ({
      filePath: c.filePath,
      symbolName: c.symbolName || undefined,
      startLine: c.startLine,
      endLine: c.endLine,
      snippet: c.snippet,
      score: c.score ?? undefined,
    })),
    metadata: {
      tokenCount: doc.metadata?.tokenCount ?? undefined,
      model: doc.metadata?.model ?? undefined,
      latencyMs: doc.metadata?.latencyMs ?? undefined,
      agentTrace:
        doc.metadata?.agentTrace && doc.metadata.agentTrace.length > 0
          ? doc.metadata.agentTrace
          : undefined,
      ...extras,
    },
    createdAt: doc.createdAt,
  };
}

function deriveConversationTitle(questionText) {
  const cleaned = questionText.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 72) return cleaned;
  return `${cleaned.slice(0, 69)}...`;
}

/**
 * Lists conversations owned by `userId`, optionally filtered by `repositoryId`.
 */
export async function listConversations(
  userId,
  { repositoryId, page = 1, limit = 20 } = {},
) {
  const filter = { userId };
  if (repositoryId) {
    filter.repositoryId = repositoryId;
  }
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Conversation.find(filter).sort({ lastMessageAt: -1 }).skip(skip).limit(limit),
    Conversation.countDocuments(filter),
  ]);

  const repoIds = [...new Set(docs.map((d) => d.repositoryId.toString()))];
  const repos = await Repository.find({ _id: { $in: repoIds }, userId }).select(
    '_id fullName',
  );
  const nameMap = new Map(repos.map((r) => [r._id.toString(), r.fullName]));

  return {
    conversations: docs.map((doc) =>
      serializeConversation(doc, nameMap.get(doc.repositoryId.toString()) || ''),
    ),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Creates a conversation thread tied to an indexed repository owned by `userId`.
 */
export async function createConversation(userId, { repositoryId, title }) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }
  if (repo.indexingStatus !== 'completed') {
    throw new ApiError(
      422,
      ERROR_CODES.REPOSITORY_NOT_INDEXED,
      'Repository must finish indexing before starting a codebase Q&A chat.',
    );
  }

  const doc = await Conversation.create({
    userId,
    repositoryId: repo._id,
    title: title?.trim() || 'New Codebase Chat',
    messageCount: 0,
    lastMessageAt: new Date(),
  });

  return serializeConversation(doc, repo.fullName);
}

/**
 * Loads one conversation owned by `userId` together with its chronological messages.
 */
export async function getConversationWithMessages(userId, conversationId) {
  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
  }

  const [repo, messages] = await Promise.all([
    Repository.findOne({ _id: conversation.repositoryId, userId }).select('fullName'),
    Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 }),
  ]);

  return {
    conversation: serializeConversation(conversation, repo?.fullName || ''),
    messages: messages.map((msg) => serializeMessage(msg)),
  };
}

/**
 * Deletes a conversation owned by `userId` and all its messages.
 */
export async function deleteConversation(userId, conversationId) {
  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
  }

  await Promise.all([
    Message.deleteMany({ conversationId: conversation._id }),
    Conversation.deleteOne({ _id: conversation._id, userId }),
  ]);

  return { deletedConversationId: conversation._id.toString() };
}

function mapAiCitations(rawCitations) {
  return (rawCitations || []).map((c) => ({
    filePath: c.file_path ?? c.filePath,
    symbolName: c.symbol_name ?? c.symbolName ?? null,
    startLine: Math.max(1, Number(c.start_line ?? c.startLine ?? 1)),
    endLine: Math.max(1, Number(c.end_line ?? c.endLine ?? 1)),
    score: c.score ?? null,
    snippet: c.snippet || '(empty snippet)',
  }));
}

async function prepareConversationTurn(userId, conversationId, content) {
  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
  }

  const repo = await Repository.findOne({
    _id: conversation.repositoryId,
    userId,
  });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }
  if (repo.indexingStatus !== 'completed') {
    throw new ApiError(
      422,
      ERROR_CODES.REPOSITORY_NOT_INDEXED,
      'Repository must finish indexing before asking questions.',
    );
  }

  const recentMessages = await Message.find({ conversationId: conversation._id })
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  const history = recentMessages.reverse().map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));

  const userMessageDoc = await Message.create({
    conversationId: conversation._id,
    role: 'user',
    content,
    citations: [],
  });

  return { conversation, repo, history, userMessageDoc };
}

async function saveAssistantTurn({
  userId,
  conversation,
  repo,
  questionContent,
  answerText,
  citations,
  provider,
  model,
  latencyMs,
  agentTrace = [],
}) {
  const assistantMessageDoc = await Message.create({
    conversationId: conversation._id,
    role: 'assistant',
    content: answerText,
    citations: mapAiCitations(citations),
    metadata: {
      model: model || null,
      latencyMs: latencyMs ?? null,
      agentTrace: Array.isArray(agentTrace) ? agentTrace : [],
    },
  });

  const nextTitle =
    conversation.title === 'New Codebase Chat' || conversation.title === 'New Conversation'
      ? deriveConversationTitle(questionContent)
      : conversation.title;

  const updatedConversation = await Conversation.findOneAndUpdate(
    { _id: conversation._id, userId },
    {
      $set: { title: nextTitle, lastMessageAt: new Date() },
      $inc: { messageCount: 2 },
    },
    { returnDocument: 'after' },
  );

  return {
    conversation: serializeConversation(updatedConversation, repo.fullName),
    assistantMessage: serializeMessage(assistantMessageDoc, { provider }),
  };
}

/**
 * Persists a user question, queries Python RAG pipeline with recent history,
 * saves the grounded assistant answer, and returns both message documents.
 */
export async function askQuestionInConversation(
  user,
  conversationId,
  { content, topK = 6, branch = null },
  { aiClient = aiService } = {},
) {
  const userId = user._id;
  const { conversation, repo, history, userMessageDoc } = await prepareConversationTurn(
    userId,
    conversationId,
    content,
  );

  const aiResult = await aiClient.queryCodebase({
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    repositoryName: repo.fullName,
    question: content,
    topK,
    branch,
    history,
    llmProvider: user.preferredLlmProvider,
    llmModel: user.preferredLlmModel,
  });

  const saved = await saveAssistantTurn({
    userId,
    conversation,
    repo,
    questionContent: content,
    answerText: aiResult.answer,
    citations: aiResult.citations,
    provider: aiResult.provider,
    model: aiResult.model || user.preferredLlmModel,
    latencyMs: aiResult.latency_ms,
    agentTrace: aiResult.agent_trace || [],
  });

  return {
    conversation: saved.conversation,
    userMessage: serializeMessage(userMessageDoc),
    assistantMessage: saved.assistantMessage,
  };
}

/**
 * Streams token-by-token RAG output over SSE (`text/event-stream`) from FastAPI
 * and persists the completed assistant reply + citations into MongoDB on completion.
 */
export async function streamQuestionInConversation(
  user,
  conversationId,
  { content, topK = 6, branch = null },
  res,
  { aiClient = aiService } = {},
) {
  const userId = user._id;
  const { conversation, repo, history, userMessageDoc } = await prepareConversationTurn(
    userId,
    conversationId,
    content,
  );

  const aiStream = await aiClient.openRagStream({
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    repositoryName: repo.fullName,
    question: content,
    topK,
    branch,
    history,
    llmProvider: user.preferredLlmProvider,
    llmModel: user.preferredLlmModel,
  });

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(
    `event: meta\ndata: ${JSON.stringify({
      userMessage: serializeMessage(userMessageDoc),
    })}\n\n`,
  );

  let buffer = '';
  let currentEvent = 'token';
  let fullAnswer = '';
  let donePayload = null;
  let errorDetail = null;

  const processFrame = (frameText) => {
    const lines = frameText.split(/\r?\n/);
    let eventType = currentEvent;
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;

    let parsed;
    try {
      parsed = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    if (eventType === 'token' && parsed.text) {
      fullAnswer += parsed.text;
      res.write(`event: token\ndata: ${JSON.stringify({ text: parsed.text })}\n\n`);
    } else if (eventType === 'done') {
      donePayload = parsed;
    } else if (eventType === 'error') {
      errorDetail = parsed.detail || 'AI stream error';
    }
  };

  try {
    for await (const rawChunk of aiStream) {
      buffer += rawChunk.toString('utf8');
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || '';
      for (const part of parts) {
        if (part.trim()) processFrame(part);
      }
    }
    if (buffer.trim()) {
      processFrame(buffer);
    }

    if (errorDetail) {
      res.write(`event: error\ndata: ${JSON.stringify({ detail: errorDetail })}\n\n`);
      res.end();
      return;
    }

    const answerText =
      fullAnswer.trim() ||
      "I don't have enough context from the indexed repository files to answer that completely.";
    const saved = await saveAssistantTurn({
      userId,
      conversation,
      repo,
      questionContent: content,
      answerText,
      citations: donePayload?.citations || [],
      provider: donePayload?.provider || user.preferredLlmProvider,
      model: donePayload?.model || user.preferredLlmModel,
      latencyMs: donePayload?.latency_ms ?? null,
      agentTrace: donePayload?.agent_trace || [],
    });

    res.write(`event: done\ndata: ${JSON.stringify(saved)}\n\n`);
    res.end();
  } catch (err) {
    res.write(
      `event: error\ndata: ${JSON.stringify({ detail: err.message || 'Stream interrupted' })}\n\n`,
    );
    res.end();
  }
}

/**
 * Convenience endpoint helper for `/api/ai/chat`:
 * creates a new conversation if `conversationId` is omitted, then answers.
 */
export async function chatWithRepository(
  user,
  { repositoryId, conversationId, message, topK = 6, branch = null },
  deps = {},
) {
  let targetId = conversationId;
  if (!targetId) {
    const created = await createConversation(user._id, {
      repositoryId,
      title: deriveConversationTitle(message),
    });
    targetId = created.id;
  }

  return askQuestionInConversation(user, targetId, { content: message, topK, branch }, deps);
}
