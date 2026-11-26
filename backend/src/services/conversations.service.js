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

/**
 * Persists a user question, queries Python RAG pipeline with recent history,
 * saves the grounded assistant answer, and returns both message documents.
 */
export async function askQuestionInConversation(
  user,
  conversationId,
  { content, topK = 6 },
  { aiClient = aiService } = {},
) {
  const userId = user._id;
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

  const aiResult = await aiClient.queryCodebase({
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    repositoryName: repo.fullName,
    question: content,
    topK,
    history,
    llmProvider: user.preferredLlmProvider,
    llmModel: user.preferredLlmModel,
  });

  const mappedCitations = (aiResult.citations || []).map((c) => ({
    filePath: c.file_path ?? c.filePath,
    symbolName: c.symbol_name ?? c.symbolName ?? null,
    startLine: Math.max(1, Number(c.start_line ?? c.startLine ?? 1)),
    endLine: Math.max(1, Number(c.end_line ?? c.endLine ?? 1)),
    score: c.score ?? null,
    snippet: c.snippet || '(empty snippet)',
  }));

  const assistantMessageDoc = await Message.create({
    conversationId: conversation._id,
    role: 'assistant',
    content: aiResult.answer,
    citations: mappedCitations,
    metadata: {
      model: aiResult.model || user.preferredLlmModel || null,
      latencyMs: aiResult.latency_ms ?? null,
    },
  });

  const nextTitle =
    conversation.title === 'New Codebase Chat' || conversation.title === 'New Conversation'
      ? deriveConversationTitle(content)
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
    userMessage: serializeMessage(userMessageDoc),
    assistantMessage: serializeMessage(assistantMessageDoc, {
      provider: aiResult.provider,
    }),
  };
}

/**
 * Convenience endpoint helper for `/api/ai/chat`:
 * creates a new conversation if `conversationId` is omitted, then answers.
 */
export async function chatWithRepository(
  user,
  { repositoryId, conversationId, message, topK = 6 },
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

  return askQuestionInConversation(user, targetId, { content: message, topK }, deps);
}
