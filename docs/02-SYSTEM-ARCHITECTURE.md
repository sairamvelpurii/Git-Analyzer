# 02 — System Architecture

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Developers, student engineers, and AI agents working on this repository  
> **Related Docs:** `01-PROJECT-OVERVIEW.md`, `03-DATABASE-SCHEMA.md`, `04-API-SPECIFICATION.md`, `05-AI-RAG-PIPELINE.md`, `06-GITHUB-INTEGRATION.md`, `07-DEPLOYMENT-GUIDE.md`

---

## 1. Architecture Overview

The **AI Codebase & Pull Request Analyzer** uses a **three-service modular monorepo architecture** backed by three specialized data stores (MongoDB, Qdrant, and Redis) and a pluggable LLM inference layer (Ollama locally, Groq optionally in the cloud).

The three runtime services are:

1. **Frontend (`frontend/`)** — A React + TypeScript Single Page Application (SPA) served by Vite (`port 5173`) in development and by Nginx (`port 80`) in production.
2. **Backend (`backend/`)** — A Node.js + Express.js API gateway and orchestration service (`port 3001`) responsible for authentication, GitHub App integration, webhook ingestion, MongoDB persistence, and BullMQ background job queuing.
3. **AI Service (`ai-service/`)** — A Python + FastAPI service (`port 8000`) dedicated to code-aware chunking, embedding generation, Qdrant vector search, Retrieval-Augmented Generation (RAG), and automated Pull Request analysis.

### Why This Architecture (Modular Monorepo vs. Monolith vs. Microservices)?

Choosing an architecture is a trade-off between **language-ecosystem strengths**, **operational simplicity**, and **team velocity**.

| Architecture Option | Why It Was Chosen or Rejected |
| :--- | :--- |
| **Three-Service Modular Monorepo (Chosen)** | Combines Node.js (best-in-class async web I/O, Octokit GitHub App SDK, and BullMQ queues) with Python (dominant AI/ML ecosystem: FastAPI, LangChain, LangGraph, tree-sitter/AST parsers, embedding models, and the Qdrant client) inside a single Git repository (`/frontend`, `/backend`, `/ai-service`, `/docker`, `/docs`). One `docker compose up` starts the whole system. |
| **Single-Language Monolith (Rejected)** | A pure Node.js backend lacks mature local embedding libraries, AST/code-chunking tooling, and LangGraph agent workflows. Conversely, a pure Python backend gives up BullMQ's battle-tested Redis queue ergonomics and the official JavaScript Octokit ecosystem. |
| **Full Microservices (Rejected)** | Splitting into 8–10 independent services (auth service, repo service, webhook service, chat service, embedding service, etc.) with separate repositories and per-service databases introduces heavy DevOps overhead (service discovery, distributed tracing, contract versioning) that slows down development without solving a real MVP bottleneck. |

---

## 2. Service Responsibilities

Each component in the system has a strictly scoped responsibility and communicates only across well-defined interfaces.

### 2.1 React Frontend (`frontend/`)

- **Runtime:** Browser SPA (Vite dev server on `:5173` in dev; static bundle served by Nginx on `:80` in prod).
- **Responsibilities:**
  - **UI Rendering & Design System:** Implements reusable primitives (`src/components/ui/`), page shells (`src/components/layout/`), and domain widgets (`src/components/features/`) styled with Tailwind CSS (`tailwind.config.ts`, `src/styles/`).
  - **Client-Side Routing:** Manages public routes (`src/pages/public/`: landing, features, about, auth callbacks) and authenticated app routes (`src/pages/app/`: dashboard, repositories, codebase chat, PR reviews) using React Router.
  - **Server-State & Caching:** Uses **TanStack Query** (`src/hooks/`, `src/services/`) for API caching, background refetching, optimistic updates, and polling long-running indexing or PR review jobs.
  - **Client State & Auth Context:** Stores UI state and JWT session metadata (`src/stores/`), attaching `Authorization: Bearer <token>` headers to every protected API request.
- **Boundaries:** The frontend **never** talks directly to MongoDB, Qdrant, Redis, Ollama, Groq, or the Python AI service. All traffic flows through the Node.js backend.

### 2.2 Node.js Backend (`backend/`)

