import { Conversation } from '../models/Conversation.js';
import { Message } from '../models/Message.js';
import { Repository } from '../models/Repository.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { buildGitHubCitationUrl, INSUFFICIENT_EVIDENCE_MESSAGE } from './rag/responseFormatter.js';
import { answerRepositoryQuestion, streamRepositoryQuestion } from './rag/ragPipeline.js';

export function serializeConversation(convDoc, extra = {}) {
  return {
    id: convDoc._id.toString(),
    userId: convDoc.userId.toString(),
    repositoryId: convDoc.repositoryId.toString(),
    title: convDoc.title,
    messageCount: convDoc.messageCount || 0,
    lastMessageAt: convDoc.lastMessageAt || convDoc.updatedAt || convDoc.createdAt,
    createdAt: convDoc.createdAt,
    updatedAt: convDoc.updatedAt,
    ...extra,
  };
}

export function serializeMessage(msgDoc, repo) {
  const citations = (msgDoc.citations || []).map((c) => ({
    filePath: c.filePath,
    symbolName: c.symbolName || null,
    language: c.language || null,
    startLine: c.startLine,
    endLine: c.endLine,
    snippet: c.snippet,
    score: c.score ?? null,
    githubUrl:
      c.githubUrl ||
      (repo?.fullName
        ? buildGitHubCitationUrl({
            fullName: repo.fullName,
            branch: repo.defaultBranch || 'main',
            filePath: c.filePath,
            startLine: c.startLine,
            endLine: c.endLine,
          })
        : null),
  }));

  return {
    id: msgDoc._id.toString(),
    conversationId: msgDoc.conversationId.toString(),
    role: msgDoc.role,
    content: msgDoc.content,
    citations,
    sources: citations,
    metadata: {
      tokenCount: msgDoc.metadata?.tokenCount ?? null,
      model: msgDoc.metadata?.model ?? null,
      provider: msgDoc.metadata?.provider ?? null,
      latencyMs: msgDoc.metadata?.latencyMs ?? null,
    },
    createdAt: msgDoc.createdAt,
  };
}

function normalizeCitations(rawCitations, repo) {
  if (!Array.isArray(rawCitations)) return [];
  return rawCitations
    .map((c) => {
      const filePath = c.filePath || c.file_path;
      const startLine = Math.max(1, Number(c.startLine ?? c.start_line ?? 1));
      const endLine = Math.max(startLine, Number(c.endLine ?? c.end_line ?? startLine));
      if (!filePath) return null;
      return {
        filePath,
        symbolName: c.symbolName ?? c.symbol_name ?? null,
        language: c.language || null,
        startLine,
        endLine,
        snippet: String(c.snippet || ' ').slice(0, 750) || ' ',
        score: typeof c.score === 'number' ? Math.max(0, Math.min(1, c.score)) : null,
        githubUrl:
          c.githubUrl ||
          (repo?.fullName
            ? buildGitHubCitationUrl({
                fullName: repo.fullName,
                branch: repo.defaultBranch || 'main',
                filePath,
                startLine,
                endLine,
              })
            : null),
      };
    })
    .filter(Boolean);
}

function deriveTitle(question) {
  const clean = String(question || '').trim().replace(/\s+/g, ' ');
  if (!clean) return 'New Conversation';
  return clean.length > 72 ? `${clean.slice(0, 69)}...` : clean;
}

/**
 * Lists conversations strictly owned by `userId` (optionally scoped to `repositoryId`).
 */
