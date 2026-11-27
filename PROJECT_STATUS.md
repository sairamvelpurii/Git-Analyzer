# Project Status — AI Codebase & Pull Request Analyzer

## Last Updated
2026-11-27

## Project Objective
Build an AI-powered developer assistant (**Git-Analyzer**) that connects to GitHub repositories via a GitHub App, understands source code via code-aware Retrieval-Augmented Generation (RAG), answers natural-language questions with exact file and line citations, and automatically analyzes pull requests using local-first LLMs.

## Current Architecture
Three-service monorepo: React SPA frontend + Node.js/Express backend + Python/FastAPI AI service, backed by MongoDB (application data), Qdrant (vector embeddings), and Redis + BullMQ (asynchronous job queues).

```mermaid
flowchart LR
    User["Developer Browser"] -->|"HTTP :5173 / :80"| FE["Frontend (React + TypeScript + Vite / Nginx)"]
    FE -->|"REST API + JWT (:3001)"| BE["Backend (Node.js + Express)"]
    GH["GitHub (App + Webhooks)"] -->|"POST /api/webhooks/github"| BE
    BE -->|"Octokit REST API"| GH
    BE -->|"Mongoose ODM"| MONGO[("MongoDB")]
    BE <-->|"BullMQ Queues"| REDIS[("Redis")]
    BE -->|"Internal REST (:8000, optional X-Internal-Secret)"| AI["AI Service (Python + FastAPI)"]
    AI -->|"HTTP (:6333)"| QDRANT[("Qdrant: code_embeddings")]
    AI -->|"Provider Abstraction"| LLM["LLM: Ollama (Primary) / Groq"]
```