- **Runtime:** Node.js + Express.js (`src/app.js`) on `port 3001`, plus background BullMQ worker processes (`src/workers/`).
- **Responsibilities:**
  - **API Gateway & Auth:** Issues and validates application JWTs (`src/middleware/`), manages user sessions, and enforces repository ownership/access checks before forwarding work.
  - **GitHub App Integration (`src/services/github.service.js`):** Uses **Octokit** to handle GitHub App OAuth callbacks, generate short-lived installation access tokens, list installed repositories, fetch repository trees/files, download PR diffs, and optionally post review comments back to GitHub.
  - **Webhook Ingestion:** Exposes `POST /api/webhooks/github`, validates GitHub's `X-Hub-Signature-256` HMAC-SHA256 signature, and enqueues asynchronous jobs.
  - **Persistence Gateway:** Owns all reads and writes to MongoDB via Mongoose models (`src/models/`) for the 7 core collections.
  - **Job Queue Orchestration (`src/services/queue.service.js`):** Enqueues expensive tasks (`repo-indexing`, `pr-analysis`) into Redis via BullMQ so HTTP requests return immediately.
  - **AI Service Proxy (`src/services/ai.service.js`):** Calls the Python FastAPI service over the internal network for synchronous Q&A (`/internal/rag/query`) and delegates background indexing/PR analysis from BullMQ workers.

### 2.3 Python AI Service (`ai-service/`)

- **Runtime:** Python + FastAPI (`app/main.py`) on `port 8000`.
- **Responsibilities:**
  - **Code-Aware Chunking:** Parses source files into semantic units (functions, classes, methods, and module headers) instead of arbitrary fixed-character windows, preserving file paths, symbol names, and line ranges.
  - **Embedding Generation (`app/services/embeddings.py`):** Converts code chunks and natural-language queries into dense vectors (default: `384` dimensions using `all-MiniLM-L6-v2`).
  - **Vector Retrieval (`app/services/retrieval.py`):** Upserts, deletes, and queries vectors in Qdrant's `code_embeddings` collection with metadata filters (e.g., `repo_id`, `language`, `file_path`).
  - **LLM Provider Abstraction (`app/services/llm_provider.py`):** Exposes a uniform interface for chat completions so the system can swap between **Ollama** (local, primary, zero cost) and **Groq** (optional hosted fast inference) or future providers via environment configuration.
  - **RAG Pipeline (`app/services/rag_pipeline.py`):** Orchestrates query embedding -> Qdrant top-k retrieval -> context window assembly (`app/prompts/`) -> LLM synthesis -> structured answer with file/line citations (with LangGraph planned for multi-step agentic workflows).
  - **PR Analysis (`app/services/pr_analyzer.py`):** Combines PR diffs with retrieved repository context from Qdrant to detect bugs, security risks, breaking changes, and missing tests, returning structured findings.
- **Boundaries:** The AI service is **stateless** with respect to user/session data. It does not talk to MongoDB directly, does not verify user JWTs (trusting internal calls from the Node.js backend), and is not exposed to the public internet.

### 2.4 Data Stores & Queue Infrastructure

| Store | Primary Owner | What It Stores & Why |
| :--- | :--- | :--- |
| **MongoDB** | Node.js Backend (Mongoose) | **7 collections:** `users` (accounts, GitHub App installation IDs), `repositories` (repo metadata, indexing state, default branch), `conversations` (chat threads per repo), `messages` (user questions, AI answers, source citations), `indexing_jobs` (BullMQ job tracking, progress, errors), `pull_requests` (PR metadata synced from GitHub), `reviews` (AI-generated PR summaries, severity-tagged findings, file/line suggestions). |
| **Qdrant** | Python AI Service (Qdrant Client) | **1 primary collection:** `code_embeddings` (384-dim cosine vectors by default for `all-MiniLM-L6-v2`, paired with JSON payloads containing `repo_id`, `file_path`, `language`, `symbol_name`, `symbol_type`, `start_line`, `end_line`, `commit_sha`, and raw `content`). Enables sub-50ms filtered semantic search across codebases. |
| **Redis + BullMQ** | Node.js Backend & Workers | Stores serialized job payloads, retry/backoff state, delayed job timers, and progress metadata for queues (`repo-indexing`, `pr-analysis`). Decouples slow GitHub fetches, embedding computation, and LLM calls from user-facing HTTP requests. |

**Example Qdrant Point (`code_embeddings` collection):**

```json
{
  "id": "8f14e45f-ceea-467a-9a3c-4d2e9b1a7c01",
  "vector": [0.0214, -0.0481, 0.0139, "... (384 floats total for all-MiniLM-L6-v2)"],
  "payload": {
    "repo_id": "674a1d108e12ab0012c34001",
    "file_path": "backend/src/middleware/verifyWebhook.js",
    "language": "javascript",
    "symbol_name": "verifyGithubSignature",
    "symbol_type": "function",
    "start_line": 12,
    "end_line": 34,
    "commit_sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
    "content": "export function verifyGithubSignature(req, res, next) { ... }"
  }
}
```

