import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { IndexingJob } from '../src/models/IndexingJob.js';
import { Repository } from '../src/models/Repository.js';
import { User } from '../src/models/User.js';
import * as indexingService from '../src/services/indexing.service.js';
import { getVectorStoreClient, resetVectorStoreCache } from '../src/services/rag/vectorStoreClient.js';

process.env.NODE_ENV = 'test';
process.env.QDRANT_URL = ':memory:';
process.env.EMBEDDING_PROVIDER = 'hash_fallback';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([User.init(), Repository.init(), IndexingJob.init()]);
});

afterEach(async () => {
  resetVectorStoreCache();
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

async function createUserAndRepo(email, githubId = 9001) {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Test Dev',
    email,
    password: 'Password123',
  });
  const token = reg.body.data.token;
  const userId = reg.body.data.user.id;

  const repo = await Repository.create({
    userId,
    githubId,
    fullName: `acme/service-${githubId}`,
    name: `service-${githubId}`,
    owner: 'acme',
    defaultBranch: 'main',
    indexingStatus: 'pending',
  });

  return { token, userId, repo };
}

describe('GitAnalyzer In-Process Node RAG Indexing Pipeline & Isolation', () => {
  it('fetches files, chunks code, generates embeddings, stores in vector DB, and updates repo stats', async () => {
    const { userId, repo } = await createUserAndRepo('worker-ok@example.com', 9101);
    const commitSha = 'a'.repeat(40);
    const vectorStore = getVectorStoreClient();

    const mockGhClient = {
      getRepositoryDetails: async () => ({ headCommitSha: commitSha }),
      getRepositoryTree: async () => ({
        commitSha,
        truncated: false,
        tree: [
          { path: 'src/index.js', type: 'blob', size: 120 },
          { path: 'src/auth.js', type: 'blob', size: 180 },
          { path: 'node_modules/pkg/index.js', type: 'blob', size: 90 },
          { path: 'logo.png', type: 'blob', size: 400 },
        ],
      }),
      getFileContent: async (_owner, _name, filePath) => {
        if (filePath === 'src/auth.js') {
          return 'export function verifyJwtToken(token) {\n  return Boolean(token);\n}\n';
        }
        return 'export function startServer() {\n  return "listening";\n}\n';
      },
    };

    const result = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      { ghClient: mockGhClient, vectorStore, runSync: true },
    );

    expect(result.alreadyUpToDate).toBe(false);
    expect(result.job.status).toBe('completed');
    expect(result.job.stage).toBe('completed');
    expect(result.job.progress.totalFiles).toBe(2);
    expect(result.job.progress.processedFiles).toBe(2);
    expect(result.job.progress.totalChunks).toBeGreaterThanOrEqual(2);

    const updatedRepo = await Repository.findById(repo._id);
    expect(updatedRepo.indexingStatus).toBe('completed');
    expect(updatedRepo.lastIndexedCommit).toBe(commitSha);
    expect(updatedRepo.totalFiles).toBe(2);
    expect(updatedRepo.totalChunks).toBeGreaterThanOrEqual(2);

    // Re-triggering without force when commit SHA matches returns alreadyUpToDate
    const secondRun = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      { ghClient: mockGhClient, vectorStore, runSync: true },
    );
    expect(secondRun.alreadyUpToDate).toBe(true);
  });

  it('prevents duplicate concurrent indexing jobs and fails gracefully on empty repos', async () => {
    const { userId, repo } = await createUserAndRepo('dup-empty@example.com', 9202);
    const commitSha = 'c'.repeat(40);

    // Trigger without background runner so job stays active in `queued` state
    const first = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      {
        ghClient: { getRepositoryDetails: async () => ({ headCommitSha: commitSha }) },
        scheduleInBackground: false,
      },
    );
    expect(first.alreadyInProgress).toBe(false);

    const duplicate = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      {
        ghClient: { getRepositoryDetails: async () => ({ headCommitSha: commitSha }) },
        scheduleInBackground: false,
      },
    );
    expect(duplicate.alreadyInProgress).toBe(true);
    expect(duplicate.job.id).toBe(first.job.id);

    // Empty repository fails gracefully with informative error message
    await IndexingJob.deleteMany({});
    const emptyRes = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      {
        runSync: true,
        ghClient: {
          getRepositoryDetails: async () => ({ headCommitSha: commitSha }),
          getRepositoryTree: async () => ({
            commitSha,
            truncated: false,
            tree: [{ path: 'README.png', type: 'blob', size: 100 }],
          }),
          getFileContent: async () => '',
        },
      },
    );

    expect(emptyRes.job.status).toBe('failed');
    expect(emptyRes.job.error).toMatch(/No supported source code files/i);

    const failedRepo = await Repository.findById(repo._id);
    expect(failedRepo.indexingStatus).toBe('failed');
  });

  it('marks job and repo as failed when vector store raises an error', async () => {
    const { userId, repo } = await createUserAndRepo('fail-qdrant@example.com', 9303);
    const commitSha = 'd'.repeat(40);

    const res = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      {
        runSync: true,
        ghClient: {
          getRepositoryDetails: async () => ({ headCommitSha: commitSha }),
          getRepositoryTree: async () => ({
            commitSha,
            truncated: false,
            tree: [{ path: 'src/main.js', type: 'blob', size: 50 }],
          }),
          getFileContent: async () => 'export const x = 1;',
        },
        vectorStore: {
          upsertChunks: async () => {
            throw new Error('Qdrant connection refused');
          },
        },
      },
    );

    expect(res.job.status).toBe('failed');
    expect(res.job.error).toContain('Qdrant connection refused');
  });

  it('enforces userId ownership on indexing status and job listing endpoints', async () => {
    const owner = await createUserAndRepo('owner-idx@example.com', 9404);
    const intruder = await createUserAndRepo('intruder-idx@example.com', 9405);

    const statusForbidden = await request(app)
      .get(`/api/repositories/${owner.repo._id.toString()}/index-status`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(statusForbidden.status).toBe(404);

    const jobsOwner = await request(app)
      .get('/api/indexing-jobs')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(jobsOwner.status).toBe(200);
    expect(jobsOwner.body.data.jobs).toEqual([]);
  });
});
