# 09 — Background Jobs & Asynchronous Processing

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, backend engineers, and AI agents working on this repository  
> **Related Docs:** `02-SYSTEM-ARCHITECTURE.md`, `03-DATABASE-SCHEMA.md`, `04-API-SPECIFICATION.md`, `05-AI-RAG-PIPELINE.md`, `06-GITHUB-INTEGRATION.md`

---

## 1. Why Asynchronous Processing

In a typical web application, an HTTP request arrives, the server queries a database, and a JSON response is returned within 20–200 milliseconds. **Git-Analyzer** performs two core workloads that violate that fast request-response model:

1. **Repository Indexing Can Take Minutes:**
   When a developer connects a repository, the system must traverse the repository tree via the GitHub API, download hundreds or thousands of source files, parse them into code-aware chunks (functions, classes, methods), compute dense vector embeddings (e.g., 384-dimensional vectors via `all-MiniLM-L6-v2` on CPU or GPU), and upsert those vectors into Qdrant. Even a medium-sized repository (500–2,000 files) can take **30 seconds to 10+ minutes** depending on hardware and GitHub API rate limits.

2. **Pull Request Analysis Involves Multiple LLM Calls:**
   Analyzing a pull request requires fetching the PR diff and metadata from GitHub, retrieving related repository context from Qdrant for each modified file or hunk, running structured LLM prompts (via local Ollama or hosted Groq), and validating/storing the resulting findings. Local Ollama inference on developer hardware can take **15–90 seconds per PR**—and significantly longer for large multi-file PRs that require map-reduce style multi-pass analysis.

3. **Cannot Block HTTP Request-Response Cycles:**
   - Browsers, reverse proxies (Nginx), and load balancers enforce strict HTTP request timeouts (typically 30–60 seconds). Holding an HTTP connection open while indexing a repo will trigger `504 Gateway Timeout` errors.
   - GitHub webhooks expect a `2xx` HTTP acknowledgment within **10 seconds** (`POST /api/webhooks/github`); otherwise, GitHub marks the delivery as timed out and schedules duplicate redeliveries.
   - Node.js runs a single-threaded event loop; offloading orchestration and retries to dedicated workers prevents request spikes from starving interactive endpoints (like user login or RAG Q&A chat).

4. **Need Progress Tracking and Retry Capability:**
   - Users want to see live indexing feedback (e.g., `50 / 200 files processed`, current stage) rather than a spinning loader with no information.
   - External dependencies (GitHub API rate limits, temporary network blips, Ollama restarts, Qdrant connection resets) fail transiently. A job queue lets the system automatically retry failed work with exponential backoff without losing the user's request.

---

## 2. Architecture

The asynchronous processing pipeline decouples **job acceptance** (fast HTTP API in Express) from **job execution** (long-running BullMQ workers communicating with GitHub, MongoDB, and the Python FastAPI AI service).

```mermaid
flowchart LR
    Client["React Frontend / GitHub Webhook"] -->|"POST /api/repositories/:id/index<br/>or POST /api/webhooks/github"| API["Node.js Express API<br/>(:3001)"]

    API -->|"1. Create/Update record<br/>(status: queued)"| Mongo[("MongoDB<br/>repositories / indexing_jobs<br/>pull_requests / reviews")]
    API -->|"2. Enqueue job<br/>(202 Accepted)"| Redis[("Redis<br/>BullMQ Broker")]

    Redis -->|"3. Pull next job<br/>(respecting concurrency & rate limits)"| Worker["BullMQ Worker Process<br/>(backend/src/workers/)"]

    Worker -->|"4. Fetch tree / PR diff"| GitHub["GitHub App API<br/>(Octokit)"]
    Worker -->|"5. Internal HTTP<br/>POST /api/v1/index<br/>POST /api/v1/analyze-pr"| AI["Python FastAPI AI Service<br/>(:8000)"]

    AI -->|"6. Upsert / Query vectors"| Qdrant[("Qdrant<br/>code_embeddings")]
    AI -->|"7. Run inference"| LLM["Ollama (Local) / Groq"]

    Worker -->|"8. Update progress & final status<br/>(completed / failed)"| Mongo
    Client -.->|"9. Poll GET /api/repositories/:id/status"| API
```

### Key Architectural Boundaries