export async function listConversations(
  userId,
  { repositoryId, page = 1, limit = 25 } = {},
) {
  const filter = { userId };
  if (repositoryId) {
    filter.repositoryId = repositoryId;
  }

  const safeLimit = Math.min(Math.max(1, Number(limit) || 25), 100);
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [conversations, total] = await Promise.all([
    Conversation.find(filter).sort({ lastMessageAt: -1, updatedAt: -1 }).skip(skip).limit(safeLimit),
    Conversation.countDocuments(filter),
  ]);

  const repoIds = [...new Set(conversations.map((c) => c.repositoryId.toString()))];
  const repos = repoIds.length
    ? await Repository.find({ _id: { $in: repoIds }, userId }).select('fullName name owner defaultBranch')
    : [];
  const repoMap = new Map(repos.map((r) => [r._id.toString(), r]));

  return {
    conversations: conversations.map((conv) => {
      const repo = repoMap.get(conv.repositoryId.toString());
      return serializeConversation(conv, {
        repositoryFullName: repo?.fullName || null,
      });
    }),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

/**
 * Creates a conversation for an indexed repository strictly owned by `userId`.
 */
export async function createConversation(userId, { repositoryId, title } = {}) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  if (repo.indexingStatus !== 'completed') {
    throw new ApiError(
      422,
      ERROR_CODES.REPOSITORY_NOT_INDEXED,
      'Repository must finish indexing before starting an AI codebase conversation.',
    );
  }

  const conversation = await Conversation.create({
    userId,
    repositoryId: repo._id,
    title: title?.trim() || 'New Conversation',
    messageCount: 0,
    lastMessageAt: new Date(),
  });

  return serializeConversation(conversation, {
    repositoryFullName: repo.fullName,
  });
}

/**
 * Fetches one conversation + its chronological messages strictly owned by `userId`.
 */
export async function getConversationWithMessages(userId, conversationId) {
  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
  }

  const [repo, messages] = await Promise.all([
    Repository.findOne({ _id: conversation.repositoryId, userId }),
    Message.find({ conversationId: conversation._id }).sort({ createdAt: 1 }),
  ]);

  return {
    conversation: serializeConversation(conversation, {
      repositoryFullName: repo?.fullName || null,
    }),
    messages: messages.map((msg) => serializeMessage(msg, repo)),
  };
}

/**
 * Deletes a conversation and all its messages strictly owned by `userId`.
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

  return { deleted: true, id: conversationId };
}

async function runRagAnswer({ repo, userId, question, history, ragDeps = {} }) {
  if (typeof ragDeps.queryCodebase === 'function') {
    return ragDeps.queryCodebase({
      repositoryId: repo._id.toString(),
      userId: userId.toString(),
      question,
      history,
      repository: repo,
    });
  }

  return answerRepositoryQuestion({
    repository: repo,
    userId: userId.toString(),
    question,
    history,
  });
}

/**
 * Persists a user question and grounded RAG assistant answer inside an existing conversation.
 */
