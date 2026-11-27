import type {
  BranchInfo,
  CodeSymbol,
  Conversation,
  FileTreeNode,
  IndexingJob,
  Message,
  PullRequest,
  Repository,
  RepositoryInsights,
  Review,
  User,
} from '@/types';

/**
 * Phase 1 Preview Dataset (Mock Data)
 *
 * IMPORTANT: Per `docs/11-IMPLEMENTATION-ROADMAP.md`, Phase 1 builds the complete
 * React UI shell against typed placeholder fixtures matching our MongoDB/REST contracts.
 * In Phases 2–6, hooks under `src/hooks/` will swap these fixtures for live API calls.
 */

export const DEMO_USER: User = {
  id: '674a1b108e12ab0012c33f01',
  name: 'Maya Lin',
  email: 'maya.lin@example.edu',
  githubUsername: 'maya-lin',
  avatarUrl: null,
  githubConnected: true,
  installationId: 58291044,
  preferredLlmProvider: 'ollama',
  preferredLlmModel: 'qwen2.5-coder:7b',
  createdAt: '2026-11-12T10:15:00.000Z',
};

export const DEMO_REPOSITORIES: Repository[] = [
  {
    id: '674a1d108e12ab0012c34001',
    githubId: 84920112,
    fullName: 'maya-lin/taskflow-api',
    name: 'taskflow-api',
    owner: 'maya-lin',
    description:
      'Production-oriented task management REST API built with Node.js, Express, MongoDB, and BullMQ queues.',
    defaultBranch: 'main',
    indexedBranches: ['main', 'feature/webhook-replay'],
    language: 'TypeScript',
    languages: ['TypeScript', 'JavaScript', 'Dockerfile'],
    isPrivate: true,
    installationId: 58291044,
    indexingStatus: 'completed',
    lastIndexedAt: '2026-11-26T14:32:10.000Z',
    lastIndexedCommit: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3',
    totalFiles: 68,
    totalChunks: 412,
    pullRequestCount: 3,
    conversationCount: 2,
    connectedAt: '2026-11-20T09:00:00.000Z',
  },
  {
    id: '674a1d108e12ab0012c34002',
    githubId: 84920240,
    fullName: 'maya-lin/rag-eval-engine',
    name: 'rag-eval-engine',
    owner: 'maya-lin',
    description:
      'Python FastAPI evaluation harness measuring retrieval recall@k and grounded citation accuracy for code LLMs.',
    defaultBranch: 'main',
    language: 'Python',
    languages: ['Python', 'Markdown', 'YAML'],
    isPrivate: false,
    installationId: 58291044,
    indexingStatus: 'indexing',
    lastIndexedAt: null,
    lastIndexedCommit: '4e1243bd22c66e76c2ba9eddc1f91394e57f9f83',
    totalFiles: 42,
    totalChunks: 196,
    pullRequestCount: 1,
    conversationCount: 1,
    connectedAt: '2026-11-25T16:10:00.000Z',
  },
  {
    id: '674a1d108e12ab0012c34003',
    githubId: 84920399,
    fullName: 'acme-dev/checkout-worker',
    name: 'checkout-worker',
    owner: 'acme-dev',
    description:
      'Idempotent webhook consumer and payment retry worker backed by Redis streams and PostgreSQL.',
    defaultBranch: 'main',
    language: 'Go',
    languages: ['Go', 'SQL'],
    isPrivate: true,
    installationId: 58291044,
    indexingStatus: 'failed',
    lastIndexedAt: '2026-11-24T11:20:00.000Z',
    lastIndexedCommit: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b',
    totalFiles: 29,
    totalChunks: 0,
    pullRequestCount: 1,
    conversationCount: 0,
    connectedAt: '2026-11-24T11:15:00.000Z',
  },
];

export const DEMO_AVAILABLE_GITHUB_REPOS = [
  {
    githubId: 84920511,
    fullName: 'maya-lin/dev-notes-cli',
    name: 'dev-notes-cli',
    owner: 'maya-lin',
    description: 'Markdown note indexer for terminal workflows with fuzzy search.',
    language: 'Rust',
    isPrivate: false,
    defaultBranch: 'main',
  },
  {
    githubId: 84920604,
    fullName: 'maya-lin/campus-scheduler',
    name: 'campus-scheduler',
    owner: 'maya-lin',
    description: 'Full-stack course planner built with React, Prisma, and Postgres.',
    language: 'TypeScript',
    isPrivate: true,
    defaultBranch: 'main',
  },
];