- **Express API (`backend/src/controllers/` & `backend/src/services/queue.service.js`)** only validates requests, writes initial MongoDB documents, enqueues jobs into Redis, and immediately returns `202 Accepted` with the `jobId`.
- **Redis** acts strictly as the **transient queue broker and state store** for BullMQ (waiting lists, active locks, delayed retry timers, and progress payloads). Durable business records live in MongoDB.
- **BullMQ Workers (`backend/src/workers/`)** execute jobs independently of HTTP requests, coordinate with GitHub (Octokit) and the AI service (`backend/src/services/ai.service.js`), and write progress and results back to MongoDB.
- **Python AI Service (`ai-service/`)** remains stateless with respect to job queues; it exposes internal REST endpoints (`POST /api/v1/index`, `POST /api/v1/analyze-pr`) called by the Node.js workers. See `02-SYSTEM-ARCHITECTURE.md` and `05-AI-RAG-PIPELINE.md` for details.

---

## 3. Technology: Redis + BullMQ

### Why BullMQ?

**BullMQ** is the standard Redis-backed distributed job queue for Node.js. It was chosen over simpler alternatives (like in-memory arrays, `node-cron`, or raw Redis `LPUSH`/`BRPOP` lists) for production reliability:

| Capability | Why It Matters in `Git-Analyzer` |
| :--- | :--- |
| **At-Least-Once Delivery & Stall Detection** | If a worker crashes mid-indexing (e.g., container OOM or restart), BullMQ detects the expired lock (stalled job) and automatically moves the job back to `waiting` for another worker. |
| **Built-in Retries & Exponential Backoff** | Declarative retry policies (`attempts`, `backoff`) handle transient GitHub or LLM failures cleanly without custom `setTimeout` loops. |
| **Structured Progress Reporting** | `job.updateProgress(data)` persists structured progress objects (e.g., `{ processedFiles: 50, totalFiles: 200 }`) so API routes can inspect live state. |
| **Job Priorities** | Allows prioritizing interactive user-triggered re-indexing or urgent PR reviews ahead of background batch syncs. |
| **Rate Limiting** | Built-in `limiter` prevents workers from hammering the GitHub API or overwhelming local Ollama/CPU resources. |
| **Dashboard Ecosystem (Bull Board)** | First-class UI integration (`@bull-board/express`) lets developers inspect waiting, active, delayed, completed, and failed jobs during development and debugging. |

### Redis as the Message Broker

Redis serves as the high-speed, in-memory persistence layer behind BullMQ:
- BullMQ uses Redis data structures (hashes, sorted sets, lists, and streams) along with atomic **Lua scripts** so state transitions (`waiting` → `active` → `completed`/`failed`) are race-condition-free even across multiple worker instances.
- **Important Redis configuration rule for BullMQ:** Redis **must** run with `maxmemory-policy noeviction` (configured in `docker/docker-compose.yml`). If Redis evicts keys under memory pressure, BullMQ job metadata and locks can be silently corrupted.
- **Required ioredis option:** BullMQ requires `maxRetriesPerRequest: null` on the `ioredis` connection used by workers so blocking Redis commands (`BZPOPMIN`, etc.) do not fail after a fixed retry count.

### Worker Deployment Model

Workers can run in two modes depending on the environment:

1. **Co-located Mode (Development / Lightweight MVP):**
   Started alongside the Express HTTP server inside the `backend` container (e.g., imported in `backend/src/app.js` or a shared bootstrap entrypoint). Easy to debug with a single `npm run dev`.
2. **Dedicated Worker Process Mode (Production / Scale-Out):**
   Run as a separate process or container (`node src/workers/index.js`) sharing the same `backend/` codebase and Docker network. This allows scaling API servers and CPU/AI-bound workers independently and ensures heavy worker memory usage never crashes the HTTP API.

---

## 4. Queue Definitions

The backend defines two primary queues in `backend/src/services/queue.service.js`:

1. `indexing-queue` — Full and incremental repository codebase indexing.
2. `pr-analysis-queue` — Automated and on-demand Pull Request review generation.

---

### 4.1 `indexing-queue`

**Purpose:** Orchestrates downloading repository source files from GitHub, triggering code-aware chunking and embedding generation in the Python AI service, storing vectors in Qdrant (`code_embeddings`), and recording job status in MongoDB (`repositories` and `indexing_jobs` collections).

#### Job Payload

```json
{
  "repositoryId": "674a1d108e12ab0012c34001",
  "userId": "674a1c808e12ab0012c33f10",
  "githubInstallationId": "54829103",
  "fullName": "octocat/git-analyzer-demo",
  "defaultBranch": "main",
  "indexingJobId": "674a1d558e12ab0012c34099",
  "trigger": "manual",
  "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3"
}
```

> **Note:** The core required fields are `repositoryId`, `userId`, `githubInstallationId`, `fullName`, and `defaultBranch`. Optional fields like `indexingJobId`, `trigger` (`"manual"` | `"webhook_push"` | `"initial"`), and `commitSha` support auditability and incremental tracking in `indexing_jobs` (see `03-DATABASE-SCHEMA.md`).