---

## 3. Architecture Diagrams

### 3.1 High-Level Architecture Diagram

```mermaid
flowchart TB
    User["Developer Browser"]
    GitHub["GitHub (OAuth, REST API, Webhooks)"]

    subgraph Monorepo["Git-Analyzer Runtime"]
        Frontend["React SPA Frontend (Vite / Nginx)"]
        Backend["Node.js + Express API Server"]
        Workers["BullMQ Background Workers"]
        AIService["Python + FastAPI AI Service"]
    end

    subgraph DataLayer["Data & Messaging Layer"]
        MongoDB[("MongoDB (7 App Collections)")]
        Redis[("Redis (BullMQ Job Queues)")]
        Qdrant[("Qdrant (code_embeddings)")]
    end

    subgraph LLMLayer["LLM Providers (Configurable)"]
        Ollama["Ollama (Local Primary LLM)"]
        Groq["Groq API (Optional Hosted LLM)"]
    end

    User -->|"HTTPS / REST + JWT"| Frontend
    Frontend -->|"REST API (JSON)"| Backend
    GitHub -->|"Webhooks (POST)"| Backend
    Backend -->|"GitHub App API (Octokit)"| GitHub
    Workers -->|"GitHub App API (Octokit)"| GitHub

    Backend -->|"Mongoose ODM"| MongoDB
    Backend -->|"Enqueue Jobs"| Redis
    Redis -->|"Dequeue Jobs"| Workers
    Workers -->|"Update Job & Review State"| MongoDB

    Backend -->|"Internal REST (RAG Q&A)"| AIService
    Workers -->|"Internal REST (Index / PR)"| AIService

    AIService -->|"gRPC / HTTP"| Qdrant
    AIService -->|"HTTP Inference"| Ollama
    AIService -.->|"Optional HTTPS Inference"| Groq
```

### 3.2 Service Communication Diagram (Protocols & Ports)

```mermaid
flowchart LR
    Client["Browser Client"]
    NGINX["Frontend Container (Vite :5173 dev / Nginx :80 prod)"]
    API["Node.js Express API (:3001)"]
    Worker["BullMQ Worker Process"]
    AI["Python FastAPI AI Service (:8000)"]
    Mongo[("MongoDB (:27017)")]
    Redis[("Redis (:6379)")]
    Qdrant[("Qdrant (:6333 HTTP / :6334 gRPC)")]
    Ollama["Ollama (:11434)"]
    GitHub["GitHub (:443 HTTPS)"]

    Client -->|"HTTP/HTTPS :80 or :5173"| NGINX
    NGINX -->|"HTTP REST + JWT -> :3001"| API
    GitHub -->|"HTTPS Webhook POST -> :3001"| API
    API -->|"HTTPS Octokit REST -> :443"| GitHub
    Worker -->|"HTTPS Octokit REST -> :443"| GitHub

    API -->|"Mongo Wire Protocol :27017"| Mongo
    Worker -->|"Mongo Wire Protocol :27017"| Mongo
    API -->|"RESP TCP :6379"| Redis
    Worker -->|"RESP TCP :6379"| Redis

    API -->|"Internal HTTP REST :8000 (No JWT)"| AI
    Worker -->|"Internal HTTP REST :8000 (No JWT)"| AI

    AI -->|"gRPC :6334 / HTTP :6333"| Qdrant
    AI -->|"HTTP REST :11434"| Ollama
```

### 3.3 Data Flow: Repository Indexing

Triggered when a user clicks **"Index Repository"** in the React dashboard. Because cloning/fetching files, chunking code, and computing embeddings can take seconds to minutes, this runs asynchronously through BullMQ.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend
    participant BE as Node.js API (:3001)
    participant DB as MongoDB
    participant Q as Redis / BullMQ
    participant WK as BullMQ Worker
    participant GH as GitHub App API
    participant AI as FastAPI AI Service (:8000)
    participant QD as Qdrant

    User->>FE: Clicks "Index Repository"
    FE->>BE: POST /api/repositories/:id/index (JWT)
    BE->>DB: Verify repo ownership & create indexing_jobs doc (status: "queued")
    BE->>Q: Enqueue job on "repo-indexing" queue
    BE-->>FE: 202 Accepted { jobId, status: "queued" }
    FE-->>User: Show indexing progress bar (TanStack Query polls status)

    Q->>WK: Deliver "repo-indexing" job
    WK->>DB: Update indexing_jobs (status: "processing", progress: 10)
    WK->>GH: Authenticate as GitHub App Installation (Octokit)
    WK->>GH: Fetch git tree & source file contents (skip binaries/node_modules)
    GH-->>WK: Return filtered source files + latest commit SHA

    WK->>DB: Update indexing_jobs (progress: 40)
    WK->>AI: POST /internal/index/repository { repoId, commitSha, files[] }
    AI->>AI: Run code-aware AST chunking (functions, classes, methods)
    AI->>AI: Generate 384-dim embeddings (all-MiniLM-L6-v2)
    AI->>QD: Delete stale vectors for repoId & upsert new code_embeddings
    QD-->>AI: Upsert acknowledged (vectorCount)
    AI-->>WK: 200 OK { chunksIndexed, filesProcessed }

    WK->>DB: Update repositories (status: "indexed", lastIndexedAt, commitSha)
    WK->>DB: Update indexing_jobs (status: "completed", progress: 100)
    FE->>BE: GET /api/jobs/:jobId (poll)
    BE-->>FE: { status: "completed", progress: 100 }
    FE-->>User: Display "Ready for AI Q&A"
