import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { Conversation } from '../src/models/Conversation.js';
import { IndexingJob } from '../src/models/IndexingJob.js';
import { Message } from '../src/models/Message.js';
import { Repository } from '../src/models/Repository.js';
import { User } from '../src/models/User.js';

process.env.NODE_ENV = 'test';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([
    User.init(),
    Repository.init(),
    IndexingJob.init(),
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

describe('GitAnalyzer Mongoose Schema Invariants', () => {
  it('allows multiple email/password users without email collision', async () => {
    const u1 = await User.create({
      name: 'Dev One',
      email: 'dev1@example.com',
      passwordHash: '$2b$12$placeholderhashvalue111111111111111111111111',
    });
    const u2 = await User.create({
      name: 'Dev Two',
      email: 'dev2@example.com',
      passwordHash: '$2b$12$placeholderhashvalue222222222222222222222222',
    });

    expect(u1._id).toBeDefined();
    expect(u2._id).toBeDefined();
  });

  it('enforces unique { userId, githubId } per user on Repository and derives htmlUrl', async () => {
    const userId = new mongoose.Types.ObjectId();
    const repo = await Repository.create({
      userId,
      githubId: 1001,
      fullName: 'maya-lin/taskflow-api',
      name: 'taskflow-api',
      owner: 'maya-lin',
      stars: 42,
    });

    expect(repo.htmlUrl).toBe('https://github.com/maya-lin/taskflow-api');
    expect(repo.stars).toBe(42);
    expect(repo.indexingStatus).toBe('pending');

    await expect(
      Repository.create({
        userId,
        githubId: 1001,
        fullName: 'maya-lin/taskflow-api',
        name: 'taskflow-api',
        owner: 'maya-lin',
      }),
    ).rejects.toThrow();
  });

  it('validates IndexingJob progress and Message embedded citations', async () => {
    const userId = new mongoose.Types.ObjectId();
    const repoId = new mongoose.Types.ObjectId();

    const job = await IndexingJob.create({
      repositoryId: repoId,
      userId,
      commitSha: 'a'.repeat(40),
      branch: 'main',
      progress: { totalFiles: 12, processedFiles: 6, totalChunks: 28 },
    });
    expect(job.status).toBe('queued');
    expect(job.progress.totalFiles).toBe(12);

    const conv = await Conversation.create({
      userId,
      repositoryId: repoId,
      title: 'How does auth work?',
    });
    const msg = await Message.create({
      conversationId: conv._id,
      role: 'assistant',
      content: 'Auth middleware checks JWTs.',
      citations: [
        {
          filePath: 'src/middleware/auth.js',
          symbolName: 'requireAuth',
          startLine: 10,
          endLine: 25,
          snippet: 'export function requireAuth() {}',
          score: 0.91,
          githubUrl: 'https://github.com/acme/demo/blob/main/src/middleware/auth.js#L10-L25',
        },
      ],
    });
    expect(msg.citations).toHaveLength(1);
    expect(msg.citations[0].githubUrl).toContain('#L10-L25');
  });
});