#### Worker Responsibilities

1. **Update Repository & Job Status to `"indexing"`:**
   Set `Repository.indexingStatus = "indexing"` and `IndexingJob.status = "active"` with `startedAt = new Date()` in MongoDB.
2. **Acquire Installation Token & Fetch File Manifest (GitHub App):**
   Use `github.service.js` (Octokit) with `githubInstallationId` to generate a short-lived installation token and fetch the repository file tree for `defaultBranch` (filtering out binary files, `node_modules`, build artifacts, and `.git` metadata).
3. **Call AI Service (`POST /api/v1/index`):**
   Forward repository metadata and source files (or an authenticated archive/batch stream) to the Python FastAPI service (`ai-service`) over the internal network so it can run code-aware chunking, generate `all-MiniLM-L6-v2` embeddings, and upsert into Qdrant `code_embeddings`.
4. **Track & Persist Progress:**
   Poll the AI service's indexing task progress endpoint (or process per-batch HTTP responses / callback updates) and update both BullMQ (`job.updateProgress(...)`) and the `IndexingJob` document in MongoDB (`processedFiles`, `totalFiles`, `totalChunks`).
5. **Handle Completion:**
   When all batches finish, update `Repository.indexingStatus = "completed"`, set `Repository.lastIndexedAt = new Date()`, and mark `IndexingJob.status = "completed"` with `completedAt`.
6. **Handle Failure:**
   On unrecoverable error or exhausted retries, update `Repository.indexingStatus = "failed"` and record the structured error message and stack/code on `IndexingJob.error` and `IndexingJob.status = "failed"`.

#### Queue Settings

| Setting | Value | Rationale |
| :--- | :--- | :--- |
| **Queue Name** | `indexing-queue` | Explicit queue identifier in Redis (`bull:indexing-queue:*`). |
| **Concurrency** | `2` | Prevents exhausting GitHub App API rate limits and avoids CPU/RAM contention when generating embeddings locally. |
| **Retries** | `3` attempts | Recovers from transient GitHub `502`/`429` responses, Redis/network hiccups, or temporary AI service restarts. |
| **Backoff Strategy** | Custom / Exponential (`1m`, `5m`, `15m`) | Gives GitHub rate-limit windows and overloaded local services time to recover before retrying. |
| **Timeout / Lock Duration** | `30 minutes` (`1800000 ms`) | Large repositories with thousands of files need generous execution headroom before timing out. |

> **Implementation Tip for Custom Backoff (`1m`, `5m`, `15m`):** Standard BullMQ exponential backoff (`delay * 2^(attempt-1)`) produces `1m, 2m, 4m`. To get the exact `1m → 5m → 15m` schedule, register a custom backoff strategy named `'indexingBackoff'` in the Worker `settings.backoffStrategy` (shown in Section 10).

---

### 4.2 `pr-analysis-queue`

**Purpose:** Analyzes opened or synchronized GitHub Pull Requests using the repository's indexed Qdrant context and configured LLM provider (Ollama or Groq), producing a structured `Review` document in MongoDB (and optionally posting review comments to GitHub).

#### Job Payload

```json
{
  "pullRequestId": "674a21088e12ab0012c34120",
  "repositoryId": "674a1d108e12ab0012c34001",
  "userId": "674a1c808e12ab0012c33f10",
  "githubPrNumber": 42,
  "githubInstallationId": "54829103",
  "fullName": "octocat/git-analyzer-demo",
  "headSha": "7c9e2b4d11f098a3b2c4e5f6a7b8c9d0e1f2a3b4",
  "deliveryId": "9f8e7d6c-5b4a-3210-fedc-ba9876543210"
}
```

#### Worker Responsibilities

1. **Update PR Status to `"analyzing"`:**
   Set `PullRequest.analysisStatus = "analyzing"` in MongoDB and initialize progress (`stage: "fetching_diff"`).
2. **Fetch PR Diff & Metadata from GitHub:**
   Use `github.service.js` (Octokit) to retrieve the unified diff, changed file list, PR title, and PR description for `githubPrNumber` (see `06-GITHUB-INTEGRATION.md`).
3. **Call AI Service (`POST /api/v1/analyze-pr`):**
   Send `repositoryId`, PR metadata, and changed file diffs to the Python FastAPI AI service. The AI service queries Qdrant (`code_embeddings`) for related definitions/callers and invokes the configured LLM to evaluate bugs, security issues, edge cases, and summary notes.
