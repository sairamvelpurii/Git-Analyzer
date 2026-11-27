import crypto from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { PullRequest } from '../src/models/PullRequest.js';
import { Repository } from '../src/models/Repository.js';
import { Review } from '../src/models/Review.js';
import { User } from '../src/models/User.js';
import * as pullRequestsService from '../src/services/pullRequests.service.js';

process.env.NODE_ENV = 'test';
const TEST_WEBHOOK_SECRET = 'test-webhook-hmac-secret-32chars';

let mongoServer;

beforeAll(async () => {
  process.env.GITHUB_WEBHOOK_SECRET = TEST_WEBHOOK_SECRET;
  mongoServer = await MongoMemoryServer.create();
  await connectDatabase(mongoServer.getUri());
  await Promise.all([
    User.init(),
    Repository.init(),
    PullRequest.init(),
    Review.init(),
  ]);
});

afterEach(async () => {
  pullRequestsService.clearTrackedWebhookDeliveries();
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  delete process.env.GITHUB_WEBHOOK_SECRET;
  await disconnectDatabase();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

function signPayload(rawJson) {
  return `sha256=${crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(rawJson)
    .digest('hex')}`;
}

async function seedUserAndPr(email, githubId = 6001) {
  const reg = await request(app).post('/api/auth/register').send({
    name: 'Reviewer Dev',
    email,
    password: 'Password123',
  });
  const token = reg.body.data.token;
  const userId = reg.body.data.user.id;

  const repo = await Repository.create({
    userId,
    githubId,
    fullName: `org/repo-${githubId}`,
    name: `repo-${githubId}`,
    owner: 'org',
    installationId: 333001,
    indexingStatus: 'completed',
  });

  const pr = await PullRequest.create({
    repositoryId: repo._id,
    userId,
    githubPrNumber: 12,
    title: 'Fix JWT expiration handling',
    author: 'octocat',
    baseBranch: 'main',
    headBranch: 'fix/jwt-exp',
    headSha: 'f'.repeat(40),
    state: 'open',
    url: `https://github.com/org/repo-${githubId}/pull/12`,
  });

  return { token, userId, repo, pr };
}

describe('Phase 6 Pull Request Analysis & GitHub Webhook Security', () => {
  it('rejects GitHub webhooks with missing or invalid X-Hub-Signature-256 (401)', async () => {
    const body = JSON.stringify({ zen: 'Responsive is better than fast.' });

    const missingSig = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'ping')
      .send(body);
    expect(missingSig.status).toBe(401);
    expect(missingSig.body.error.code).toBe('UNAUTHORIZED');

    const badSig = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'ping')
      .set('X-Hub-Signature-256', 'sha256=deadbeefdeadbeefdeadbeefdeadbeef')
      .send(body);
    expect(badSig.status).toBe(401);

    const validPing = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'ping')
      .set('X-GitHub-Delivery', 'deliv-ping-1')
      .set('X-Hub-Signature-256', signPayload(body))
      .send(body);
    expect(validPing.status).toBe(200);
    expect(validPing.body.data.action).toBe('pong');
  });

  it('handles pull_request webhook upsert and ignores duplicate deliveries idempotently', async () => {
    const { repo } = await seedUserAndPr('hook@example.com', 6010);

    const webhookPayload = {
      action: 'opened',
      repository: { id: 6010 },
      pull_request: {
        number: 99,
        title: 'feat: add webhook support',
        body: 'Validates HMAC signatures cleanly',
        state: 'open',
        merged: false,
        changed_files: 2,
        additions: 40,
        deletions: 4,
        html_url: 'https://github.com/org/repo-6010/pull/99',
        user: { login: 'contributor' },
        base: { ref: 'main' },
        head: { ref: 'feat/webhooks', sha: 'e'.repeat(40) },
      },
    };

    const queuedJobs = [];
    const first = await pullRequestsService.handleGitHubWebhookEvent(
      'pull_request',
      'deliv-pr-99',
      webhookPayload,
      {
        enqueuePrFn: async (jobPayload) => {
          queuedJobs.push(jobPayload);
          return { bullJobId: 'bull-pr-99', mode: 'bullmq' };
        },
      },
    );
    expect(first.statusCode).toBe(202);
    expect(queuedJobs).toHaveLength(1);
    expect(queuedJobs[0].repositoryId).toBe(repo._id.toString());

    const storedPr = await PullRequest.findOne({
      repositoryId: repo._id,
      githubPrNumber: 99,
    });
    expect(storedPr).not.toBeNull();
    expect(storedPr.analysisStatus).toBe('analyzing');

    // Re-delivering exact same X-GitHub-Delivery short-circuits without queueing twice
    const duplicate = await pullRequestsService.handleGitHubWebhookEvent(
      'pull_request',
      'deliv-pr-99',
      webhookPayload,
    );
    expect(duplicate.duplicate).toBe(true);
    expect(queuedJobs).toHaveLength(1);
  });

  it('executes PR analysis worker, stores Review with computed stats, and enforces userId ownership', async () => {
    const owner = await seedUserAndPr('pr-owner@example.com', 6020);
    const intruder = await seedUserAndPr('pr-intruder@example.com', 6021);

    const mockGhClient = {
      getPullRequestDetailsAndFiles: async () => ({
        pullRequest: {
          title: 'Fix JWT expiration handling',
          description: 'Checks token exp claim',
          headSha: owner.pr.headSha,
          state: 'open',
          changedFiles: 1,
          additions: 10,
          deletions: 2,
        },
        files: [
          {
            filename: 'src/middleware/authenticate.js',
            status: 'modified',
            additions: 10,
            deletions: 2,
            patch: '@@ -10,2 +10,5 @@\n+if (!payload.exp) throw new Error("missing exp");',
          },
        ],
      }),
    };

    const mockAiClient = {
      analyzePullRequest: async () => ({
        summary: 'Clean validation fix; one edge case around clock skew.',
        overall_risk: 'medium',
        model: 'qwen2.5-coder:7b',
        latency_ms: 810,
        findings: [
          {
            severity: 'high',
            category: 'security',
            file: 'src/middleware/authenticate.js',
            line: 11,
            title: 'Ensure clockTolerance is bounded',
            description: 'Default clock tolerance may accept slightly expired tokens.',
            suggestion: 'Set explicit clockTolerance: 5 in jwt.verify.',
            confidence: 0.88,
          },
          {
            severity: 'low',
            category: 'testing',
            file: 'src/middleware/authenticate.js',
            line: 11,
            title: 'Add expired JWT unit test',
            description: 'Covers expired token rejection.',
            suggestion: 'Add test asserting 401 when exp is past.',
            confidence: 0.82,
          },
        ],
      }),
    };

    const review = await pullRequestsService.processPrAnalysisJob(
      {
        pullRequestId: owner.pr._id.toString(),
        repositoryId: owner.repo._id.toString(),
        userId: owner.userId,
        installationId: owner.repo.installationId,
        owner: owner.repo.owner,
        name: owner.repo.name,
        githubPrNumber: owner.pr.githubPrNumber,
        headSha: owner.pr.headSha,
      },
      { ghClient: mockGhClient, aiClient: mockAiClient },
    );

    expect(review.overallRisk).toBe('medium');
    expect(review.stats).toEqual({
      total: 2,
      critical: 0,
      high: 1,
      medium: 0,
      low: 1,
    });

    const refreshedPr = await PullRequest.findById(owner.pr._id);
    expect(refreshedPr.analysisStatus).toBe('completed');

    // Intruder cannot read owner's PR or trigger review on it
    const intruderRead = await request(app)
      .get(`/api/pull-requests/${owner.pr._id}`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderRead.status).toBe(404);

    const intruderAnalyze = await request(app)
      .post(`/api/pull-requests/${owner.pr._id}/analyze`)
      .set('Authorization', `Bearer ${intruder.token}`);
    expect(intruderAnalyze.status).toBe(404);

    // Owner sees review through GET /api/pull-requests/:id/reviews
    const ownerReviews = await request(app)
      .get(`/api/pull-requests/${owner.pr._id}/reviews`)
      .set('Authorization', `Bearer ${owner.token}`);
    expect(ownerReviews.status).toBe(200);
    expect(ownerReviews.body.data.reviews).toHaveLength(1);
    expect(ownerReviews.body.data.reviews[0].findings).toHaveLength(2);
  });

  it('handles default-branch push webhooks incrementally when repository was already indexed', async () => {
    const { repo } = await seedUserAndPr('push-inc@example.com', 6099);

    let capturedIncremental = null;
    const outcome = await pullRequestsService.handleGitHubWebhookEvent(
      'push',
      'deliv-push-inc-1',
      {
        ref: 'refs/heads/main',
        after: 'd'.repeat(40),
        repository: { id: 6099 },
        commits: [
          {
            added: ['src/newFeature.js'],
            modified: ['src/existing.js', 'package-lock.json'],
            removed: ['src/legacy.js'],
          },
        ],
      },
      {
        ghClient: {
          getFileContent: async (_inst, _owner, _name, filePath) => ({
            path: filePath,
            content: `export const file = '${filePath}';\n`,
          }),
        },
        aiClient: {
          incrementalIndexRepository: async (payload) => {
            capturedIncremental = payload;
            return { totalChunks: 19 };
          },
        },
      },
    );

    expect(outcome.statusCode).toBe(202);
    expect(outcome.action).toBe('push_incremental');
    expect(outcome.incremental).toBe(1);
    expect(capturedIncremental.removedPaths).toEqual(['src/legacy.js']);
    // Lockfile skipped automatically; only source files sent
    expect(capturedIncremental.modifiedFiles.map((f) => f.path)).toEqual([
      'src/newFeature.js',
      'src/existing.js',
    ]);

    const updatedRepo = await Repository.findById(repo._id);
    expect(updatedRepo.totalChunks).toBe(19);
    expect(updatedRepo.lastIndexedCommit).toBe('d'.repeat(40));
  });

  it('publishes completed AI PR review comment back to GitHub and enforces userId ownership', async () => {
    const owner = await seedUserAndPr('publish-owner@example.com', 6120);
    const intruder = await seedUserAndPr('publish-intruder@example.com', 6121);

    const review = await Review.create({
      pullRequestId: owner.pr._id,
      repositoryId: owner.repo._id,
      userId: owner.userId,
      summary: 'Checks token validation boundary cleanly.',
      overallRisk: 'low',
      findings: [
        {
          severity: 'medium',
          category: 'security',
          file: 'src/auth.js',
          line: 14,
          title: 'Validate token audience',
          description: 'Verify aud claim when decoding JWT.',
          suggestion: 'Pass audience option to jwt.verify.',
          confidence: 0.91,
        },
      ],
      model: 'openrouter/free',
      latencyMs: 320,
    });

    let postedPayload = null;
    const published = await pullRequestsService.publishReviewToGitHub(
      owner.userId,
      owner.pr._id.toString(),
      { reviewId: review._id.toString() },
      {
        ghClient: {
          createPullRequestReview: async (_inst, _owner, _name, _num, payload) => {
            postedPayload = payload;
            return {
              id: 987654,
              htmlUrl: 'https://github.com/acme/pr-repo/pull/42#pullrequestreview-987654',
              state: 'COMMENTED',
            };
          },
        },
      },
    );

    expect(postedPayload.event).toBe('COMMENT');
    expect(postedPayload.body).toContain(
      `Git-Analyzer AI Code Review (PR #${owner.pr.githubPrNumber})`,
    );
    expect(postedPayload.body).toContain('Validate token audience');
    expect(published.publishedToGitHub).toBe(true);
    expect(published.githubReviewId).toBe(987654);

    // Intruder cannot publish owner's review via REST endpoint
    const intruderRes = await request(app)
      .post(`/api/pull-requests/${owner.pr._id}/publish`)
      .set('Authorization', `Bearer ${intruder.token}`)
      .send({ reviewId: review._id.toString() });
    expect(intruderRes.status).toBe(404);
  });

  it('auto-publishes completed PR review when repository autoPublishPrReviews is enabled', async () => {
    const owner = await seedUserAndPr('auto-pub@example.com', 6135);
    await Repository.updateOne(
      { _id: owner.repo._id },
      { $set: { autoPublishPrReviews: true } },
    );

    let autoPosted = false;
    const review = await pullRequestsService.processPrAnalysisJob(
      {
        pullRequestId: owner.pr._id.toString(),
        repositoryId: owner.repo._id.toString(),
        userId: owner.userId,
        installationId: owner.repo.installationId,
        owner: owner.repo.owner,
        name: owner.repo.name,
        githubPrNumber: owner.pr.githubPrNumber,
        headSha: owner.pr.headSha,
      },
      {
        ghClient: {
          getPullRequestDetailsAndFiles: async () => ({
            pullRequest: {
              title: 'Auto publish PR check',
              description: '',
              headSha: owner.pr.headSha,
              state: 'open',
              changedFiles: 1,
              additions: 2,
              deletions: 0,
            },
            files: [
              {
                filename: 'src/index.js',
                status: 'modified',
                additions: 2,
                deletions: 0,
                patch: '@@ -1,1 +1,3 @@\n+export const ok = true;',
              },
            ],
          }),
          createPullRequestReview: async () => {
            autoPosted = true;
            return { id: 554433, htmlUrl: 'https://github.com/acme/pr/12', state: 'COMMENTED' };
          },
        },
        aiClient: {
          analyzePullRequest: async () => ({
            summary: 'Looks good.',
            overall_risk: 'low',
            model: 'openrouter/free',
            latency_ms: 150,
            findings: [],
          }),
        },
      },
    );

    expect(autoPosted).toBe(true);
    expect(review.publishedToGitHub).toBe(true);
    expect(review.githubReviewId).toBe(554433);
  });

  it('allows triggering AI PR analysis for public repositories without installationId while still blocking GitHub comment publishing', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Public PR Analyst',
      email: 'pub-pr@example.com',
      password: 'Password123',
    });
    const userId = reg.body.data.user.id;
    const pubRepo = await Repository.create({
      userId,
      githubId: 6199,
      fullName: 'public-org/open-lib',
      name: 'open-lib',
      owner: 'public-org',
      installationId: null,
      isPrivate: false,
      indexingStatus: 'completed',
    });
    const pubPr = await PullRequest.create({
      repositoryId: pubRepo._id,
      userId,
      githubPrNumber: 5,
      title: 'Fix typo in parser',
      author: 'contributor',
      baseBranch: 'main',
      headBranch: 'fix/typo',
      headSha: 'c'.repeat(40),
      state: 'open',
      url: 'https://github.com/public-org/open-lib/pull/5',
    });

    const result = await pullRequestsService.triggerPullRequestAnalysis(
      userId,
      pubPr._id.toString(),
      {
        enqueueFn: async (payload) => {
          expect(payload.installationId).toBeNull();
          return { bullJobId: 'pub-pr-job-1', mode: 'in_process_dev' };
        },
      },
    );
    expect(result.queued).toBe(true);

    // Publishing comments to GitHub without GitHub App installation must still return 400
    await expect(
      pullRequestsService.publishReviewToGitHub(userId, pubPr._id.toString()),
    ).rejects.toThrow(/GitHub App installation/i);

    // Gracefully falls back to cached PR metadata if live GitHub PR file fetch rejects
    const detail = await pullRequestsService.getPullRequestDetail(
      userId,
      pubPr._id.toString(),
      {
        isGitHubAppConfigured: () => true,
        getPullRequestDetailsAndFiles: async () => {
          throw new Error('GitHub transient 500');
        },
      },
    );
    expect(detail.pullRequest.title).toBe('Fix typo in parser');
  });
});
