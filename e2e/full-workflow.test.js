import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const AI_DIR = path.join(ROOT_DIR, 'ai-service');

const requireFromBackend = createRequire(
  new URL('../backend/package.json', import.meta.url),
);
const { MongoMemoryServer } = requireFromBackend('mongodb-memory-server');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function resolvePythonExecutable() {
  const candidates = [
    path.join(AI_DIR, '.venv', 'Scripts', 'python.exe'),
    path.join(AI_DIR, '.venv', 'bin', 'python'),
    'python3',
    'python',
  ];
  for (const candidate of candidates) {
    if (!candidate.includes(path.sep) || fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return 'python';
}

async function waitForHealth(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      // Wait for uvicorn socket readiness
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

describe('Git-Analyzer Full-Stack E2E Workflow (Express + MongoDB + FastAPI + Qdrant + MCP)', () => {
  let aiProc;
  let mongoServer;
  let httpServer;
  let backendBaseUrl;
  let disconnectDatabase;
  let IndexingJob;
  let PullRequest;
  let Repository;
  let indexingService;
  let pullRequestsService;

  const INTERNAL_SECRET = 'e2e-internal-secret-32-chars-min';
  const WEBHOOK_SECRET = 'e2e-webhook-hmac-secret-32-chars';

  before(async () => {
    const aiPort = await getFreePort();
    const pythonBin = resolvePythonExecutable();

    aiProc = spawn(
      pythonBin,
      ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(aiPort)],
      {
        cwd: AI_DIR,
        env: {
          ...process.env,
          QDRANT_URL: ':memory:',
          EMBEDDING_PROVIDER: 'hash_fallback',
          LLM_PROVIDER: 'mock',
          AI_INTERNAL_SECRET: INTERNAL_SECRET,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    const health = await waitForHealth(`http://127.0.0.1:${aiPort}/health`, 25000);
    assert.equal(health.status, 'ok');

    const cachedMongoDir = path.join(
      ROOT_DIR,
      'backend',
      'node_modules',
      '.cache',
      'mongodb-memory-server',
    );
    mongoServer = await MongoMemoryServer.create({
      binary: {
        downloadDir: cachedMongoDir,
      },
    });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'e2e-jwt-secret-key-min-32-characters';
    process.env.GITHUB_WEBHOOK_SECRET = WEBHOOK_SECRET;
    process.env.AI_INTERNAL_SECRET = INTERNAL_SECRET;
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${aiPort}`;

    const dbMod = await import('../backend/src/config/db.js');
    disconnectDatabase = dbMod.disconnectDatabase;
    await dbMod.connectDatabase(mongoServer.getUri());

    const { User } = await import('../backend/src/models/User.js');
    ({ Repository } = await import('../backend/src/models/Repository.js'));
    ({ IndexingJob } = await import('../backend/src/models/IndexingJob.js'));
    ({ PullRequest } = await import('../backend/src/models/PullRequest.js'));
    const { Conversation } = await import('../backend/src/models/Conversation.js');
    const { Message } = await import('../backend/src/models/Message.js');
    const { Review } = await import('../backend/src/models/Review.js');
    await Promise.all([
      User.init(),
      Repository.init(),
      IndexingJob.init(),
      PullRequest.init(),
      Conversation.init(),
      Message.init(),
      Review.init(),
    ]);

    indexingService = await import('../backend/src/services/indexing.service.js');
    pullRequestsService = await import('../backend/src/services/pullRequests.service.js');
    const { default: app } = await import('../backend/src/app.js');

    await new Promise((resolve) => {
      httpServer = app.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address();
        backendBaseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    if (disconnectDatabase) {
      await disconnectDatabase();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
    if (aiProc && !aiProc.killed) {
      aiProc.kill();
    }
  });

  it('executes register -> multi-branch index -> symbol/insights -> SSE RAG -> PR review -> webhook -> MCP tools', async () => {
    // 1. Register developer account over real HTTP
    const regRes = await fetch(`${backendBaseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'E2E Engineer',
        email: 'e2e@example.edu',
        password: 'Password123',
      }),
    });
    assert.equal(regRes.status, 201);
    const regJson = await regRes.json();
    const jwt = regJson.data.token;
    const userId = regJson.data.user.id;
    assert.ok(jwt);

    // 2. Seed connected repository owned by this developer
    const headSha = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2';
    const repoDoc = await Repository.create({
      userId,
      githubId: 888001,
      fullName: 'acme/security-core',
      name: 'security-core',
      owner: 'acme',
      description: 'Webhook verification & auth core library',
      defaultBranch: 'main',
      language: 'JavaScript',
      languages: ['JavaScript'],
      isPrivate: false,
      installationId: 551100,
    });
    const repoId = repoDoc._id.toString();

    // Fixture providing repository source files cleanly while calling REAL FastAPI + Qdrant over HTTP
    const sampleRepoFiles = {
      'src/middleware/verifyWebhook.js':
        "import crypto from 'node:crypto';\n\nexport function verifyWebhookSignature(rawBody, signature, secret) {\n  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');\n  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from('sha256=' + expected));\n}\n",
      'src/services/tokenService.js':
        'export function parseBearerHeader(header) {\n  if (!header || !header.startsWith("Bearer ")) return null;\n  return header.slice(7).trim();\n}\n',
    };
    const ghFixture = {
      getRepositoryTree: async () => ({
        commitSha: headSha,
        indexableFiles: Object.keys(sampleRepoFiles).map((p) => ({
          path: p,
          size: sampleRepoFiles[p].length,
        })),
      }),
      getFileContent: async (_inst, _owner, _name, filePath) => ({
        path: filePath,
        content: sampleRepoFiles[filePath],
      }),
    };

    // 3. Index `main` branch via Express indexingService hitting REAL Python FastAPI /api/v1/index
    const jobMain = await IndexingJob.create({
      repositoryId: repoDoc._id,
      userId,
      status: 'queued',
      stage: 'queued',
      commitSha: headSha,
      branch: 'main',
    });
    await indexingService.processIndexingJob(
      {
        indexingJobId: jobMain._id.toString(),
        repositoryId: repoId,
        userId,
        installationId: repoDoc.installationId,
        owner: repoDoc.owner,
        name: repoDoc.name,
        branch: 'main',
        commitSha: headSha,
      },
      { ghClient: ghFixture },
    );

    const statusRes = await fetch(`${backendBaseUrl}/repositories/${repoId}/index/status`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.data.indexingStatus, 'completed');
    assert.equal(statusJson.data.job.progress.totalFiles, 2);

    // 4. Verify REAL AST symbol search & codebase insights through Express -> FastAPI -> Qdrant
    const symRes = await fetch(
      `${backendBaseUrl}/repositories/${repoId}/symbols?q=verifyWebhookSignature`,
      { headers: { Authorization: `Bearer ${jwt}` } },
    );
    assert.equal(symRes.status, 200);
    const symJson = await symRes.json();
    assert.equal(symJson.data.symbols[0].symbolName, 'verifyWebhookSignature');

    const insightsRes = await fetch(`${backendBaseUrl}/repositories/${repoId}/insights`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    assert.equal(insightsRes.status, 200);
    const insightsJson = await insightsRes.json();
    assert.equal(insightsJson.data.totalFiles, 2);
    assert.equal(insightsJson.data.languages[0].language, 'javascript');

    // 5. Create conversation & stream SSE tokens through Express -> REAL FastAPI Agentic RAG
    const convRes = await fetch(`${backendBaseUrl}/conversations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({ repositoryId: repoId }),
    });
    assert.equal(convRes.status, 201);
    const convId = (await convRes.json()).data.conversation.id;

    const streamRes = await fetch(`${backendBaseUrl}/conversations/${convId}/messages/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        content: 'How does verifyWebhookSignature check signatures?',
        branch: 'main',
      }),
    });
    assert.equal(streamRes.status, 200);
    const sseText = await streamRes.text();
    assert.match(sseText, /event: meta/);
    assert.match(sseText, /event: token/);
    assert.match(sseText, /event: done/);

    // Verify persisted MongoDB message includes citations + multi-step Agentic RAG trace
    const histRes = await fetch(`${backendBaseUrl}/conversations/${convId}`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    assert.equal(histRes.status, 200);
    const histJson = await histRes.json();
    assert.equal(histJson.data.messages.length, 2);
    const assistantMsg = histJson.data.messages[1];
    assert.ok(assistantMsg.citations.length >= 1);
    assert.equal(assistantMsg.citations[0].filePath, 'src/middleware/verifyWebhook.js');
    assert.ok(assistantMsg.metadata.agentTrace.includes('symbol_tracer'));

    // 6. Execute PR analysis via REAL FastAPI /api/v1/analyze-pr + Qdrant surrounding context
    const prDoc = await PullRequest.create({
      repositoryId: repoDoc._id,
      userId,
      githubPrNumber: 101,
      title: 'chore: update webhook secret parser',
      author: 'e2e-dev',
      baseBranch: 'main',
      headBranch: 'feat/webhook-patch',
      headSha: 'f'.repeat(40),
      state: 'open',
      url: 'https://github.com/acme/security-core/pull/101',
    });

    await pullRequestsService.processPrAnalysisJob(
      {
        pullRequestId: prDoc._id.toString(),
        repositoryId: repoId,
        userId,
        installationId: repoDoc.installationId,
        owner: repoDoc.owner,
        name: repoDoc.name,
        githubPrNumber: 101,
        headSha: prDoc.headSha,
      },
      {
        ghClient: {
          getPullRequestDetailsAndFiles: async () => ({
            pullRequest: {
              title: 'chore: update webhook secret parser',
              description: 'Ensures signature lengths match.',
              headSha: prDoc.headSha,
              state: 'open',
              changedFiles: 1,
              additions: 3,
              deletions: 1,
            },
            files: [
              {
                filename: 'src/middleware/verifyWebhook.js',
                status: 'modified',
                additions: 3,
                deletions: 1,
                patch: '@@ -3,2 +3,4 @@ export function verifyWebhookSignature(rawBody, signature, secret) {\n+  if (!signature) return false;',
              },
            ],
          }),
        },
      },
    );

    const prDetailRes = await fetch(`${backendBaseUrl}/pulls/${prDoc._id.toString()}`, {
      headers: { Authorization: `Bearer ${jwt}` },
    });
    assert.equal(prDetailRes.status, 200);
    const prDetailJson = await prDetailRes.json();
    assert.equal(prDetailJson.data.reviews.length, 1);
    assert.ok(prDetailJson.data.reviews[0].summary.length > 0);

    // 7. Verify HMAC-SHA256 webhook signature enforcement over live HTTP
    const pingBody = JSON.stringify({ zen: 'Speak plainly' });
    const sig =
      'sha256=' +
      crypto.createHmac('sha256', WEBHOOK_SECRET).update(pingBody).digest('hex');
    const hookRes = await fetch(`${backendBaseUrl}/webhooks/github`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GitHub-Event': 'ping',
        'X-GitHub-Delivery': 'e2e-deliv-ping-1',
        'X-Hub-Signature-256': sig,
      },
      body: pingBody,
    });
    assert.equal(hookRes.status, 200);

    // 8. Connect Git-Analyzer MCP Server to live Express server and execute real MCP tools
    const { GitAnalyzerApiClient } = await import('../mcp-server/src/client.js');
    const { createMcpServer } = await import('../mcp-server/src/server.js');
    const mcp = createMcpServer({
      client: new GitAnalyzerApiClient({
        baseUrl: backendBaseUrl,
        apiToken: jwt,
      }),
    });

    const mcpRepos = await mcp.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'list_repositories', arguments: {} },
    });
    assert.match(mcpRepos.result.content[0].text, /acme\/security-core/);

    const mcpSym = await mcp.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'search_symbols',
        arguments: { repositoryId: repoId, query: 'parseBearerHeader' },
      },
    });
    assert.match(mcpSym.result.content[0].text, /parseBearerHeader/);

    const mcpQa = await mcp.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'search_codebase',
        arguments: {
          repositoryId: repoId,
          question: 'Where is verifyWebhookSignature defined?',
          branch: 'main',
        },
      },
    });
    assert.match(mcpQa.result.content[0].text, /src\/middleware\/verifyWebhook\.js/);
  });
});