export const DEMO_INDEXING_JOBS: IndexingJob[] = [
  {
    id: '674a1e048e12ab0012c34055',
    repositoryId: '674a1d108e12ab0012c34002',
    repositoryFullName: 'maya-lin/rag-eval-engine',
    status: 'processing',
    stage: 'chunking_and_embedding',
    progressPercent: 64,
    progress: {
      totalFiles: 42,
      processedFiles: 27,
      totalChunks: 196,
    },
    commitSha: '4e1243bd22c66e76c2ba9eddc1f91394e57f9f83',
    error: null,
    startedAt: '2026-11-26T14:55:00.000Z',
    completedAt: null,
    createdAt: '2026-11-26T14:54:55.000Z',
  },
];

export const DEMO_CONVERSATIONS: Conversation[] = [
  {
    id: '674a1f9c8e12ab0012c34567',
    repositoryId: '674a1d108e12ab0012c34001',
    repositoryFullName: 'maya-lin/taskflow-api',
    title: 'How are GitHub webhooks verified and queued?',
    messageCount: 2,
    lastMessageAt: '2026-11-26T14:48:12.000Z',
    createdAt: '2026-11-26T14:45:00.000Z',
  },
  {
    id: '674a1f9c8e12ab0012c34568',
    repositoryId: '674a1d108e12ab0012c34001',
    repositoryFullName: 'maya-lin/taskflow-api',
    title: 'Trace JWT authentication middleware & user scoping',
    messageCount: 2,
    lastMessageAt: '2026-11-25T19:12:00.000Z',
    createdAt: '2026-11-25T19:10:00.000Z',
  },
];

export const DEMO_MESSAGES_BY_CONVERSATION: Record<string, Message[]> = {
  '674a1f9c8e12ab0012c34567': [
    {
      id: 'msg-101',
      conversationId: '674a1f9c8e12ab0012c34567',
      role: 'user',
      content: 'How are incoming GitHub webhooks verified before background jobs run?',
      citations: [],
      createdAt: '2026-11-26T14:47:58.000Z',
    },
    {
      id: 'msg-102',
      conversationId: '674a1f9c8e12ab0012c34567',
      role: 'assistant',
      content:
        'Incoming webhooks hit `POST /api/webhooks/github` where `express.raw()` preserves exact request bytes before JSON parsing. The `verifyGithubSignature` middleware computes an HMAC-SHA256 digest using `GITHUB_WEBHOOK_SECRET` and compares it against `X-Hub-Signature-256` with `crypto.timingSafeEqual`.\n\nOnce verified, the controller checks `X-GitHub-Delivery` for idempotency and enqueues a background job into BullMQ (`taskQueue.add`) so GitHub receives `202 Accepted` within milliseconds.',
      citations: [
        {
          filePath: 'src/middleware/verifyWebhook.ts',
          symbolName: 'verifyGithubSignature',
          startLine: 6,
          endLine: 26,
          score: 0.92,
          snippet:
            "const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');\nif (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return res.status(401).end();",
        },
        {
          filePath: 'src/services/queue.service.ts',
          symbolName: 'enqueueTaskJob',
          startLine: 11,
          endLine: 24,
          score: 0.85,
          snippet:
            "export async function enqueueTaskJob(payload: TaskJobPayload) {\n  return taskQueue.add('process-webhook', payload, { attempts: 3 });\n}",
        },
      ],
      metadata: {
        model: 'ollama/qwen2.5-coder:7b',
        latencyMs: 1380,
        tokenCount: 642,
      },
      createdAt: '2026-11-26T14:48:12.000Z',
    },
  ],
  '674a1f9c8e12ab0012c34568': [
    {
      id: 'msg-201',
      conversationId: '674a1f9c8e12ab0012c34568',
      role: 'user',
      content: 'Where does JWT verification enforce userId isolation?',
      citations: [],
      createdAt: '2026-11-25T19:10:05.000Z',
    },
    {
      id: 'msg-202',
      conversationId: '674a1f9c8e12ab0012c34568',
      role: 'assistant',
      content:
        'Every protected route runs `authenticateJwt` in `src/middleware/auth.middleware.ts`, which parses the `Bearer` header, validates the signature with `JWT_SECRET`, and attaches `{ id, email }` to `req.user`. Controllers then include `userId: req.user.id` inside Mongoose queries (`findOne({ _id: req.params.id, userId: req.user.id })`) so one developer can never read another user’s repositories.',
      citations: [
        {
          filePath: 'src/middleware/auth.middleware.ts',
          symbolName: 'authenticateJwt',
          startLine: 5,
          endLine: 22,
          score: 0.9,
          snippet:
            'const decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;\nreq.user = { id: decoded.sub, email: decoded.email };',
        },
      ],
      metadata: {
        model: 'ollama/qwen2.5-coder:7b',
        latencyMs: 1190,
        tokenCount: 518,
      },
      createdAt: '2026-11-25T19:12:00.000Z',
    },
  ],
};