```

### 3.4 Data Flow: AI Question Answering (RAG Pipeline)

Triggered when a user submits a natural-language question in the codebase chat view. This is a **synchronous** request-response flow (with optional streaming in future iterations).

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend
    participant BE as Node.js API (:3001)
    participant DB as MongoDB
    participant AI as FastAPI AI Service (:8000)
    participant QD as Qdrant
    participant LLM as Ollama / Groq

    User->>FE: Submits question ("How does JWT auth middleware work?")
    FE->>BE: POST /api/conversations/:id/messages { content } (JWT)
    BE->>DB: Verify user access & load recent conversation history
    BE->>DB: Save user message in "messages" collection

    BE->>AI: POST /internal/rag/query { repoId, question, history[] }
    AI->>AI: Embed question into 384-dim vector
    AI->>QD: Similarity search on "code_embeddings" (filter: repo_id == repoId, top_k=8)
    QD-->>AI: Return top code chunks + file_path + line numbers + scores
    AI->>AI: Assemble prompt (system prompt + retrieved chunks + chat history + question)
    AI->>LLM: Generate completion via configured LLM provider
    LLM-->>AI: Return grounded explanation
    AI-->>BE: 200 OK { answer, citations: [{ filePath, startLine, endLine, symbol }] }

    BE->>DB: Save assistant message + citations in "messages" collection
    BE-->>FE: 201 Created { message }
    FE-->>User: Render markdown answer with clickable code citations
```

### 3.5 Data Flow: Pull Request Analysis

Triggered automatically when GitHub sends a `pull_request` webhook (`opened`, `synchronize`, or `reopened`), or manually when a user clicks **"Re-analyze PR"** in the UI.

```mermaid
sequenceDiagram
    autonumber
    participant GH as GitHub
    participant BE as Node.js API (:3001)
    participant DB as MongoDB
    participant Q as Redis / BullMQ
    participant WK as BullMQ Worker
    participant AI as FastAPI AI Service (:8000)
    participant QD as Qdrant
    participant LLM as Ollama / Groq
    participant FE as React Frontend

    GH->>BE: POST /api/webhooks/github (X-Hub-Signature-256, event: pull_request)
    BE->>BE: Verify HMAC-SHA256 webhook signature
    BE->>DB: Upsert "pull_requests" document (status: "pending_review")
    BE->>Q: Enqueue job on "pr-analysis" queue
    BE-->>GH: 202 Accepted (returns in <100ms to prevent GitHub timeout)

    Q->>WK: Deliver "pr-analysis" job
    WK->>GH: Fetch PR metadata, changed files, and unified diff (Octokit)
    GH-->>WK: Return diff patches & file list
    WK->>AI: POST /internal/pr/analyze { repoId, prNumber, title, diff, changedFiles }

    AI->>AI: Parse diff hunks & extract modified symbols/imports
    AI->>QD: Retrieve related callers/definitions from "code_embeddings" (repo_id == repoId)
    QD-->>AI: Return surrounding codebase context
    AI->>LLM: Run structured PR review prompt (bugs, security, performance, style)
    LLM-->>AI: Return JSON findings + summary
    AI-->>WK: 200 OK { summary, riskLevel, findings[] }

    WK->>DB: Insert "reviews" document & update "pull_requests" status to "reviewed"
    Note over WK,GH: Optional: Post summary comment back to GitHub PR via Octokit
    FE->>BE: GET /api/repositories/:id/pull-requests/:prId
    BE-->>FE: Return PR metadata + AI review findings
    FE-->>User: Display inline diff findings, severity badges & summary
```

### 3.6 Deployment Architecture (Docker)

