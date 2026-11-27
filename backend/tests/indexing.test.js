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
import * as repositoryService from '../src/services/repository.service.js';

process.env.NODE_ENV = 'test';

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([User.init(), Repository.init(), IndexingJob.init()]);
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
    installationId: 777001,
    indexingStatus: 'pending',
  });

  return { token, userId, repo };
}

describe('Phase 4 Indexing Pipeline, Worker Stages & Tenant Isolation', () => {
  it('triggers indexing job, tracks stage progression, and completes repository stats', async () => {
    const { userId, repo } = await createUserAndRepo('worker-ok@example.com', 9101);
    const commitSha = 'a'.repeat(40);

    const mockGhClient = {
      getRepositoryDetails: async () => ({ headCommitSha: commitSha }),
      getRepositoryTree: async () => ({
        commitSha,
        indexableFiles: [
          { path: 'src/index.js', size: 120 },
          { path: 'src/auth.js', size: 150 },
        ],
      }),
      getFileContent: async (_inst, _owner, _name, filePath) => ({
        path: filePath,
        content: `export function handler_${filePath.includes('auth') ? 'auth' : 'main'}() { return true; }\n`,
      }),
    };

    let indexedPayload = null;
    const mockAiClient = {
      indexRepositoryFiles: async (payload) => {
        indexedPayload = payload;
        return { chunksCreated: 4 };
      },
    };

    const queuedPayloads = [];
    const triggerResult = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      {
        ghClient: mockGhClient,
        enqueueFn: async (payload) => {
          queuedPayloads.push(payload);
          return { bullJobId: 'bull-job-101', mode: 'bullmq' };
        },
        aiClient: mockAiClient,
      },
    );

    expect(triggerResult.alreadyUpToDate).toBe(false);
    expect(triggerResult.job.status).toBe('queued');
    expect(queuedPayloads).toHaveLength(1);

    // Execute worker stage pipeline using the captured queued payload
    const workerResult = await indexingService.processIndexingJob(queuedPayloads[0], {
      ghClient: mockGhClient,
      aiClient: mockAiClient,
    });

    expect(workerResult).toEqual({ filesProcessed: 2, chunksCreated: 4 });
    expect(indexedPayload.files).toHaveLength(2);
    expect(indexedPayload.userId).toBe(userId);

    const updatedRepo = await Repository.findById(repo._id);
    expect(updatedRepo.indexingStatus).toBe('completed');
    expect(updatedRepo.totalFiles).toBe(2);
    expect(updatedRepo.totalChunks).toBe(4);
    expect(updatedRepo.lastIndexedCommit).toBe(commitSha);

    // Re-triggering without force when already on the same SHA returns alreadyUpToDate
    const secondTrigger = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      {},
      {
        ghClient: mockGhClient,
        enqueueFn: async () => {
          throw new Error('Should not re-enqueue when already at HEAD SHA');
        },
      },
    );
    expect(secondTrigger.alreadyUpToDate).toBe(true);
    expect(secondTrigger.job.status).toBe('completed');
  });

  it('marks job and repository as failed when AI service or GitHub raises an error', async () => {
    const { userId, repo } = await createUserAndRepo('worker-fail@example.com', 9102);
    const commitSha = 'b'.repeat(40);

    const jobDoc = await IndexingJob.create({
      repositoryId: repo._id,
      userId,
      status: 'queued',
      stage: 'queued',
      commitSha,
    });

    const failingGh = {
      getRepositoryTree: async () => {
        throw new Error('GitHub tree rate limit exceeded');
      },
    };

    await expect(
      indexingService.processIndexingJob(
        {
          indexingJobId: jobDoc._id.toString(),
          repositoryId: repo._id.toString(),
          userId,
          installationId: 777001,
          owner: 'acme',
          name: 'service-9102',
          branch: 'main',
          commitSha,
        },
        { ghClient: failingGh },
      ),
    ).rejects.toThrow('GitHub tree rate limit exceeded');

    const failedJob = await IndexingJob.findById(jobDoc._id);
    const failedRepo = await Repository.findById(repo._id);
    expect(failedJob.status).toBe('failed');
    expect(failedJob.stage).toBe('failed');
    expect(failedJob.error).toContain('rate limit');
    expect(failedRepo.indexingStatus).toBe('failed');
  });

  it('enforces userId ownership on indexing status and job listing endpoints', async () => {
    const owner = await createUserAndRepo('owner@example.com', 9103);
    const intruder = await createUserAndRepo('intruder@example.com', 9104);

    await IndexingJob.create({
      repositoryId: owner.repo._id,
      userId: owner.userId,
      status: 'processing',
      stage: 'chunking_and_embedding',
      commitSha: 'c'.repeat(40),
      progress: { totalFiles: 10, processedFiles: 10, totalChunks: 0 },
    });

    // Owner sees their job progress
    const ownerStatus = await request(app)
      .get(`/api/repositories/${owner.repo._id}/index/status`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerStatus.status).toBe(200);
    expect(ownerStatus.body.data.job.stage).toBe('chunking_and_embedding');
    expect(ownerStatus.body.data.job.progressPercent).toBe(75);

    // Intruder querying owner's repository gets 404
    const intruderStatus = await request(app)
      .get(`/api/repositories/${owner.repo._id}/index/status`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderStatus.status).toBe(404);

    // Intruder cannot trigger indexing on owner's repository
    const intruderTrigger = await request(app)
      .post(`/api/repositories/${owner.repo._id}/index`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .send({ force: true });
    expect(intruderTrigger.status).toBe(404);

    // Job list returns only caller's own jobs
    const ownerJobs = await request(app)
      .get('/api/indexing-jobs')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerJobs.status).toBe(200);
    expect(ownerJobs.body.data.jobs).toHaveLength(1);

    const intruderJobs = await request(app)
      .get('/api/indexing-jobs')
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderJobs.status).toBe(200);
    expect(intruderJobs.body.data.jobs).toHaveLength(0);
  });

  it('tracks multi-branch indexing, merges branch lists, and scopes symbol searches by userId', async () => {
    const owner = await createUserAndRepo('multibranch@example.com', 9155);
    const intruder = await createUserAndRepo('multibranch-intruder@example.com', 9156);
    const branchSha = 'e'.repeat(40);

    const mockGh = {
      isGitHubAppConfigured: () => true,
      getRepositoryDetails: async () => ({ headCommitSha: branchSha }),
      listBranches: async () => [
        { name: 'main', commitSha: 'a'.repeat(40), isProtected: true },
        { name: 'feature/sso', commitSha: branchSha, isProtected: false },
      ],
      getRepositoryTree: async () => ({
        commitSha: branchSha,
        indexableFiles: [{ path: 'src/sso.js', size: 120 }],
      }),
      getFileContent: async () => ({
        path: 'src/sso.js',
        content: 'export function validateSsoAssertion(saml) { return Boolean(saml); }',
      }),
    };
    const mockAi = {
      indexRepositoryFiles: async () => ({ chunksCreated: 4 }),
      searchSymbols: async (args) => ({
        repositoryId: args.repositoryId,
        query: args.query,
        total: 1,
        symbols: [
          {
            filePath: 'src/sso.js',
            symbolName: 'validateSsoAssertion',
            chunkType: 'function',
            language: 'javascript',
            startLine: 1,
            endLine: 1,
            branch: args.branch || 'feature/sso',
          },
        ],
      }),
    };

    const result = await indexingService.triggerIndexing(
      owner.userId,
      owner.repo._id.toString(),
      { branch: 'feature/sso' },
      {
        ghClient: mockGh,
        aiClient: mockAi,
        enqueueFn: async (_payload, fallback) => {
          await fallback(_payload);
          return { bullJobId: 'job-sso-1' };
        },
      },
    );

    expect(result.alreadyUpToDate).toBe(false);
    expect(result.job.branch).toBe('feature/sso');

    const branchesRes = await repositoryService.getRepositoryBranches(
      owner.userId,
      owner.repo._id.toString(),
      mockGh,
    );
    expect(branchesRes.indexedBranches).toContain('feature/sso');
    const ssoBranch = branchesRes.branches.find((b) => b.name === 'feature/sso');
    expect(ssoBranch?.isIndexed).toBe(true);

    const symbolsRes = await repositoryService.searchRepositorySymbols(
      owner.userId,
      owner.repo._id.toString(),
      { query: 'validateSso', branch: 'feature/sso' },
      mockAi,
    );
    expect(symbolsRes.total).toBe(1);
    expect(symbolsRes.symbols[0].symbolName).toBe('validateSsoAssertion');

    // HTTP route strictly enforces userId ownership on branches & symbols
    const intruderBranches = await request(app)
      .get(`/api/repositories/${owner.repo._id}/branches`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderBranches.status).toBe(404);

    const intruderSymbols = await request(app)
      .get(`/api/repositories/${owner.repo._id}/symbols?q=validate`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderSymbols.status).toBe(404);

    // Owner updates repository settings (`autoPublishPrReviews`), intruder is rejected
    const patchOwner = await request(app)
      .patch(`/api/repositories/${owner.repo._id}/settings`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ autoPublishPrReviews: true });
    expect(patchOwner.status).toBe(200);
    expect(patchOwner.body.data.repository.autoPublishPrReviews).toBe(true);

    const patchIntruder = await request(app)
      .patch(`/api/repositories/${owner.repo._id}/settings`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .send({ autoPublishPrReviews: false });
    expect(patchIntruder.status).toBe(404);
  });

  it('prevents duplicate concurrent indexing jobs and handles empty repositories gracefully', async () => {
    const { userId, repo } = await createUserAndRepo('dup-empty@example.com', 9199);
    const sha = 'd'.repeat(40);

    // Seed an active processing job and mark repository as indexing
    await Repository.updateOne({ _id: repo._id }, { $set: { indexingStatus: 'indexing' } });
    await IndexingJob.create({
      repositoryId: repo._id,
      userId,
      status: 'processing',
      stage: 'fetching_files',
      commitSha: sha,
    });

    const dupResult = await indexingService.triggerIndexing(
      userId,
      repo._id.toString(),
      { force: false },
      {
        enqueueFn: async () => {
          throw new Error('Should not enqueue duplicate active indexing job');
        },
      },
    );
    expect(dupResult.alreadyInProgress).toBe(true);
    expect(dupResult.job.status).toBe('processing');

    // Empty repository completes cleanly with 0 files and 0 chunks
    const emptyJob = await IndexingJob.create({
      repositoryId: repo._id,
      userId,
      status: 'queued',
      stage: 'queued',
      commitSha: sha,
    });
    const emptyOutcome = await indexingService.processIndexingJob(
      {
        indexingJobId: emptyJob._id.toString(),
        repositoryId: repo._id.toString(),
        userId,
        installationId: null,
        owner: 'acme',
        name: 'empty-repo',
        branch: 'main',
        commitSha: sha,
      },
      {
        ghClient: {
          getRepositoryTree: async () => ({ commitSha: sha, indexableFiles: [] }),
        },
        aiClient: {
          indexRepositoryFiles: async () => {
            throw new Error('AI service should not be called for 0 indexable files');
          },
        },
      },
    );
    expect(emptyOutcome).toEqual({ filesProcessed: 0, chunksCreated: 0 });
    const repoAfterEmpty = await Repository.findById(repo._id);
    expect(repoAfterEmpty.indexingStatus).toBe('completed');
    expect(repoAfterEmpty.totalChunks).toBe(0);
  });
});