4. **Store `Review` Document in MongoDB:**
   Persist the AI service's structured output (executive summary, risk score, inline file/line comments, suggested fixes, model/provider metadata) into the `reviews` collection linked to `pullRequestId`.
5. **Update PR Status to `"completed"` (or `"failed"`):**
   Set `PullRequest.analysisStatus = "completed"` and record `lastAnalyzedAt` (and `headSha`). On failure after retries, set `analysisStatus = "failed"` and store the failure reason.

#### Queue Settings

| Setting | Value | Rationale |
| :--- | :--- | :--- |
| **Queue Name** | `pr-analysis-queue` | Separates fast PR reviews from heavy repository indexing jobs so PRs aren't stuck behind a 20-minute repo index. |
| **Concurrency** | `3` | PR diffs are smaller than full repositories; 3 concurrent jobs balance throughput with local Ollama/Groq concurrency limits. |
| **Retries** | `2` attempts | Handles transient LLM gateway timeouts or temporary GitHub API errors without burning excessive LLM tokens/time. |
| **Backoff Strategy** | Exponential (`30s`, `2m`) | Short cooldown between retries for transient LLM or network glitches. |
| **Timeout** | `10 minutes` (`600000 ms`) | Accommodates multi-file PR analysis on slower local Ollama models while preventing hung jobs from blocking the queue. |

---

## 5. Progress Tracking

Because indexing and PR reviews are asynchronous, the frontend needs reliable visibility into what a background worker is currently doing.

### 5.1 Updating Progress Inside the Worker

BullMQ stores progress directly on the job in Redis via `job.updateProgress(...)`. Workers should report structured progress objects (not just raw numbers) and mirror key milestones to the `IndexingJob` collection in MongoDB so history remains available even after Redis keys expire:

```javascript
// Inside indexing.worker.js
await job.updateProgress({
  stage: 'embedding',
  processedFiles: 50,
  totalFiles: 200,
  percentage: 25,
  currentFile: 'backend/src/services/queue.service.js'
});

await IndexingJob.findByIdAndUpdate(job.data.indexingJobId, {
  status: 'active',
  'progress.processedFiles': 50,
  'progress.totalFiles': 200,
  'progress.percentage': 25,
  'progress.stage': 'embedding'
});
```

Typical indexing stages:
1. `queued` (0%) — Waiting in Redis for an available worker.
2. `fetching_tree` (5%) — Listing repository files from GitHub.
3. `chunking` (15%) — Downloading batches and splitting files into AST/symbol chunks.
4. `embedding` (20%–90%) — Generating vector embeddings and upserting into Qdrant (`processedFiles / totalFiles`).
5. `finalizing` (95%) — Verifying vector counts and updating repository metadata.
6. `completed` (100%) — Ready for RAG Q&A and PR analysis.

### 5.2 Polling Endpoint (`GET /api/repositories/:id/status`)

The Express backend exposes a lightweight polling endpoint consumed by the React frontend using **TanStack Query** (`refetchInterval: 2000` while status is `queued` or `indexing`, stopping automatically once `completed` or `failed`). See `04-API-SPECIFICATION.md` for full endpoint schemas.

**Example Response (`GET /api/repositories/674a1d108e12ab0012c34001/status`):**

```json
{
  "repositoryId": "674a1d108e12ab0012c34001",
  "fullName": "octocat/git-analyzer-demo",
  "indexingStatus": "indexing",
  "lastIndexedAt": null,
  "activeJob": {
    "jobId": "repo-index-674a1d108e12ab0012c34001",
    "indexingJobId": "674a1d558e12ab0012c34099",
    "state": "active",
    "attemptsMade": 0,
    "progress": {
      "stage": "embedding",
      "processedFiles": 50,
      "totalFiles": 200,
      "percentage": 25
    },
    "startedAt": "2026-11-26T14:30:12.410Z"
  }
}
```

### 5.3 Future Enhancement: WebSockets or Server-Sent Events (SSE)

Polling every 2–3 seconds is simple, stateless, and reliable for the MVP. In a future release, the backend can subscribe to BullMQ `QueueEvents` (`queueEvents.on('progress', ...)`) and push real-time progress frames to the browser over **Server-Sent Events (`GET /api/repositories/:id/events`)** or **WebSockets**, eliminating polling overhead when many users are connected simultaneously.

---

## 6. Job Lifecycle

Every BullMQ job transitions through a well-defined state machine managed atomically in Redis.