```mermaid
flowchart TB
    Internet["Internet / User Traffic"]

    subgraph DockerHost["Docker Host (docker-compose.yml)"]
        subgraph PublicNet["frontend-net (Bridge Network)"]
            Nginx["frontend container (Nginx :80 -> static React build + /api proxy)"]
        end

        subgraph InternalNet["backend-net (Internal Bridge Network)"]
            Backend["backend container (Node.js :3001)"]
            Worker["worker container (Node.js BullMQ Worker)"]
            AIService["ai-service container (Python FastAPI :8000)"]
            Mongo["mongodb container (:27017)"]
            Qdrant["qdrant container (:6333 / :6334)"]
            Redis["redis container (:6379)"]
            Ollama["ollama container (:11434)"]
        end

        subgraph Volumes["Persistent Docker Volumes"]
            VolMongo[("mongo_data")]
            VolQdrant[("qdrant_data")]
            VolRedis[("redis_data")]
            VolOllama[("ollama_models")]
        end
    end

    Internet -->|"HTTP :80 / HTTPS :443"| Nginx
    Internet -->|"Webhook POST /api/webhooks/github"| Nginx
    Nginx -->|"proxy_pass http://backend:3001"| Backend

    Backend --- Mongo
    Backend --- Redis
    Backend --- AIService
    Worker --- Mongo
    Worker --- Redis
    Worker --- AIService
    AIService --- Qdrant
    AIService --- Ollama

    Mongo --- VolMongo
    Qdrant --- VolQdrant
    Redis --- VolRedis
    Ollama --- VolOllama
```

> **Network Isolation:** In `docker/docker-compose.yml`, the `backend` container attaches to both `frontend-net` (so Nginx can reverse-proxy `/api/*` to `backend:3001`) and `backend-net` (so `backend` can reach `mongodb`, `redis`, and `ai-service`). The `frontend` container never has direct network access to the databases or `ai-service`.

---

## 4. Communication Patterns

The system intentionally separates **fast synchronous interactions** from **long-running asynchronous workloads** and **untrusted external webhooks**.

### 4.1 Synchronous Communication

#### A. Frontend -> Backend (`REST / JSON over HTTP`)
- **Transport:** HTTP/HTTPS (`http://localhost:3001/api/...` in dev, proxied via Nginx `/api/...` in prod).
- **Auth:** `Authorization: Bearer <jwt>` header on all `/api/*` routes except `/api/auth/*`, `/api/health`, and `/api/webhooks/github`.
- **Example: Asking a Question**

```http
POST /api/conversations/674a1f9c8e12ab0012c34567/messages HTTP/1.1
Host: localhost:3001
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "content": "Where are GitHub webhook signatures verified in the backend?"
}
```

#### B. Backend -> AI Service (`Internal REST / JSON`)
- **Transport:** Direct HTTP over the private Docker bridge network (`http://ai-service:8000/internal/...` in Docker, `http://localhost:8000/internal/...` locally).
- **Auth:** **No user JWT is forwarded.** Because `ai-service` is never exposed to the public network (in production only `backend` and `worker` share its internal network), service-to-service trust is enforced at the network boundary. Optionally, an internal shared secret header (`X-Internal-Secret`) can be enforced as defense-in-depth.
- **Example: Node.js Proxy (`backend/src/services/ai.service.js`)**

```javascript
// backend/src/services/ai.service.js
import axios from 'axios';

const aiClient = axios.create({
  baseURL: process.env.AI_SERVICE_URL || 'http://ai-service:8000',
  timeout: 60000, // LLM responses can take several seconds
  headers: {
    'Content-Type': 'application/json',
    'X-Internal-Secret': process.env.AI_INTERNAL_SECRET || ''
  }
});

export async function queryCodebase({ repoId, question, history }) {
  const { data } = await aiClient.post('/internal/rag/query', {
    repo_id: repoId,
    question,
    chat_history: history,
    top_k: 8
  });
  return data;
}
```

- **Example: FastAPI Response Payload (`ai-service/app/models/`)**

```json
{
  "answer": "GitHub webhook signatures are verified in `backend/src/middleware/verifyWebhook.js` using HMAC-SHA256 (`crypto.createHmac`) against `GITHUB_WEBHOOK_SECRET` with a constant-time `crypto.timingSafeEqual` check.",
  "model_used": "ollama/qwen2.5-coder:7b",
  "citations": [
    {
      "file_path": "backend/src/middleware/verifyWebhook.js",
      "symbol_name": "verifyGithubSignature",
      "start_line": 12,
      "end_line": 34,
      "score": 0.89
    }
  ],
  "latency_ms": 1420
}
```