export async function askQuestionInConversation(user, conversationId, body = {}, ragDeps = {}) {
  const userId = user._id || user;
  const question = String(body.content ?? body.question ?? body.message ?? '').trim();
  if (!question) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Question text is required');
  }

  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
  }

  const repo = await Repository.findOne({ _id: conversation.repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  if (repo.indexingStatus !== 'completed') {
    throw new ApiError(
      422,
      ERROR_CODES.REPOSITORY_NOT_INDEXED,
      'Repository must finish indexing before querying.',
    );
  }

  const priorMessages = await Message.find({ conversationId: conversation._id })
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  const history = [...priorMessages].reverse().map((m) => ({
    role: m.role,
    content: m.content,
  }));

  const started = Date.now();
  const ragResult = await runRagAnswer({ repo, userId, question, history, ragDeps });
  const latencyMs = Date.now() - started;

  const normalizedCitations = normalizeCitations(
    ragResult?.sources || ragResult?.citations,
    repo,
  );
  const answerText = String(ragResult?.answer || '').trim() || INSUFFICIENT_EVIDENCE_MESSAGE;

  const userMessage = await Message.create({
    conversationId: conversation._id,
    role: 'user',
    content: question,
  });

  const assistantMessage = await Message.create({
    conversationId: conversation._id,
    role: 'assistant',
    content: answerText,
    citations: normalizedCitations,
    metadata: {
      model: ragResult?.modelUsed || ragResult?.model || null,
      provider: ragResult?.providerUsed || ragResult?.provider || null,
      latencyMs,
    },
  });

  const nextTitle =
    conversation.messageCount === 0 && conversation.title === 'New Conversation'
      ? deriveTitle(question)
      : conversation.title;

  const updatedConversation = await Conversation.findByIdAndUpdate(
    conversation._id,
    {
      $set: {
        title: nextTitle,
        lastMessageAt: assistantMessage.createdAt || new Date(),
      },
      $inc: { messageCount: 2 },
    },
    { returnDocument: 'after' },
  );

  const serializedAssistant = serializeMessage(assistantMessage, repo);

  return {
    conversation: serializeConversation(updatedConversation, {
      repositoryFullName: repo.fullName,
    }),
    userMessage: serializeMessage(userMessage, repo),
    assistantMessage: serializedAssistant,
    answer: serializedAssistant.content,
    sources: serializedAssistant.citations,
    citations: serializedAssistant.citations,
  };
}

/**
 * Streams a RAG response over Server-Sent Events (SSE) and persists both messages on completion.
 */
export async function streamQuestionInConversation(user, conversationId, body = {}, res, ragDeps = {}) {
  const userId = user._id || user;
  const question = String(body.content ?? body.question ?? '').trim();
  if (!question) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Question text is required');
  }

  const conversation = await Conversation.findOne({ _id: conversationId, userId });
  if (!conversation) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
  }

  const repo = await Repository.findOne({ _id: conversation.repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  if (repo.indexingStatus !== 'completed') {
    throw new ApiError(
      422,
      ERROR_CODES.REPOSITORY_NOT_INDEXED,
      'Repository must finish indexing before querying.',
    );
  }

  const priorMessages = await Message.find({ conversationId: conversation._id })
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();
  const history = [...priorMessages].reverse().map((m) => ({
    role: m.role,
    content: m.content,
  }));

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const writeSse = (event, payload) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  const started = Date.now();
  let fullAnswer = '';
  let capturedCitations = [];
  let modelUsed = null;
  let providerUsed = null;

  try {
    const stream =
      typeof ragDeps.streamCodebase === 'function'
        ? ragDeps.streamCodebase({
            repositoryId: repo._id.toString(),
            userId: userId.toString(),
            question,
            history,
            repository: repo,
          })
        : streamRepositoryQuestion({
            repository: repo,
            userId: userId.toString(),
            question,
            history,
          });

    for await (const evt of stream) {
      if (evt.type === 'citations') {
        capturedCitations = normalizeCitations(evt.sources || evt.citations, repo);
        writeSse('citations', { citations: capturedCitations, sources: capturedCitations });
      } else if (evt.type === 'chunk' && evt.content) {
        fullAnswer += evt.content;
        writeSse('chunk', { content: evt.content });
      } else if (evt.type === 'done') {
        if (!fullAnswer && evt.answer) fullAnswer = evt.answer;
        if (capturedCitations.length === 0 && (evt.sources || evt.citations)) {
          capturedCitations = normalizeCitations(evt.sources || evt.citations, repo);
        }
        modelUsed = evt.modelUsed || modelUsed;
        providerUsed = evt.providerUsed || providerUsed;
      }
    }

    const latencyMs = Date.now() - started;
    const answerText = fullAnswer.trim() || INSUFFICIENT_EVIDENCE_MESSAGE;

    const userMessage = await Message.create({
      conversationId: conversation._id,
      role: 'user',
      content: question,
    });

    const assistantMessage = await Message.create({
      conversationId: conversation._id,
      role: 'assistant',
      content: answerText,
      citations: capturedCitations,
      metadata: { model: modelUsed, provider: providerUsed, latencyMs },
    });

    const nextTitle =
      conversation.messageCount === 0 && conversation.title === 'New Conversation'
        ? deriveTitle(question)
        : conversation.title;

    const updatedConversation = await Conversation.findByIdAndUpdate(
      conversation._id,
      {
        $set: { title: nextTitle, lastMessageAt: assistantMessage.createdAt || new Date() },
        $inc: { messageCount: 2 },
      },
      { returnDocument: 'after' },
    );

    writeSse('done', {
      conversation: serializeConversation(updatedConversation, {
        repositoryFullName: repo.fullName,
      }),
      userMessage: serializeMessage(userMessage, repo),
      assistantMessage: serializeMessage(assistantMessage, repo),
    });
  } catch (err) {
    writeSse('error', {
      code: err?.code || ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      message: err?.message || 'Streaming response failed',
    });
  } finally {
    res.end();
  }
}

/**
 * Convenience endpoint (`POST /api/chat`): creates a conversation on demand if `conversationId` is omitted.
 */
export async function chatWithRepository(user, body = {}, ragDeps = {}) {
  const userId = user._id || user;
  let conversationId = body.conversationId;

  if (!conversationId) {
    if (!body.repositoryId) {
      throw new ApiError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Either conversationId or repositoryId is required',
      );
    }
    const created = await createConversation(userId, {
      repositoryId: body.repositoryId,
      title: deriveTitle(body.question || body.content || body.message),
    });
    conversationId = created.id;
  }

  return askQuestionInConversation(user, conversationId, body, ragDeps);
}