export const DEMO_PULL_REQUESTS: PullRequest[] = [
  {
    id: '674a21008e12ab0012c34700',
    repositoryId: '674a1d108e12ab0012c34001',
    repositoryFullName: 'maya-lin/taskflow-api',
    githubPrNumber: 14,
    title: 'feat: add Redis rate limiting on authentication endpoints',
    description:
      'Introduces sliding-window rate limiting middleware backed by Redis on /api/auth/login and /api/auth/register to mitigate credential stuffing.',
    author: 'maya-lin',
    baseBranch: 'main',
    headBranch: 'feat/auth-rate-limit',
    headSha: 'c3d91a04f1e28b7a5d0192837465abcd1234ef56',
    state: 'open',
    changedFiles: 3,
    additions: 118,
    deletions: 12,
    url: 'https://github.com/maya-lin/taskflow-api/pull/14',
    analysisStatus: 'completed',
    latestRiskLevel: 'high',
    files: [
      {
        filename: 'src/middleware/rateLimit.ts',
        status: 'added',
        additions: 64,
        deletions: 0,
        patch: `@@ -0,0 +1,28 @@
+import rateLimit from 'express-rate-limit';
+import { redisClient } from '../config/redis';
+
+export const authRateLimiter = rateLimit({
+  windowMs: 15 * 60 * 1000,
+  max: 10,
+  keyGenerator: (req) => req.ip || 'unknown',
+  handler: (_req, res) => {
+    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts' } });
+  },
+});`,
      },
      {
        filename: 'src/routes/auth.routes.ts',
        status: 'modified',
        additions: 36,
        deletions: 8,
        patch: `@@ -12,6 +12,8 @@ import { login, register } from '../controllers/auth.controller';
+import { authRateLimiter } from '../middleware/rateLimit';
+
-router.post('/login', login);
+router.post('/login', authRateLimiter, login);`,
      },
      {
        filename: 'src/app.ts',
        status: 'modified',
        additions: 18,
        deletions: 4,
      },
    ],
    lastAnalyzedAt: '2026-11-26T15:00:00.000Z',
    createdAt: '2026-11-26T12:10:00.000Z',
    updatedAt: '2026-11-26T15:00:00.000Z',
  },
  {
    id: '674a21008e12ab0012c34701',
    repositoryId: '674a1d108e12ab0012c34001',
    repositoryFullName: 'maya-lin/taskflow-api',
    githubPrNumber: 12,
    title: 'refactor: exponential backoff policy for BullMQ worker retries',
    description:
      'Configures 3 retries with exponential delay and dead-letter logging for transient Octokit 502 responses.',
    author: 'devon-k',
    baseBranch: 'main',
    headBranch: 'chore/bullmq-backoff',
    headSha: '77aa9012bc4d1189f2e10192837465abcd9988aa',
    state: 'merged',
    changedFiles: 2,
    additions: 44,
    deletions: 19,
    url: 'https://github.com/maya-lin/taskflow-api/pull/12',
    analysisStatus: 'completed',
    latestRiskLevel: 'low',
    files: [
      {
        filename: 'src/services/queue.service.ts',
        status: 'modified',
        additions: 32,
        deletions: 15,
      },
      {
        filename: 'tests/queue.test.ts',
        status: 'modified',
        additions: 12,
        deletions: 4,
      },
    ],
    lastAnalyzedAt: '2026-11-24T17:40:00.000Z',
    createdAt: '2026-11-24T16:00:00.000Z',
    updatedAt: '2026-11-24T18:05:00.000Z',
  },
  {
    id: '674a21008e12ab0012c34702',
    repositoryId: '674a1d108e12ab0012c34001',
    repositoryFullName: 'maya-lin/taskflow-api',
    githubPrNumber: 15,
    title: 'fix: tighten CORS origin allowlist for preview deployments',
    description: 'Reads CORS_ORIGIN from centralized config and rejects wildcard origins in production.',
    author: 'priya-s',
    baseBranch: 'main',
    headBranch: 'fix/cors-allowlist',
    headSha: '11223344556677889900aabbccddeeff00112233',
    state: 'open',
    changedFiles: 2,
    additions: 22,
    deletions: 6,
    url: 'https://github.com/maya-lin/taskflow-api/pull/15',
    analysisStatus: 'pending',
    lastAnalyzedAt: null,
    createdAt: '2026-11-26T18:20:00.000Z',
    updatedAt: '2026-11-26T18:20:00.000Z',
  },
];

