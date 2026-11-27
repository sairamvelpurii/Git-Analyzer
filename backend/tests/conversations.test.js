import { Readable } from 'node:stream';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { Conversation } from '../src/models/Conversation.js';
import { Message } from '../src/models/Message.js';
import { Repository } from '../src/models/Repository.js';
import { User } from '../src/models/User.js';
import * as conversationsService from '../src/services/conversations.service.js';

process.env.NODE_ENV = 'test';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([
    User.init(),
    Repository.init(),
    Conversation.init(),
    Message.init(),
  ]);
});

afterEach(async () => {
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

async function registerWithRepo(email, indexingStatus = 'completed', githubId = 4100) {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'RAG Dev',
    email,
    password: 'Password123',
  });
  const token = reg.body.data.token;
  const user = await User.findById(reg.body.data.user.id);
  const repo = await Repository.create({
    userId: user._id,
    githubId,
    fullName: `acme/rag-${githubId}`,
    name: `rag-${githubId}`,
    owner: 'acme',
    installationId: 888001,
    indexingStatus,
  });
  return { token, user, repo };
}

describe('Phase 5 Conversations & Grounded RAG Q&A Persistence', () => {
  it('blocks conversation creation when repository has not completed indexing (422)', async () => {
    const { token, repo } = await registerWithRepo('unindexed@example.com', 'pending', 4101);

    const res = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({ repositoryId: repo._id.toString() });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('REPOSITORY_NOT_INDEXED');
  });

  it('persists user + assistant messages with mapped citations and enforces userId ownership', async () => {
    const owner = await registerWithRepo('rag-owner@example.com', 'completed', 4102);
    const intruder = await registerWithRepo('rag-intruder@example.com', 'completed', 4103);

    const createRes = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ repositoryId: owner.repo._id.toString() });
    expect(createRes.status).toBe(201);
    const convId = createRes.body.data.conversation.id;

    let capturedAiRequest = null;
    const mockAiClient = {
      queryCodebase: async (params) => {
        capturedAiRequest = params;
        return {
          answer: 'JWT verification happens in `src/middleware/authenticate.js` lines 12-30.',
          citations: [
            {
              file_path: 'src/middleware/authenticate.js',
              symbol_name: 'requireAuth',
              start_line: 12,
              end_line: 30,
              score: 0.92,
              snippet: 'export async function requireAuth(req, res, next) {',
            },
          ],
          provider: 'ollama',
          model: 'qwen2.5-coder:7b',
          latency_ms: 420,
        };
      },
    };

    const qaResult = await conversationsService.askQuestionInConversation(
      owner.user,
      convId,
      { content: 'How is authentication checked?', topK: 5 },
      { aiClient: mockAiClient },
    );

    expect(capturedAiRequest.repositoryId).toBe(owner.repo._id.toString());
    expect(capturedAiRequest.userId).toBe(owner.user._id.toString());
    expect(qaResult.assistantMessage.citations).toHaveLength(1);
    expect(qaResult.assistantMessage.citations[0].filePath).toBe(
      'src/middleware/authenticate.js',
    );
    expect(qaResult.conversation.title).toBe('How is authentication checked?');
    expect(qaResult.conversation.messageCount).toBe(2);

    // Intruder cannot read or delete owner's conversation
    const intruderGet = await request(app)
      .get(`/api/conversations/${convId}`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderGet.status).toBe(404);

    // Owner fetches full message thread
    const ownerGet = await request(app)
      .get(`/api/conversations/${convId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerGet.status).toBe(200);
    expect(ownerGet.body.data.messages).toHaveLength(2);

    // Owner deletes conversation and cascade removes messages
    const delRes = await request(app)
      .delete(`/api/conversations/${convId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(delRes.status).toBe(200);
    expect(await Message.countDocuments({ conversationId: convId })).toBe(0);
  });

  it('streams SSE token chunks and persists assistant message + citations on done', async () => {
    const owner = await registerWithRepo('sse-owner@example.com', 'completed', 4199);
    const convRes = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ repositoryId: owner.repo._id.toString() });
    const convId = convRes.body.data.conversation.id;

    const sseFrames = [
      'event: token\ndata: {"event":"token","text":"Tokens "}\n\n',
      'event: token\ndata: {"event":"token","text":"verify cleanly."}\n\n',
      'event: done\ndata: {"event":"done","citations":[{"file_path":"src/auth.js","start_line":1,"end_line":10,"score":0.9,"snippet":"verify()"}],"provider":"openrouter","model":"openrouter/free","latency_ms":210}\n\n',
    ];

    const written = [];
    let ended = false;
    const mockRes = {
      statusCode: 0,
      headers: {},
      status(code) {
        this.statusCode = code;
        return this;
      },
      setHeader(k, v) {
        this.headers[k] = v;
      },
      flushHeaders() {},
      write(chunk) {
        written.push(chunk);
      },
      end() {
        ended = true;
      },
    };

    await conversationsService.streamQuestionInConversation(
      owner.user,
      convId,
      { content: 'How do tokens verify?', topK: 4 },
      mockRes,
      {
        aiClient: {
          openRagStream: async () => Readable.from(sseFrames),
        },
      },
    );

    expect(ended).toBe(true);
    expect(mockRes.headers['Content-Type']).toBe('text/event-stream');
    const fullOutput = written.join('');
    expect(fullOutput).toContain('event: meta');
    expect(fullOutput).toContain('event: token');
    expect(fullOutput).toContain('event: done');

    const stored = await Message.find({ conversationId: convId }).sort({ createdAt: 1 });
    expect(stored).toHaveLength(2);
    expect(stored[1].content).toBe('Tokens verify cleanly.');
    expect(stored[1].citations[0].filePath).toBe('src/auth.js');
  });

  it('forwards optional branch scope to AI service during Q&A queries', async () => {
    const owner = await registerWithRepo('branch-qa@example.com', 'completed', 4205);
    let forwardedBranch = null;

    const result = await conversationsService.chatWithRepository(
      owner.user,
      {
        repositoryId: owner.repo._id.toString(),
        message: 'Check branch filter logic',
        branch: 'release/v2',
      },
      {
        aiClient: {
          queryCodebase: async (payload) => {
            forwardedBranch = payload.branch;
            return {
              answer: 'Branch-scoped answer.',
              citations: [],
              provider: 'mock',
              model: 'mock-model',
              latency_ms: 42,
            };
          },
        },
      },
    );

    expect(forwardedBranch).toBe('release/v2');
    expect(result.assistantMessage.content).toBe('Branch-scoped answer.');
  });
});