### 4.2 Asynchronous Communication (BullMQ + Redis)

Repository indexing and PR analysis involve external GitHub API pagination, AST chunking, embedding hundreds of functions, and running multi-second LLM calls. Doing this inside an Express HTTP request would cause browser timeouts (`504 Gateway Timeout`) and GitHub webhook retries (`10s` limit).

- **Pattern:** `Express Controller -> queue.service.js -> Redis (BullMQ) -> Worker Process -> AI Service`
- **Queues:**
  - `repo-indexing`: Fetches repo files, calls `POST /internal/index/repository`, updates `repositories` and `indexing_jobs`.
  - `pr-analysis`: Fetches PR diff, calls `POST /internal/pr/analyze`, saves `reviews` document.
- **Reliability Features:**
  - **Exponential Backoff:** Transient failures (GitHub rate limit blip, temporary Ollama overload) automatically retry (`attempts: 3`, `backoff: { type: 'exponential', delay: 5000 }`).
  - **Concurrency Control:** Workers limit concurrent jobs (e.g., `concurrency: 2`) so local Ollama CPU/GPU memory is not exhausted.
  - **Progress Tracking:** Workers call `job.updateProgress(percent)` and mirror status to MongoDB's `indexing_jobs` collection for UI polling.

```javascript
// backend/src/services/queue.service.js
import { Queue } from 'bullmq';
import { redisConnection } from '../config/redis.js';

export const indexingQueue = new Queue('repo-indexing', {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 200
  }
});

export async function enqueueRepoIndexing({ jobId, repoId, installationId, owner, name, branch }) {
  return indexingQueue.add('index-repository', {
    jobId,
    repoId,
    installationId,
    owner,
    name,
    branch
  });
}
```

### 4.3 Webhook Communication (GitHub -> Backend)

GitHub delivers real-time repository events (`pull_request`, `push`, `installation`) to `POST /api/webhooks/github`.

- **Security Requirement:** Express must read the **raw request body buffer** before JSON parsing to compute an exact HMAC-SHA256 digest and compare it against `X-Hub-Signature-256` using `crypto.timingSafeEqual`.
- **Fast Ack Requirement:** GitHub expects a response within 10 seconds. The controller validates the signature, saves minimal metadata to MongoDB, enqueues a BullMQ job, and immediately returns `202 Accepted`.

```javascript
// backend/src/middleware/verifyWebhook.js
import crypto from 'crypto';

export function verifyGithubSignature(req, res, next) {
  const signature = req.get('X-Hub-Signature-256');
  const secret = process.env.GITHUB_WEBHOOK_SECRET;

  if (!signature || !secret || !req.rawBody) {
    return res.status(401).json({ error: 'Missing webhook signature or payload' });
  }

  const expected =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');

  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  if (
    sigBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
  ) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  return next();
}
```

---

## 5. Authentication & Authorization Flow

The application separates **User Authentication** (proving who is logged into the web app via JWT) from **Repository Authorization** (proving the GitHub App is allowed to read a specific repository via Installation Tokens).

### 5.1 Application JWT Authentication Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend
    participant BE as Node.js Backend
    participant DB as MongoDB

    User->>FE: Visits app / submits login or completes GitHub OAuth
    FE->>BE: POST /api/auth/login (or GET /api/auth/github/callback?code=...)
    BE->>DB: Find or create user in "users" collection
    BE->>BE: Sign JWT { sub: userId, githubId, role } (HS256, exp: 7d)
    BE-->>FE: 200 OK { token, user: { id, username, avatarUrl } }
    FE->>FE: Store JWT in auth store & attach to TanStack Query client

    User->>FE: Opens Repository Dashboard
    FE->>BE: GET /api/repositories (Authorization: Bearer <token>)
    BE->>BE: authMiddleware verifies JWT signature & expiration
    BE->>DB: Query repositories where userId == req.user.id
    DB-->>BE: Return authorized repositories
    BE-->>FE: 200 OK { repositories[] }