export const DEMO_REVIEWS_BY_PR: Record<string, Review> = {
  '674a21008e12ab0012c34700': {
    id: '674a21508e12ab0012c34750',
    pullRequestId: '674a21008e12ab0012c34700',
    repositoryId: '674a1d108e12ab0012c34001',
    commitSha: 'c3d91a04f1e28b7a5d0192837465abcd1234ef56',
    summary:
      'Introduces Redis-backed sliding-window rate limiting on login and registration routes. Middleware placement is correct, but reverse-proxy IP trust is unconfigured and Redis store errors can surface as unhandled 500 responses.',
    overallRisk: 'high',
    findings: [
      {
        id: 'f-01',
        severity: 'high',
        category: 'security',
        file: 'src/middleware/rateLimit.ts',
        line: 7,
        endLine: 7,
        title: 'Unconfigured Express trust proxy collapses all clients into one bucket',
        description:
          'keyGenerator reads req.ip without setting app.set("trust proxy", 1) in src/app.ts. Behind Nginx in Docker Compose, every user shares the Nginx container IP and one attacker can lock out all logins.',
        suggestion:
          "app.set('trust proxy', 1); // In src/app.ts before mounting rateLimiters, or include normalized req.body?.email as secondary key",
        confidence: 0.91,
      },
      {
        id: 'f-02',
        severity: 'medium',
        category: 'bug',
        file: 'src/middleware/rateLimit.ts',
        line: 2,
        endLine: 11,
        title: 'Rate limiter defaults to in-memory store instead of Redis store',
        description:
          'redisClient is imported on line 2, yet no RedisStore instance is passed to rateLimit({ store: ... }). Multi-worker deployments will maintain isolated counters and redisClient remains unused.',
        suggestion:
          "import { RedisStore } from 'rate-limit-redis';\n// Pass store: new RedisStore({ sendCommand: (...args) => redisClient.call(...args) })",
        confidence: 0.94,
      },
      {
        id: 'f-03',
        severity: 'low',
        category: 'testing',
        file: 'src/routes/auth.routes.ts',
        line: 14,
        endLine: 15,
        title: 'Missing automated test verifying 429 response after threshold',
        description:
          'The login route attaches authRateLimiter, but no integration test asserts HTTP 429 behavior on the 11th failed request.',
        suggestion:
          'Add a Supertest case in tests/auth.rateLimit.test.ts sending 11 requests and asserting status === 429.',
        confidence: 0.82,
      },
    ],
    stats: {
      total: 3,
      critical: 0,
      high: 1,
      medium: 1,
      low: 1,
    },
    model: 'ollama/qwen2.5-coder:7b',
    latencyMs: 2840,
    createdAt: '2026-11-26T15:00:00.000Z',
  },
  '674a21008e12ab0012c34701': {
    id: '674a21508e12ab0012c34751',
    pullRequestId: '674a21008e12ab0012c34701',
    repositoryId: '674a1d108e12ab0012c34001',
    commitSha: '77aa9012bc4d1189f2e10192837465abcd9988aa',
    summary:
      'Clean retry policy update adding exponential backoff (5s base delay, 3 attempts) and unit tests. Only minor observation on jitter configuration.',
    overallRisk: 'low',
    findings: [
      {
        id: 'f-10',
        severity: 'low',
        category: 'performance',
        file: 'src/services/queue.service.ts',
        line: 15,
        endLine: 19,
        title: 'Consider adding small random jitter to backoff delays',
        description:
          'If GitHub API experiences a brief 502 outage, deterministic exponential retries across 50 queued jobs will hit GitHub simultaneously at t+5s and t+10s.',
        suggestion: 'Add jitter or rate-limiter options on the BullMQ Worker to smooth retry bursts.',
        confidence: 0.78,
      },
    ],
    stats: {
      total: 1,
      critical: 0,
      high: 0,
      medium: 0,
      low: 1,
    },
    model: 'ollama/qwen2.5-coder:7b',
    latencyMs: 1760,
    createdAt: '2026-11-24T17:40:00.000Z',
  },
};