```mermaid
stateDiagram-v2
    [*] --> Created: queue.add(name, payload, opts)
    Created --> Waiting: Ready for immediate pickup
    Created --> Delayed: Scheduled / rate-limited

    Waiting --> Active: Worker acquires job lock
    Delayed --> Active: Delay timer expires & worker picks up

    Active --> Completed: Processor resolves cleanly
    Active --> Failed: Processor throws error / timeout

    Failed --> Retry: Attempts remaining & error is transient
    Retry --> Delayed: Backoff timer set (1m, 5m, 15m)
    Delayed --> Waiting: Backoff elapsed

    Failed --> DeadLetter: Max attempts exhausted OR permanent error
    Completed --> [*]
    DeadLetter --> [*]
```

### State Definitions

- **Created / Waiting:** Job payload is serialized in Redis and waiting for a free worker slot.
- **Active:** A worker has acquired a lock on the job (`lockDuration`) and is executing the processor function while periodically renewing the lock.
- **Completed:** The processor returned successfully. BullMQ keeps a bounded history (`removeOnComplete`) for observability.
- **Failed:** The processor threw an error or exceeded its timeout.
- **Delayed / Retry:** When a failed job still has remaining retry attempts (`attemptsMade < opts.attempts`) and the error is retryable, BullMQ moves it to the `delayed` set until the backoff delay expires, then returns it to `waiting`.
- **Dead Letter (Exhausted Failed):** Once all attempts fail—or immediately on a permanent error via `UnrecoverableError`—the job stays in the `failed` set (and is recorded/forwarded to a dead-letter handler) for inspection and manual replay.

---

## 7. Idempotency

Duplicate requests are common in distributed systems: a user might double-click "Re-index Repository," or GitHub might deliver the same webhook twice due to network timeouts. Without idempotency guards, workers waste GPU/CPU cycles and risk race conditions in Qdrant.

### 7.1 Check In-Progress Indexing Before Enqueueing

Before adding a job to `indexing-queue`, the controller/service checks MongoDB and BullMQ state:

1. Query `Repository` in MongoDB: if `indexingStatus` is already `"queued"` or `"indexing"`, return `200 OK` (or `409 Conflict` with the existing `activeJob` metadata) instead of enqueueing a second job.
2. Check BullMQ directly via `await indexingQueue.getJob(deterministicJobId)`. If the job is currently in `waiting`, `active`, or `delayed` state, return the existing job reference.

### 7.2 Deterministic Job IDs Derived from `repositoryId`

BullMQ guarantees that **if a job with the same `jobId` already exists in the queue (in `waiting`, `active`, or `delayed` state), `queue.add()` will not create a duplicate.**

```javascript
const jobId = `index-repo-${repositoryId}`;

const existingJob = await indexingQueue.getJob(jobId);
if (existingJob) {
  const state = await existingJob.getState();
  if (['waiting', 'active', 'delayed'].includes(state)) {
    return existingJob;
  }
  // Remove stale completed/failed job record with the same ID before re-enqueueing
  await existingJob.remove();
}

return indexingQueue.add('index-repository', payload, {
  jobId,
  attempts: 3,
  backoff: { type: 'indexingBackoff' }
});
```

For `pr-analysis-queue`, derive the deterministic job ID from both `repositoryId`, `githubPrNumber`, and `headSha`:

```javascript
// Allows a new commit push on PR #42 to enqueue a fresh analysis,
// while deduplicating repeated webhooks for the exact same commit SHA.
const prJobId = `pr-${repositoryId}-${githubPrNumber}-${headSha.slice(0, 12)}`;
```

### 7.3 Webhook Deduplication via Delivery ID Tracking

Every GitHub webhook request includes a unique UUID header: `X-GitHub-Delivery`.

1. On `POST /api/webhooks/github`, after verifying `X-Hub-Signature-256`, extract `deliveryId = req.headers['x-github-delivery']`.
2. Perform an atomic Redis check:
   ```javascript
   // Store deliveryId in Redis with a 24-hour TTL; 'NX' returns null if already seen
   const isNewDelivery = await redis.set(
     `webhook:delivery:${deliveryId}`,
     'processed',
     'EX',
     86400,
     'NX'
   );

   if (!isNewDelivery) {
     return res.status(200).json({ status: 'duplicate_ignored', deliveryId });
   }
   ```
3. Only if `isNewDelivery` succeeds does the API enqueue an `indexing-queue` or `pr-analysis-queue` job.

---

## 8. Error Handling

Not all failures deserve a retry. Retrying a `401 Unauthorized` or `404 Repository Not Found` error three times over 21 minutes wastes resources and delays surfacing actionable feedback to the user.

### 8.1 Transient vs. Permanent Errors