- **External Boundary:** Frontend ↔ Backend uses REST over HTTP with JWT authentication (`Authorization: Bearer <token>`); GitHub → Backend webhooks are verified via HMAC-SHA256 (`X-Hub-Signature-256` with `crypto.timingSafeEqual`).
- **Internal Boundary:** Backend → AI Service runs over an internal network (`/api/v1/*`) without user JWTs, guarded optionally by `X-Internal-Secret`.
- **Data Stores:** MongoDB persists 7 collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`); Qdrant persists `code_embeddings` (384-dimensional vectors by default for `all-MiniLM-L6-v2` via `fastembed`).

See `docs/02-SYSTEM-ARCHITECTURE.md` for full architectural diagrams and trust boundaries.

## Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React, TypeScript, Vite | Fast SPA development build (`:5173`) and production bundle |
| **Styling** | Tailwind CSS | Utility-first styling with CSS-first `@theme` tokens (`tokens.css` / `globals.css`) |
| **Routing & State** | React Router, TanStack Query, Zustand | Client-side routing, server-state caching, and automatic background job polling |
| **Backend API** | Node.js, Express 5 | REST API gateway (`:3001`), JWT auth, webhook ingestion, service orchestration |
| **GitHub Integration** | `@octokit/app`, `@octokit/rest` | Fine-grained repo permissions, installation tokens, PR diffs, webhook events |
| **AI Service** | Python 3.13, FastAPI, Pydantic v2 | Internal AI API (`:8000`) for code-aware chunking, RAG Q&A, and PR diff analysis |
| **Embeddings** | `fastembed` (`sentence-transformers/all-MiniLM-L6-v2`) | Lightweight ONNX 384-dimensional dense vector generation (`hash_fallback` option for tests) |
| **LLM Providers** | Ollama (primary local), Groq (optional hosted) | Configurable provider abstraction (`llm_provider.py`) with deterministic `MockLLMProvider` for tests |
| **Primary Database** | MongoDB + Mongoose ODM | Application data across 7 collections with strict `userId` tenant scoping |
| **Vector Database** | Qdrant (`qdrant-client`) | Filtered semantic similarity search over `code_embeddings` (`repositoryId` + `userId` isolation) |
| **Queue & Workers** | Redis + BullMQ | Reliable async background jobs (`repo-indexing`, `pr-analysis`) + dev-only fallback when Redis is absent |
| **Infrastructure & CI** | Docker, Docker Compose, Nginx, GitHub Actions | Local/prod container orchestration, reverse proxy (`:80`), automated testing CI |

## Development Phases

### ✅ Phase 0 — Architecture & Planning
Status: COMPLETED
- [x] Full 17-document technical architecture specification written in `docs/` (`00` through `16`)
- [x] `AGENTS.md`, `PROJECT_STATUS.md`, `README.md`, `.gitignore`, and `.env.example` created

### ✅ Phase 1 — Frontend Foundation
Status: COMPLETED
- [x] Vite + React + TypeScript strict-mode project (`frontend/`) with Swiss-editorial design system and plain-English UI copy
- [x] 21 accessible UI primitives (`frontend/src/components/ui/`), layout system, 6 public pages, and 9 workspace pages
- [x] Vitest + React Testing Library smoke/flow test suite (`frontend/src/__tests__/App.test.tsx`)

### ✅ Phase 2 — Backend Foundation
Status: COMPLETED
- [x] Express 5 ES-module REST API (`backend/`) with MongoDB connection, 7 Mongoose schemas, Zod validation (`validate.js`), centralized `errorHandler`, and rate limiters
- [x] JWT auth (`register`, `login`, `logout` with `jti` revocation, `me`, `PATCH /me`) with `bcryptjs`
- [x] Frontend auth integration (`apiClient.ts`, `authService.ts`, `authStore.ts`) with offline Demo Mode fallback

### ✅ Phase 3 — GitHub Integration
Status: COMPLETED (code & mocked tests complete; requires host GitHub App credentials for live GitHub calls)
- [x] AES-256-GCM token encryption/decryption (`backend/src/utils/crypto.js`)
- [x] GitHub App OAuth/install flows & Octokit client (`backend/src/services/github.service.js`, `routes/github.routes.js`)
- [x] Repository CRUD, path traversal validation, ignore filters, and GitHub file tree/file viewer endpoints (`repositories.service.js`, `routes/repositories.routes.js`, `utils/fileFilter.js`)
- [x] Wired frontend `RepoListPage`, `ConnectRepoModal`, `RepoDetailPage`, and `FileExplorerPage` to `/api/github/*` and `/api/repositories/*` via `githubService.ts` & `repoService.ts`

### ✅ Phase 4 — Repository Indexing
Status: COMPLETED (verified with Qdrant `:memory:` and mocked Octokit/queues)
- [x] Code-aware AST (Python) & brace/heading chunker (`ai-service/app/services/chunker.py`)
- [x] Embedding provider abstraction (`ai-service/app/services/embeddings.py`: `FastEmbedProvider`, `SentenceTransformerProvider`, `HashFallbackEmbedder`)
- [x] Qdrant collection setup & tenant-isolated CRUD/search (`ai-service/app/services/retrieval.py`)
- [x] FastAPI indexing & health endpoints (`ai-service/app/api/index.py`, `health.py`)
- [x] Backend BullMQ producer (`queue.service.js`), Redis config (`redis.js`), `ai.service.js` proxy, `indexing.service.js`, and `indexingWorker.js` (`1m -> 5m -> 15m` backoff)
- [x] `POST /api/repositories/:id/index`, `GET /api/repositories/:id/index/status`, and `GET /api/indexing-jobs` wired with TanStack Query polling

### ✅ Phase 5 — RAG Q&A
Status: COMPLETED (verified with `MockLLMProvider` and mocked AI proxy)
- [x] Prompt-injection boundary defense (`<untrusted_code_context>` delimiter escaping in `ai-service/app/prompts/rag_qa.py`)
- [x] Swappable `LLMProvider` (`OllamaProvider`, `GroqProvider`, `MockLLMProvider` in `llm_provider.py`)
- [x] RAG retrieval, chunk overlap deduplication, character budget enforcement, and grounded citations (`rag_pipeline.py`, `POST /api/v1/query`, `POST /api/v1/query/stream`)
- [x] Backend Conversations & Messages REST endpoints (`/api/conversations/*`, `/api/ai/chat`) enforcing `indexingStatus === 'completed'` and `userId` isolation
- [x] Wired frontend `ChatPage` and `ChatComposer` via `chatService.ts` and `useConversationMessages`

### ✅ Phase 6 — Pull Request Analysis & Webhooks
Status: COMPLETED (verified with HMAC tests, mocked Octokit/AI clients, and malformed JSON recovery tests)
- [x] Raw-body capture in `backend/src/app.js` + `X-Hub-Signature-256` constant-time HMAC verification (`backend/src/middleware/verifyWebhook.js`) + `X-GitHub-Delivery` idempotency
- [x] Unified diff line annotator (`[L<num>]`), binary/lockfile/deletion filtering, Qdrant surrounding context lookup, and malformed LLM JSON fallback recovery (`ai-service/app/services/pr_analyzer.py`, `POST /api/v1/analyze-pr`)
- [x] Pull Requests & Reviews endpoints (`/api/pulls/*`, `/api/pull-requests/*`, `/api/repositories/:id/pull-requests/*`, `/api/webhooks/github`), `prAnalysisWorker.js`, and standalone `backend/src/workers/index.js` entrypoint
- [x] Wired frontend `PRListPage` and `PRAnalysisPage` via `prService.ts`, `usePullRequests`, and `usePullRequestDetail`

### ✅ Phase 7 — Polish & Resilience
Status: COMPLETED (core workspace polish done; future incremental enhancements noted below)
- [x] Live read-only `FileExplorerPage` connected to Octokit tree/content endpoints + citation line highlights
- [x] Automatic `push` webhook indexing dispatch for default branch commits
- [x] Plain-English UX pass across landing, public pages, workspace controls, and Settings GitHub App controls
- [x] Resilient offline fallbacks (frontend Demo Mode, backend development in-process fallback when Redis is absent)
- [x] Live SSE streaming proxy wired from backend to frontend (`POST /api/conversations/:id/messages/stream` -> `/api/v1/query/stream`) with real-time UI token rendering
- [x] File-level delta diff re-indexing on push webhooks (`POST /api/v1/index/incremental`, `delete_files_vectors`) for lightweight commits
- [x] Swappable OpenRouter provider support in `llm_provider.py` with automatic headers and error handling
- [x] Frontend route code-splitting with `React.lazy()` and `Suspense` in `App.tsx` reducing initial bundle size to 454 kB

### ✅ Phase 8 — Testing & Deployment Configuration
Status: COMPLETED (automated test suites passing; container files authored — host Docker runtime not available on this machine to run `docker compose build`)
- [x] Dockerfiles for `frontend/`, `backend/`, and `ai-service/` + `.dockerignore` files
- [x] `docker/docker-compose.dev.yml`, `docker/docker-compose.yml`, and `docker/nginx/nginx.conf`
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Root `.env.example` audited and updated to match actual ports and variables
- [x] `README.md` and `PROJECT_STATUS.md` updated with verified state

### ✅ Phase 9 — Post-MVP Intelligence & Integrations
Status: COMPLETED
- [x] **Multi-Branch Indexing & Branch-Scoped RAG Queries:** Isolated Qdrant vector storage and point IDs by `(repositoryId, userId, branch)`, added `GET /api/v1/index/{repository_id}/branches` (Python), `GET /api/repositories/:id/branches` (Express), branch-aware file explorer, branch selector in `RepoDetailPage`, and branch scope selector in `ChatPage`
- [x] **AST Code Symbol Search:** Added `GET /api/v1/symbols` (Python) and `GET /api/repositories/:id/symbols` (Express) with ranking (`exact > prefix > substring`) and an interactive **Files | Symbols** sidebar toggle in `FileExplorerPage` for instant jump-to-definition
- [x] **Publish AI PR Reviews to GitHub:** Added `createPullRequestReview` (Octokit), `formatReviewMarkdown`, `POST /api/pull-requests/:id/publish` (`Review.publishedToGitHub` + `githubReviewUrl` tracking), and a one-click **Post Review to GitHub** button on `PRAnalysisPage`
- [x] **Model Context Protocol (MCP) Server (`mcp-server/`):** Implemented standalone Node 20 stdio JSON-RPC 2.0 MCP server exposing `list_repositories`, `search_codebase`, `search_symbols`, and `get_pull_request_reviews` to IDE coding assistants

### ✅ Phase 10 — Agentic RAG, Codebase Insights, Automation & E2E Completion
Status: COMPLETED
- [x] **Multi-Step Agentic RAG & Hybrid Symbol Reranking:** Upgraded `rag_pipeline.py` with `planner -> retriever -> symbol_tracer -> verifier -> synthesizer` stages, exact symbol/file identifier extraction (`_extract_code_identifiers`), hybrid score boosting (`hybrid_rerank_hits`), and `agentTrace` persistence in `ChatBubble.tsx`
- [x] **Codebase Architecture Insights:** Added `GET /api/v1/index/{repository_id}/insights` (Python) and `GET /api/repositories/:id/insights` (Express) computing directory module density, language stats, and AST symbol breakdown rendered in `RepoDetailPage.tsx`
- [x] **Automation & Offline Reporting:** Added `Repository.autoPublishPrReviews` preference (`PATCH /api/repositories/:id/settings` + auto-publish in `processPrAnalysisJob` + toggle in `RepoDetailPage.tsx`) and one-click `.md` review report export on `PRAnalysisPage.tsx`; updated user LLM defaults so unassigned users inherit `ai-service/.env` provider configuration seamlessly
- [x] **Full-Stack End-to-End Verification (`e2e/`):** Built `e2e/full-workflow.test.js` spinning up real FastAPI (`uvicorn` + Qdrant) + Express + `MongoMemoryServer` + MCP client and testing registration, multi-branch indexing, symbol search, insights, SSE streaming Agentic RAG, PR review generation, HMAC webhook validation, and MCP tool execution over live HTTP

### ✅ Phase 11 — Final Audit, Bug Fixes, Security Review & Deployment Handover
Status: COMPLETED (all safe local & live OpenRouter/MongoDB Atlas tests verified; cloud deploy & GitHub App tests BLOCKED pending user accounts/credentials)
- [x] **Comprehensive Audit & Reports:** Authored `docs/FINAL-PROJECT-AUDIT.md`, `docs/PRODUCTION-TEST-REPORT.md`, `docs/SECURITY-AUDIT.md`, `docs/DEPLOYMENT-ARCHITECTURE.md`, `docs/DEPLOYMENT-GUIDE.md`, `docs/KNOWN-LIMITATIONS.md`, `docs/OPERATIONS-GUIDE.md`, and updated `README.md`
- [x] **Safe Bug & Security Fixes:** Unlocked AI PR analysis for public URL repos (`pullRequests.service.js`), added `logger.debug` (`logger.js`), fixed OpenRouter null-content / reasoning-budget exhaustion in PR analysis (`llm_provider.py`, `pr_analyzer.py`), added concurrent duplicate indexing guard (`indexing.service.js`), enabled multi-origin `CORS_ORIGIN` & opt-in `ALLOW_IN_PROCESS_QUEUE_FALLBACK` (`config.js`, `app.js`, `queue.service.js`), hardened prompt-injection XML escaping (`re.IGNORECASE`), fixed `SettingsPage`/`DashboardPage`/`LoginPage`/`FileExplorerPage` UI defects
- [x] **Deployment Readiness Configs:** Added `frontend/vercel.json`, `frontend/.env.example`, `render.yaml`, and updated root/backend/ai-service `.env.example` templates

## Latest Verified Test Results
All checks ran cleanly after the final code edits:

- **Frontend (`cd frontend`):**
  - `npm run typecheck`: exited `0` (0 TypeScript errors)
  - `npm run build`: exited `0` (`vite build` succeeded; initial bundle `464.72 kB`)
  - `npm test` (`vitest run`): `1 passed (1)` file, **`11 passed (11)`** tests (`src/__tests__/App.test.tsx`)
- **Backend (`cd backend && npm test`):**
  - Jest (`--runInBand` with `mongodb-memory-server` and mocked external Octokit/AI/queue dispatchers): **`6 passed, 6 total`** suites, **`31 passed, 31 total`** tests (`tests/auth.test.js`, `tests/models.test.js`, `tests/github-repos.test.js`, `tests/indexing.test.js`, `tests/conversations.test.js`, `tests/pull-requests-webhooks.test.js`)
- **AI Service (`cd ai-service && .\.venv\Scripts\python.exe -m pytest -v`):**
  - pytest (with Qdrant `:memory:` / embedded `path:`, `hash_fallback` embedder, and `MockLLMProvider`): **`20 passed`** tests (`tests/test_indexing.py`, `tests/test_rag.py`, `tests/test_pr_review.py`)
- **MCP Server (`cd mcp-server && npm test`):**
  - Node test runner: **`3 passed, 3 total`** tests (`tests/server.test.js`)
- **Full-Stack E2E Workflow (`cd e2e && npm test`):**
  - Live HTTP integration test (`Express` + `MongoMemoryServer` + `uvicorn FastAPI` + `Qdrant` + `MCP`): **`1 passed, 1 total`** full-journey test (`full-workflow.test.js`)
- **Live Integration & Security Verification:**
  - Verified live registration/login/logout revocation, public repo indexing (`sindresorhus/is`: 13 files -> 646 chunks via `fastembed` into embedded disk Qdrant), duplicate indexing protection, symbol search, codebase insights, OpenRouter RAG Q&A + off-repo refusal, and OpenRouter PR review (`POST /api/v1/analyze-pr` returning 4 findings in 7.29s).
  - Dependency security audits: `npm audit` = 0 vulnerabilities in `frontend/` and `backend/`; `pip check` = no broken requirements; built `frontend/dist` verified free of server/API secrets.

## Live Server & Runtime Notes
- Currently running background dev servers on this machine:
  - Frontend Vite dev server on `http://localhost:5173`
  - Express backend dev server on `http://localhost:3001` (connected to MongoDB Atlas configured in `backend/.env`)
  - Python FastAPI AI service on `http://127.0.0.1:8000` (configured in `ai-service/.env` with `QDRANT_URL=local` embedded persistence and `LLM_PROVIDER=openrouter` / `LLM_MODEL=openrouter/free`)
- Optional host prerequisites remaining only for full external GitHub / Docker deployments:
  - **Docker / Redis / Server Qdrant:** Docker is not installed on this workstation. In local development, the backend runs indexing/PR jobs via its dev in-process fallback when Redis is absent, and `ai-service` uses embedded disk Qdrant (`QDRANT_URL=local`). Use `docker compose -f docker/docker-compose.dev.yml up -d` on machines with Docker to run standalone Redis/BullMQ workers and server Qdrant.
  - **GitHub App Credentials:** Add `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, and RSA `.pem` private key in `backend/.env` when connecting live GitHub repositories and receiving signed webhooks.

## Commands to Run & Test
```bash
# Infrastructure (when Docker is available)
docker compose -f docker/docker-compose.dev.yml up -d

# Frontend (port 5173)
cd frontend && npm install && npm run dev

# Backend API + co-located BullMQ workers (port 3001)
cd backend && npm install && npm run dev

# Python AI Service (port 8000)
cd ai-service && .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000

# Run Verification Tests
cd frontend && npm run typecheck && npm run build && npm test
cd backend && npm test
cd ai-service && .\.venv\Scripts\python.exe -m pytest -v
cd mcp-server && npm test
cd e2e && npm test
```