export const DEMO_FILE_TREES: Record<string, FileTreeNode[]> = {
  '674a1d108e12ab0012c34001': [
    {
      name: 'src',
      path: 'src',
      type: 'directory',
      children: [
        {
          name: 'middleware',
          path: 'src/middleware',
          type: 'directory',
          children: [
            {
              name: 'auth.middleware.ts',
              path: 'src/middleware/auth.middleware.ts',
              type: 'file',
              language: 'typescript',
              sizeBytes: 940,
            },
            {
              name: 'rateLimit.ts',
              path: 'src/middleware/rateLimit.ts',
              type: 'file',
              language: 'typescript',
              sizeBytes: 620,
            },
            {
              name: 'verifyWebhook.ts',
              path: 'src/middleware/verifyWebhook.ts',
              type: 'file',
              language: 'typescript',
              sizeBytes: 1180,
            },
          ],
        },
        {
          name: 'services',
          path: 'src/services',
          type: 'directory',
          children: [
            {
              name: 'queue.service.ts',
              path: 'src/services/queue.service.ts',
              type: 'file',
              language: 'typescript',
              sizeBytes: 890,
            },
          ],
        },
        {
          name: 'routes',
          path: 'src/routes',
          type: 'directory',
          children: [
            {
              name: 'auth.routes.ts',
              path: 'src/routes/auth.routes.ts',
              type: 'file',
              language: 'typescript',
              sizeBytes: 510,
            },
          ],
        },
        {
          name: 'app.ts',
          path: 'src/app.ts',
          type: 'file',
          language: 'typescript',
          sizeBytes: 740,
        },
      ],
    },
    {
      name: 'README.md',
      path: 'README.md',
      type: 'file',
      language: 'markdown',
      sizeBytes: 1420,
    },
  ],
};