| Category | Examples | Action |
| :--- | :--- | :--- |
| **Transient Errors** (Retryable) | Network timeouts (`ECONNRESET`, `ETIMEDOUT`), GitHub `502`/`503` or secondary rate limit (`403`/`429` with `Retry-After`), AI service temporary `503` during startup, Ollama model loading timeout, Qdrant transient connection error. | Throw a standard `Error` (or custom `TransientJobError`). BullMQ automatically retries with backoff. |
| **Permanent Errors** (Non-Retryable) | GitHub App installation revoked (`401`/`403` invalid installation), repository deleted or made private without access (`404`), malformed payload (`400`/`422`), repository exceeds configured hard size limit, empty repository with zero supported source files. | Throw BullMQ's `UnrecoverableError`. BullMQ skips all remaining retry attempts and immediately moves the job to `failed`. |

#### Classifying Errors in Worker Code

```javascript
import { UnrecoverableError } from 'bullmq';

function classifyAndThrow(err) {
  const status = err.response?.status || err.statusCode;

  // Permanent failures: fail immediately without retrying
  if ([400, 401, 403, 404, 422].includes(status) && !isRateLimitError(err)) {
    throw new UnrecoverableError(`Permanent failure (${status}): ${err.message}`);
  }

  // Transient failures: let BullMQ retry with backoff
  throw err;
}

function isRateLimitError(err) {
  const status = err.response?.status || err.statusCode;
  const remaining = err.response?.headers?.['x-ratelimit-remaining'];
  return status === 429 || (status === 403 && remaining === '0');
}
```

### 8.2 Dead Letter Queue (DLQ) for Repeatedly Failed Jobs

When a job exhausts all retry attempts (or throws `UnrecoverableError`), the worker's `failed` event handler checks whether the job has reached its final failure state (`job.attemptsMade >= (job.opts.attempts || 1)` or `err instanceof UnrecoverableError`):

1. **Mark MongoDB State as Failed:** Update `Repository.indexingStatus = "failed"` (or `PullRequest.analysisStatus = "failed"`) and save `errorCode`, `errorMessage`, and `failedAt` on `IndexingJob`.
2. **Move / Copy Snapshot to `dead-letter-queue`:** Enqueue a diagnostic record into a dedicated `dead-letter-queue` (with `removeOnComplete: false`) containing the original queue name, `jobId`, `payload`, `attemptsMade`, and stack trace so operators can inspect and replay failed jobs without blocking active queues.
3. **Retain Bounded Failed History:** Keep the last 100 failed jobs directly on the source queue (`removeOnFail: { count: 100 }`) so they remain visible in Bull Board.

### 8.3 Alerting & Logging on Persistent Failures

- Emit structured JSON logs (`logger.error({ queue, jobId, repositoryId, attemptsMade, error })`) on every final failure so container log aggregators or GitHub/CI monitors can capture them.
- In production deployments, the DLQ listener can trigger a webhook alert (Slack, Discord, or email notification) if persistent failure rates cross a threshold (e.g., > 5 DLQ jobs in 10 minutes) or if the Python AI service is unreachable across multiple jobs.

---

## 9. Monitoring

Visibility into queue health prevents silent backlogs and makes debugging background failures straightforward for student developers and operators alike.

### 9.1 BullMQ Dashboard (Bull Board) for Development

In development (and protected admin environments), mount **Bull Board** (`@bull-board/api` + `@bull-board/express`) inside the Express backend at `/admin/queues`:

```javascript
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { indexingQueue, prAnalysisQueue, deadLetterQueue } from '../services/queue.service.js';

export function setupBullBoard(app) {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_BULL_BOARD !== 'true') {
    return;
  }

  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/admin/queues');

  createBullBoard({
    queues: [
      new BullMQAdapter(indexingQueue),
      new BullMQAdapter(prAnalysisQueue),
      new BullMQAdapter(deadLetterQueue),
    ],
    serverAdapter,
  });

  app.use('/admin/queues', serverAdapter.getRouter());
}
```

> **Security Note:** Never expose `/admin/queues` publicly in production without authentication middleware (e.g., JWT admin role check or HTTP Basic Auth).

### 9.2 Key Metrics to Track

Expose a lightweight queue health summary (e.g., inside `GET /api/health/queues` or Prometheus metrics) covering:

| Metric | How It Is Measured | Healthy Target / Alert Threshold |
| :--- | :--- | :--- |
| **Job Counts per Status** | `await queue.getJobCounts('waiting', 'active', 'delayed', 'completed', 'failed')` | `waiting` remains near `0` under normal load; rising `waiting` or `delayed` indicates worker saturation or downstream outages. |
| **Average Processing Time** | `job.finishedOn - job.processedOn` recorded on `completed` events (rolling window in ms). | Indexing: 15s–5m depending on repo size; PR analysis: < 60s. Sudden spikes point to slow LLM inference or Qdrant latency. |
| **Error Rate & Retry Rate** | `failedCount / (completedCount + failedCount)` and frequency of `attemptsMade > 1`. | Error rate < 5%. Spikes above 10% indicate GitHub token issues, rate-limit exhaustion, or an unreachable AI service. |
| **Stalled Jobs** | Listen to `worker.on('stalled', (jobId) => ...)` | `0` stalled jobs; frequent stalls mean `lockDuration` is too short for the workload or workers are crashing (OOM). |