```

- **Authorization Checks:** Every repository, conversation, job, and PR route verifies that `resource.userId` (or `installationId` linked to the user) matches `req.user.id` from the verified JWT—preventing Insecure Direct Object Reference (IDOR) vulnerabilities.

### 5.2 GitHub App OAuth & Installation Flow

Unlike a legacy GitHub OAuth App (which asks for broad `repo` access to *every* repository a user owns), a **GitHub App** lets the user select exact repositories during installation and issues short-lived, scoped **Installation Access Tokens** (valid for 1 hour).

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend
    participant BE as Node.js Backend
    participant GH as GitHub
    participant DB as MongoDB

    User->>FE: Clicks "Connect GitHub Repositories"
    FE->>GH: Redirect to GitHub App Installation / OAuth URL
    User->>GH: Selects repositories & approves permissions (Contents: Read, PRs: Read/Write)
    GH-->>BE: Redirect to /api/auth/github/callback?code=...&installation_id=12345

    BE->>GH: Exchange "code" for user-to-server token (App Client ID + Secret)
    GH-->>BE: Return GitHub user profile + access token
    BE->>DB: Upsert user with githubId & installationIds: [12345]
    BE-->>FE: Redirect to /app/dashboard?token=<app_jwt>

    Note over BE,GH: Later, when fetching code or PR diffs:
    BE->>BE: Sign App JWT with GitHub App Private Key (RS256, exp: 10m)
    BE->>GH: POST /app/installations/12345/access_tokens (Octokit)
    GH-->>BE: Return 1-hour Installation Access Token (scoped to chosen repos)
    BE->>GH: Fetch repo files / PR diffs using Installation Token
```

---

## 6. Technology Justifications

Every stack choice prioritizes **developer learning clarity**, **free-tier/local execution**, and **production relevance**.

| Layer | Chosen Technology | Alternatives Considered | Why Chosen |
| :--- | :--- | :--- | :--- |
| **Frontend** | **React + TypeScript + Vite + Tailwind + TanStack Query** | Next.js, Vue 3, Redux Toolkit | The app is an interactive authenticated dashboard behind a dedicated Express API, so SSR (Next.js) adds complexity without SEO benefit. Vite gives instant HMR; TypeScript catches API contract bugs early; TanStack Query eliminates boilerplate for caching, polling BullMQ job status, and loading states. |
| **Backend API** | **Node.js + Express.js** | NestJS, FastAPI-only, Go | Express keeps middleware, routing, and async flows transparent for learners. Node has first-class GitHub App support (`@octokit/app`, `@octokit/rest`) and BullMQ. |
| **AI Service** | **Python + FastAPI + LangChain (LangGraph future)** | LangChain.js in Node, Flask, Django | Python is the native ecosystem for embeddings, AST code chunking, Qdrant clients, and LangChain/LangGraph. FastAPI provides automatic OpenAPI docs (`/docs`), Pydantic validation, and async endpoints. |
| **Primary DB** | **MongoDB + Mongoose** | PostgreSQL + Prisma, SQLite | Chat conversations, nested PR review findings, variable GitHub webhook payloads, and job metadata map naturally to JSON documents. Mongoose provides clean schema validation while keeping iteration fast. |
| **Vector DB** | **Qdrant** | Pinecone, Chroma, pgvector | Runs completely free in Docker (`qdrant/qdrant`), supports fast Rust-based HNSW vector search with rich JSON payload filtering (`repo_id`, `language`, `file_path`), and scales cleanly without vendor lock-in. |
| **Job Queue** | **Redis + BullMQ** | Celery + RabbitMQ, In-memory queue | BullMQ runs directly in Node.js with Redis (much lighter than RabbitMQ + Celery), supports retries, exponential backoff, rate limiting, and progress tracking out of the box. |
| **LLM Strategy** | **Ollama (local primary) + Groq (optional hosted)** | OpenAI API only, Anthropic API only | Satisfies the **free-tier first** design principle—students can run `qwen2.5-coder` or `llama3.1` locally with zero API cost, or flip an env var to use Groq's free tier when local hardware is limited. |
| **GitHub Auth** | **GitHub App** | OAuth App, Personal Access Token (PAT) | Fine-grained per-repository permissions, 1-hour auto-expiring installation tokens, higher API rate limits, and built-in webhook delivery. |
| **Code Chunking** | **Code-aware AST chunking (function/class)** | Fixed-size character/token chunks | Fixed chunks split functions mid-logic and lose symbol context. Splitting by function/class keeps complete definitions together and attaches `symbol_name`, `file_path`, and `start_line`–`end_line` for accurate citations. |

---

## 7. Scalability Considerations

The initial architecture targets a single developer or small team on one Docker host. If the platform grows to **1,000+ active users and thousands of repositories**, the following scaling strategy applies without rewriting the core architecture:

### 7.1 Horizontal Scaling Points

