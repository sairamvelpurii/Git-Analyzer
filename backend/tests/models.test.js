import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { Repository } from '../src/models/Repository.js';
import { Review } from '../src/models/Review.js';
import { User } from '../src/models/User.js';

process.env.NODE_ENV = 'test';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([User.init(), Repository.init(), Review.init()]);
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

describe('Phase 2 Mongoose Schema Invariants', () => {
  it('allows multiple email/password users without githubId collision', async () => {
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

  it('enforces unique { userId, githubId } per user on Repository', async () => {
    const userId = new mongoose.Types.ObjectId();
    await Repository.create({
      userId,
      githubId: 1001,
      fullName: 'maya-lin/taskflow-api',
      name: 'taskflow-api',
      owner: 'maya-lin',
      installationId: 58291044,
    });

    await expect(
      Repository.create({
        userId,
        githubId: 1001,
        fullName: 'maya-lin/taskflow-api',
        name: 'taskflow-api',
        owner: 'maya-lin',
        installationId: 58291044,
      }),
    ).rejects.toThrow();
  });

  it('computes Review stats automatically from findings[] on validation', async () => {
    const review = new Review({
      pullRequestId: new mongoose.Types.ObjectId(),
      repositoryId: new mongoose.Types.ObjectId(),
      userId: new mongoose.Types.ObjectId(),
      summary: 'Test summary',
      overallRisk: 'high',
      model: 'ollama/qwen2.5-coder:7b',
      latencyMs: 1200,
      findings: [
        {
          severity: 'critical',
          category: 'security',
          file: 'src/auth.js',
          line: 10,
          title: 'Missing signature check',
          description: 'Webhook accepts unverified payloads.',
          confidence: 0.95,
        },
        {
          severity: 'medium',
          category: 'bug',
          file: 'src/auth.js',
          line: 25,
          title: 'Unhandled null return',
          description: 'Null user crashes middleware.',
          confidence: 0.85,
        },
      ],
    });

    await review.validate();

    expect(review.stats).toEqual({
      total: 2,
      critical: 1,
      high: 0,
      medium: 1,
      low: 0,
    });
  });
});