---

## 10. Worker Configuration

Below is the complete, production-structured configuration for the Redis connection, queues, and BullMQ workers in `backend/src/workers/`.

### 10.1 Shared Redis Connection (`backend/src/config/redis.js`)

```javascript
import IORedis from 'ioredis';

export const redisConnection = new IORedis(process.env.REDIS_URL || 'redis://redis:6379', {
  maxRetriesPerRequest: null, // Required by BullMQ for blocking commands
  enableReadyCheck: false,
  retryStrategy(times) {
    return Math.min(times * 200, 5000);
  },
});
```

### 10.2 Queue Producers (`backend/src/services/queue.service.js`)

```javascript
import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis.js';

export const indexingQueue = new Queue('indexing-queue', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'indexingBackoff' },
    removeOnComplete: { count: 200, age: 86400 }, // Keep last 200 or 24h
    removeOnFail: { count: 100 },
  },
});

export const prAnalysisQueue = new Queue('pr-analysis-queue', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'exponential', delay: 30_000 }, // 30s, then 60s
    removeOnComplete: { count: 200, age: 86400 },
    removeOnFail: { count: 100 },
  },
});

export const deadLetterQueue = new Queue('dead-letter-queue', {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: false,
    removeOnFail: false,
  },
});
```

### 10.3 Indexing & PR Analysis Workers (`backend/src/workers/index.js`)

```javascript
import { Worker, UnrecoverableError } from 'bullmq';
import { redisConnection } from '../config/redis.js';
import { deadLetterQueue } from '../services/queue.service.js';
import { processIndexingJob } from './indexing.processor.js';
import { processPrAnalysisJob } from './prAnalysis.processor.js';

// Custom backoff schedule matching 1m -> 5m -> 15m
const INDEXING_BACKOFF_DELAYS_MS = [
  1 * 60 * 1000,   // Attempt 1 retry: 1 minute
  5 * 60 * 1000,   // Attempt 2 retry: 5 minutes
  15 * 60 * 1000,  // Attempt 3 retry: 15 minutes
];

const indexingWorker = new Worker('indexing-queue', processIndexingJob, {
  connection: redisConnection,
  concurrency: 2,
  limiter: { max: 10, duration: 60000 },
  lockDuration: 30 * 60 * 1000, // 30-minute timeout / lock window
  stalledInterval: 60 * 1000,   // Check for stalled jobs every 60s
  settings: {
    backoffStrategy: (attemptsMade, type) => {
      if (type === 'indexingBackoff') {
        const idx = Math.min(attemptsMade - 1, INDEXING_BACKOFF_DELAYS_MS.length - 1);
        return INDEXING_BACKOFF_DELAYS_MS[Math.max(0, idx)];
      }
      return 60 * 1000;
    },
  },
});

const prAnalysisWorker = new Worker('pr-analysis-queue', processPrAnalysisJob, {
  connection: redisConnection,
  concurrency: 3,
  limiter: { max: 20, duration: 60000 },
  lockDuration: 10 * 60 * 1000, // 10-minute timeout / lock window
  stalledInterval: 30 * 1000,
});

// Shared failure & dead-letter handler
async function handleJobFailed(queueName, job, err) {
  const maxAttempts = job?.opts?.attempts ?? 1;
  const isFinalFailure =
    err instanceof UnrecoverableError || (job && job.attemptsMade >= maxAttempts);

  console.error(`[${queueName}] Job ${job?.id} failed (attempt ${job?.attemptsMade}/${maxAttempts}):`, err.message);

  if (isFinalFailure && job) {
    await deadLetterQueue.add('failed-job', {
      sourceQueue: queueName,
      originalJobId: job.id,
      payload: job.data,
      attemptsMade: job.attemptsMade,
      errorMessage: err.message,
      stackTrace: err.stack,
      failedAt: new Date().toISOString(),
    });
  }
}

indexingWorker.on('failed', (job, err) => handleJobFailed('indexing-queue', job, err));
prAnalysisWorker.on('failed', (job, err) => handleJobFailed('pr-analysis-queue', job, err));

indexingWorker.on('stalled', (jobId) => {
  console.warn(`[indexing-queue] Job ${jobId} stalled and will be re-queued`);
});

prAnalysisWorker.on('stalled', (jobId) => {
  console.warn(`[pr-analysis-queue] Job ${jobId} stalled and will be re-queued`);
});

// Graceful shutdown ensures active jobs finish or release locks cleanly on SIGTERM
async function shutdown(signal) {
  console.log(`Received ${signal}, closing BullMQ workers gracefully...`);
  await Promise.all([indexingWorker.close(), prAnalysisWorker.close()]);
  await redisConnection.quit();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
```