1. **Stateless API & AI Pods:** Both `backend` (Express) and `ai-service` (FastAPI) store no in-memory session state. Multiple replicas can run behind a load balancer (Nginx, AWS ALB, or Kubernetes Ingress).
2. **BullMQ Worker Pool:** Because indexing and PR analysis are queue-driven, you can scale `worker` containers independently of the web API. Separating `repo-indexing` workers from `pr-analysis` workers prevents large repo indexing jobs from delaying quick PR reviews.
3. **LLM Inference Bottleneck (Biggest Constraint):**
   - A single local Ollama instance processes only 1–2 concurrent generations smoothly on consumer hardware.
   - **At 1,000 users:** Route inference to a dedicated GPU inference cluster (vLLM / TGI / scaled Ollama with GPU) or switch the `llm_provider.py` abstraction to hosted Groq/OpenAI-compatible endpoints with per-user rate limiting and token budgets.
4. **Qdrant Multi-Tenancy & Indexing:**
   - Keep a shared `code_embeddings` collection with a **payload keyword index on `repo_id`** (recommended by Qdrant for multi-tenant filtering) so searches only scan vectors belonging to the target repository.
   - Enable **scalar quantization (`int8`)** to cut RAM usage by ~4x and add Qdrant distributed sharding if vector counts exceed tens of millions.
5. **MongoDB Indexes & Replica Sets:**
   - Add compound indexes on `(repoId, createdAt)` for `messages` and `pull_requests`, `(userId, updatedAt)` for `conversations`, and `(status, createdAt)` for `indexing_jobs`.
   - Move from a single MongoDB container to a managed 3-node Replica Set (e.g., MongoDB Atlas) for failover and read scaling.
6. **Streaming & Real-Time Updates:**
   - Replace TanStack Query polling (`GET /api/jobs/:id`) with **Server-Sent Events (SSE)** or WebSockets (backed by Redis Pub/Sub) to stream RAG tokens and live indexing progress directly to the browser.
7. **Incremental Re-Indexing:**
   - Instead of re-embedding an entire repository on every push, inspect the `push` webhook's `added`/`modified`/`removed` file list and re-embed only changed files using `commit_sha` and file-path deletion filters in Qdrant.

---

## 8. Development vs. Production Architecture

The `/docker` directory separates local development ergonomics (fast hot-reloading, exposed debug ports) from production hardening (minified static assets, reverse proxy, restricted network exposure).

| Aspect | Development (`docker/docker-compose.dev.yml`) | Production (`docker/docker-compose.yml`) |
| :--- | :--- | :--- |
| **Frontend Serving** | Vite dev server on `port 5173` with source bind-mounts and instant Hot Module Replacement (HMR). | Multi-stage Docker build compiles static assets into Nginx (`port 80`), which serves the SPA and reverse-proxies `/api/*` to `backend:3001`. |
| **Backend (`:3001`)** | Runs with `nodemon` / `--watch` over mounted `./backend/src`; port `3001` exposed to host for Postman/cURL testing. | Runs standard `node src/app.js` with `NODE_ENV=production`; accessed via Nginx reverse proxy rather than direct host exposure. |
| **Worker Process** | Shares code mount with backend; restarts on edit. | Runs as a dedicated container (`command: node src/workers/index.js`) with restart policy `always` and memory limits. |
| **AI Service (`:8000`)** | Runs `uvicorn app.main:app --reload` on exposed port `8000` so FastAPI Swagger UI (`/docs`) is reachable at `localhost:8000/docs`. | Runs `uvicorn` with multiple workers (`--workers 2` or Gunicorn+Uvicorn) on an **internal Docker network only** (not published to the host). |
| **LLM Provider** | Connects to local Ollama running on host (`http://host.docker.internal:11434`) or a dev Ollama container to use host GPU/CPU directly. | Connects to a dedicated `ollama` container with GPU passthrough (`deploy.resources.reservations.devices`) or Groq API via `LLM_PROVIDER=groq`. |
| **Databases** | `27017` (MongoDB), `6379` (Redis), `6333` (Qdrant Dashboard) exposed on `localhost` for GUI tools (MongoDB Compass, Qdrant Web UI). | Database ports kept strictly on the internal Docker network; data persisted on named volumes (`mongo_data`, `qdrant_data`, `redis_data`). |
| **Secrets & Config** | Local `.env` files copied from `.env.example` (root, `backend/.env.example`, `ai-service/.env.example`). | Injected at runtime via CI/CD secrets (GitHub Actions) or host environment variables; never baked into Docker images. |

### Production Nginx Routing (`docker/nginx/`)

In production, Nginx acts as the single public entry point on port `80` (or `443` behind TLS termination):

- `GET /*` -> Serves the compiled React SPA (`index.html` fallback for React Router client routes).
- `ALL /api/*` -> Proxies requests (including `POST /api/webhooks/github` and `Authorization` headers) to `http://backend:3001`.
- `ai-service`, `mongodb`, `qdrant`, and `redis` remain completely unreachable from outside the Docker network.