export const DEMO_FILE_CONTENTS: Record<string, { language: string; content: string }> = {
  'src/middleware/verifyWebhook.ts': {
    language: 'typescript',
    content: `import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// Verifies GitHub webhook HMAC-SHA256 signatures before JSON payload processing.
// Must run after express.raw({ type: 'application/json' }) attaches req.rawBody.
export function verifyGithubSignature(req: Request & { rawBody?: Buffer }, res: Response, next: NextFunction) {
  const signature = req.get('X-Hub-Signature-256');
  const secret = process.env.GITHUB_WEBHOOK_SECRET;

  if (!signature || !secret || !req.rawBody) {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Missing webhook signature' },
    });
  }

  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Invalid webhook signature' },
    });
  }

  return next();
}`,
  },
  'src/middleware/auth.middleware.ts': {
    language: 'typescript',
    content: `import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config/env';

export function authenticateJwt(req: Request & { user?: { id: string; email: string } }, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Missing Bearer token' },
    });
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const decoded = jwt.verify(token, config.jwtSecret) as { sub: string; email: string };
    req.user = { id: decoded.sub, email: decoded.email };
    return next();
  } catch {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Token invalid or expired' },
    });
  }
}`,
  },
  'src/middleware/rateLimit.ts': {
    language: 'typescript',
    content: `import rateLimit from 'express-rate-limit';
import { redisClient } from '../config/redis';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.ip || 'unknown',
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts' },
    });
  },
});`,
  },
  'src/services/queue.service.ts': {
    language: 'typescript',
    content: `import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis';

export interface TaskJobPayload {
  deliveryId: string;
  event: string;
  repositoryId: string;
}

export const taskQueue = new Queue('tasks', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: 100,
  },
});

export async function enqueueTaskJob(payload: TaskJobPayload) {
  return taskQueue.add('process-webhook', payload, {
    jobId: \`webhook-\${payload.deliveryId}\`,
  });
}`,
  },
  'src/routes/auth.routes.ts': {
    language: 'typescript',
    content: `import { Router } from 'express';
import { login, register, getMe } from '../controllers/auth.controller';
import { authenticateJwt } from '../middleware/auth.middleware';
import { authRateLimiter } from '../middleware/rateLimit';

const router = Router();

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.get('/me', authenticateJwt, getMe);

export default router;`,
  },
  'src/app.ts': {
    language: 'typescript',
    content: `import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/auth.routes';

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN }));
app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', authRoutes);

export default app;`,
  },
  'README.md': {
    language: 'markdown',
    content: `# taskflow-api

Task management REST API built with Node.js, Express, MongoDB, and BullMQ.

## Architecture
- \`src/middleware/\` — JWT auth, webhook HMAC verification, and rate limiting
- \`src/services/queue.service.ts\` — BullMQ job producer with exponential retries
- \`src/routes/\` — Express REST API route definitions`,
  },
};

export const DEMO_BRANCHES: BranchInfo[] = [
  { name: 'main', commitSha: 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3', isProtected: true, isDefault: true, isIndexed: true },
  { name: 'feature/webhook-replay', commitSha: 'c42d9a1234567890abcdef1234567890abcdef12', isProtected: false, isDefault: false, isIndexed: true },
  { name: 'chore/deps-update', commitSha: 'f01b2c3d4e5f60718293a4b5c6d7e8f901234567', isProtected: false, isDefault: false, isIndexed: false },
];

export const DEMO_SYMBOLS: CodeSymbol[] = [
  {
    filePath: 'src/middleware/verifyWebhook.ts',
    symbolName: 'verifyGitHubWebhook',
    chunkType: 'function',
    language: 'typescript',
    startLine: 6,
    endLine: 26,
    branch: 'main',
  },
  {
    filePath: 'src/middleware/auth.middleware.ts',
    symbolName: 'authenticateJwt',
    chunkType: 'function',
    language: 'typescript',
    startLine: 5,
    endLine: 22,
    branch: 'main',
  },
  {
    filePath: 'src/services/queue.service.ts',
    symbolName: 'enqueueTaskJob',
    chunkType: 'function',
    language: 'typescript',
    startLine: 11,
    endLine: 24,
    branch: 'main',
  },
];

export const DEMO_INSIGHTS: RepositoryInsights = {
  repositoryId: '674a1d108e12ab0012c34001',
  totalFiles: 68,
  totalChunks: 412,
  languages: [
    { language: 'typescript', files: 46, chunks: 298 },
    { language: 'javascript', files: 14, chunks: 84 },
    { language: 'dockerfile', files: 2, chunks: 10 },
    { language: 'markdown', files: 6, chunks: 20 },
  ],
  directories: [
    { directory: 'src', files: 52, chunks: 342 },
    { directory: 'tests', files: 10, chunks: 48 },
    { directory: 'docs', files: 4, chunks: 14 },
    { directory: '(root)', files: 2, chunks: 8 },
  ],
  symbolBreakdown: {
    function: 148,
    class: 24,
    method: 86,
    module: 68,
    sliding_window: 86,
  },
};