### 10.4 Example Worker Processor Pattern (`backend/src/workers/indexing.processor.js`)

```javascript
import { UnrecoverableError } from 'bullmq';
import Repository from '../models/Repository.js';
import IndexingJob from '../models/IndexingJob.js';
import * as githubService from '../services/github.service.js';
import * as aiService from '../services/ai.service.js';

export async function processIndexingJob(job) {
  const { repositoryId, githubInstallationId, fullName, defaultBranch, indexingJobId } = job.data;
  const startTime = Date.now();

  try {
    await Repository.findByIdAndUpdate(repositoryId, { indexingStatus: 'indexing' });
    await IndexingJob.findByIdAndUpdate(indexingJobId, {
      status: 'active',
      startedAt: new Date(),
    });

    await job.updateProgress({ stage: 'fetching_tree', processedFiles: 0, totalFiles: 0, percentage: 5 });

    const files = await githubService.fetchIndexableFiles({
      installationId: githubInstallationId,
      fullName,
      branch: defaultBranch,
    });

    if (files.length === 0) {
      throw new UnrecoverableError(`Repository ${fullName} has no supported source files to index.`);
    }

    const totalFiles = files.length;
    await job.updateProgress({ stage: 'embedding', processedFiles: 0, totalFiles, percentage: 10 });

    // Delegate chunking, embedding, and Qdrant upsert to Python AI service in batches
    const result = await aiService.indexRepository({
      repositoryId,
      fullName,
      branch: defaultBranch,
      files,
      onBatchProgress: async (processedFiles) => {
        const percentage = Math.min(95, Math.round(10 + (processedFiles / totalFiles) * 85));
        await job.updateProgress({ stage: 'embedding', processedFiles, totalFiles, percentage });
        await IndexingJob.findByIdAndUpdate(indexingJobId, {
          'progress.processedFiles': processedFiles,
          'progress.totalFiles': totalFiles,
          'progress.percentage': percentage,
          'progress.stage': 'embedding',
        });
      },
    });

    await Repository.findByIdAndUpdate(repositoryId, {
      indexingStatus: 'completed',
      lastIndexedAt: new Date(),
    });

    await IndexingJob.findByIdAndUpdate(indexingJobId, {
      status: 'completed',
      completedAt: new Date(),
      'progress.processedFiles': totalFiles,
      'progress.totalFiles': totalFiles,
      'progress.percentage': 100,
      'progress.stage': 'completed',
      durationMs: Date.now() - startTime,
    });

    await job.updateProgress({ stage: 'completed', processedFiles: totalFiles, totalFiles, percentage: 100 });
    return result;
  } catch (err) {
    const status = err.response?.status || err.statusCode;
    const isPermanent = err instanceof UnrecoverableError || [400, 401, 403, 404, 422].includes(status);

    // Only mark the repository as failed if this is a permanent error or the final attempt
    const maxAttempts = job.opts.attempts ?? 1;
    if (isPermanent || job.attemptsMade + 1 >= maxAttempts) {
      await Repository.findByIdAndUpdate(repositoryId, { indexingStatus: 'failed' });
      await IndexingJob.findByIdAndUpdate(indexingJobId, {
        status: 'failed',
        completedAt: new Date(),
        error: err.message,
      });
    }

    if (isPermanent && !(err instanceof UnrecoverableError)) {
      throw new UnrecoverableError(err.message);
    }
    throw err;
  }
}
```

### Summary of Configuration Defaults

| Parameter | `indexing-queue` | `pr-analysis-queue` |
| :--- | :--- | :--- |
| **Concurrency** | `2` | `3` |
| **Rate Limiter** | `10` jobs / `60,000 ms` | `20` jobs / `60,000 ms` |
| **Attempts** | `3` | `2` |
| **Backoff** | `1m → 5m → 15m` | `30s → 60s` (exponential) |
| **Timeout / Lock** | `30 minutes` | `10 minutes` |
| **Job ID Pattern** | `index-repo-${repositoryId}` | `pr-${repositoryId}-${githubPrNumber}-${headSha.slice(0, 12)}` |
