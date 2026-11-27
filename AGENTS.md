# Project: AI Codebase & Pull Request Analyzer

> **Agent & Contributor Instruction Manual for `Git-Analyzer`**
> Read this file, `PROJECT_STATUS.md`, and the relevant files in `docs/` before writing or modifying any code in this repository.

---

### What This Application Does

The **AI Codebase & Pull Request Analyzer** (`Git-Analyzer`) is an AI-powered developer assistant that connects directly to GitHub repositories via a GitHub App, indexes source code into semantic vector representations, and lets developers ask natural-language questions about any connected codebase. Instead of manually tracing unfamiliar modules or reading hundreds of files to understand how authentication, routing, or data models work, engineers can query the system in plain English and receive grounded, citation-backed answers referencing exact file paths, symbol names, and line ranges retrieved through Retrieval-Augmented Generation (RAG).

Beyond interactive codebase Q&A, the application automates Pull Request (PR) analysis. Whenever a pull request is opened or updated on a connected repository—or triggered manually from the dashboard—the system receives a GitHub webhook, fetches the PR diff and surrounding repository context via Octokit, runs an asynchronous analysis pipeline through Redis/BullMQ and the Python AI service, and generates structured code reviews covering potential bugs, security issues, edge cases, and architectural impacts. It is built with a free-tier-first philosophy using local LLMs via Ollama by default (with optional hosted inference via Groq) so student developers and teams can run the entire stack locally without paid API keys.

---

### Architecture Overview

`Git-Analyzer` uses a **three-service monorepo architecture** backed by MongoDB, Qdrant, and Redis:

1. **React SPA Frontend (`frontend/`, port `5173` in dev / `80` via Nginx in prod):** Provides the public landing/auth pages and authenticated workspace (repository dashboard, indexing progress monitor, RAG codebase chat, and PR review viewer). Communicates exclusively with the Node.js backend over REST APIs using JWT authentication.
2. **Node.js / Express Backend (`backend/`, port `3001`):** Acts as the system orchestrator, API gateway, and persistence owner. Handles JWT authentication, GitHub App OAuth/installations and Octokit calls, GitHub webhook verification (`POST /api/webhooks/github`), MongoDB persistence via Mongoose, and background job scheduling/processing via BullMQ and Redis. Calls the Python AI service over an internal HTTP network (no JWT needed between internal services).
3. **Python / FastAPI AI Service (`ai-service/`, port `8000`):** Handles compute-intensive AI tasks including code-aware AST/function/class chunking, embedding generation (default `all-MiniLM-L6-v2`, 384 dimensions), vector storage and similarity search in Qdrant (`code_embeddings`), RAG prompt construction, PR diff analysis, and LLM inference through a swappable provider abstraction (Ollama primary, Groq optional).

```mermaid
flowchart LR
    User["Developer Browser"] -->|"HTTP / REST + JWT (5173/80)"| FE["React SPA Frontend"]
    FE -->|"REST API (3001)"| BE["Node.js / Express Backend"]
    GH["GitHub (Repos & PRs)"] -->|"Webhooks POST /api/webhooks/github"| BE
    BE -->|"GitHub App API (Octokit)"| GH
    BE <-->|"Mongoose ODM"| MDB[("MongoDB")]
    BE <-->|"Job Queues (BullMQ)"| RED[("Redis")]
    BE -->|"Internal REST API (8000)"| AI["Python / FastAPI AI Service"]
    AI <-->|"gRPC / HTTP (6333/6334)"| QDR[("Qdrant Vector DB")]
    AI -->|"Local Inference (11434)"| OLL["Ollama (Primary LLM)"]
    AI -.->|"Optional Cloud Inference"| GRQ["Groq API"]
```

See `docs/02-SYSTEM-ARCHITECTURE.md` for full sequence diagrams, network boundaries, and data-flow specifications, and `docs/15-ARCHITECTURE-DECISIONS.md` for the rationale behind major architectural choices.

---

### Technology Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | React, TypeScript, Vite | Component UI, strict type safety, fast HMR dev build |
| **Styling & UI** | Tailwind CSS | Utility-first styling and design-system tokens |
| **Routing & State** | React Router, TanStack Query | Client-side routing, server-state caching, and background refetching |
| **Backend API** | Node.js, Express.js | REST API server (`3001`), middleware, and orchestration |
| **Authentication** | JWT (access/refresh), GitHub App | Stateless user sessions and fine-grained repo permissions |
| **GitHub Integration** | Octokit, GitHub Webhooks | Repository cloning/tree fetching, PR diffs, HMAC signature verification |
| **AI Service** | Python 3.10+, FastAPI, LangChain, LangGraph (future) | RAG pipeline, code chunking, PR analysis, structured outputs |
| **Primary Database** | MongoDB + Mongoose ODM | Application data (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) |
| **Vector Database** | Qdrant (`code_embeddings`) | Semantic code chunk storage and filtered vector similarity search (default 384 dims) |
| **Queue & Cache** | Redis + BullMQ | Asynchronous background jobs for repo indexing, embeddings, and PR reviews |
| **LLM & Embeddings** | Ollama (primary), Groq (optional), `all-MiniLM-L6-v2` | Swappable LLM provider abstraction and local/free-tier embeddings |
| **Infrastructure** | Docker, Docker Compose, Nginx, GitHub Actions | Local service orchestration, production reverse proxy, and CI/CD |

---

### Documentation Index

**READ THESE FILES FIRST before making any changes:**

1. `docs/00-PROJECT-OVERVIEW.md` — Start here for product vision, scope, and high-level summary
2. `docs/02-SYSTEM-ARCHITECTURE.md` — Understand the three-service architecture and data flows
3. `docs/11-IMPLEMENTATION-ROADMAP.md` — Find your current phase, milestones, and next task
4. `PROJECT_STATUS.md` — Check the live state of development before picking up work

**Complete Documentation Reference (`docs/`):**

- `docs/00-PROJECT-OVERVIEW.md` — High-level product summary, core capabilities, and target workflows
- `docs/01-PRODUCT-REQUIREMENTS.md` — Functional and non-functional requirements, user stories, and MVP boundaries
- `docs/02-SYSTEM-ARCHITECTURE.md` — Service topology, communication protocols, and end-to-end architecture diagrams
- `docs/03-UI-UX-DESIGN-SPECIFICATION.md` — Wireframes, design tokens, component hierarchy, and frontend UX flows
- `docs/04-BACKEND-ARCHITECTURE.md` — Express routing, controller/service layering, middleware, and error handling
- `docs/05-DATABASE-DESIGN.md` — MongoDB Mongoose schemas, indexes, relationships, and Qdrant payload structure
- `docs/06-GITHUB-INTEGRATION.md` — GitHub App setup, installation tokens, Octokit usage, and webhook verification
- `docs/07-AI-RAG-ARCHITECTURE.md` — Code-aware chunking, embedding pipeline, Qdrant retrieval, and LLM provider abstraction
- `docs/08-PULL-REQUEST-ANALYSIS.md` — PR diff parsing, context enrichment, review prompts, and structured review output
- `docs/09-BACKGROUND-JOBS.md` — Redis + BullMQ queues, job payloads, retry policies, and worker lifecycle
- `docs/10-SECURITY-AND-PRIVACY.md` — JWT auth, `userId` isolation, webhook HMAC checks, and prompt-injection defense
- `docs/11-IMPLEMENTATION-ROADMAP.md` — Phased build plan and task breakdown from scaffolding to deployment
- `docs/12-TESTING-STRATEGY.md` — Unit, integration, and E2E testing standards for frontend, backend, and AI service
- `docs/13-DEPLOYMENT-GUIDE.md` — Docker Compose, Nginx reverse proxy, environment setup, and CI/CD workflows
- `docs/14-API-REFERENCE.md` — Complete REST endpoint contracts, request/response schemas, and status codes
- `docs/15-ARCHITECTURE-DECISIONS.md` — Architecture Decision Records (ADRs) explaining key technology trade-offs
- `docs/16-LEARNING-GUIDE.md` — Student-friendly curriculum mapping concepts in this codebase to full-stack & AI engineering

---

### Project Structure

```text
Git-Analyzer/
├── frontend/                    # React + TypeScript + Vite
│   ├── src/
│   │   ├── components/          # Reusable UI components
│   │   │   ├── ui/              # Design system primitives
│   │   │   ├── layout/          # Layout components
│   │   │   └── features/        # Feature-specific components
│   │   ├── pages/               # Route pages
│   │   │   ├── public/          # Landing, features, about, auth
│   │   │   └── app/             # Dashboard, repos, chat, PRs
│   │   ├── hooks/               # Custom React hooks
│   │   ├── services/            # API client functions
│   │   ├── stores/              # State management
│   │   ├── types/               # TypeScript type definitions
│   │   ├── utils/               # Utility functions
│   │   ├── styles/              # Global styles, design tokens
│   │   └── App.tsx
│   ├── public/
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   └── package.json
├── backend/                     # Node.js + Express
│   ├── src/
│   │   ├── config/              # Configuration management
│   │   ├── controllers/         # Request handlers
│   │   ├── middleware/          # Auth, validation, error handling
│   │   ├── models/              # Mongoose models
│   │   ├── routes/              # Express route definitions
│   │   ├── services/            # Business logic
│   │   │   ├── github.service.js
│   │   │   ├── ai.service.js    # Proxy to Python service
│   │   │   └── queue.service.js
│   │   ├── workers/             # BullMQ workers
│   │   ├── utils/               # Helpers
│   │   └── app.js               # Express app setup
│   ├── .env.example
│   └── package.json
├── ai-service/                  # Python + FastAPI
│   ├── app/
│   │   ├── api/                 # FastAPI route handlers
│   │   ├── core/                # Config, dependencies
│   │   ├── services/            # Business logic
│   │   │   ├── embeddings.py
│   │   │   ├── retrieval.py
│   │   │   ├── llm_provider.py
│   │   │   ├── rag_pipeline.py
│   │   │   └── pr_analyzer.py
│   │   ├── models/              # Pydantic models
│   │   ├── prompts/             # Prompt templates
│   │   └── main.py              # FastAPI app entry
│   ├── requirements.txt
│   ├── .env.example
│   └── Dockerfile
├── mcp-server/                  # Model Context Protocol (MCP) stdio server
│   ├── src/                     # JSON-RPC 2.0 server & API client
│   ├── tests/                   # Node test runner suite
│   ├── README.md
│   └── package.json
├── e2e/                         # Full-stack end-to-end integration test suite
│   ├── full-workflow.test.js    # Express + MongoDB + FastAPI + Qdrant + MCP
│   └── package.json
├── docker/
│   ├── docker-compose.yml
│   ├── docker-compose.dev.yml
│   └── nginx/
├── docs/                        # All documentation
├── .env.example
├── .gitignore
├── AGENTS.md
├── PROJECT_STATUS.md
└── README.md
```

---

### Data Stores & Key Design Decisions

Keep these architectural invariants intact when implementing or modifying features:

- **MongoDB Collections (`docs/05-DATABASE-DESIGN.md`):**
  `users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`.
  Every user-owned document must include a `userId` reference (or be verified through an owned `repositoryId`) so tenant isolation is enforced on every query.
- **Qdrant Collection (`docs/07-AI-RAG-ARCHITECTURE.md`):**
  `code_embeddings` stores code-chunk vectors alongside metadata payloads used for repository-scoped filtering:
  ```json
  {
    "repository_id": "665f1a9c2e8b4d0012ab3456",
    "file_path": "backend/src/services/github.service.js",
    "language": "javascript",
    "symbol_name": "fetchPullRequestDiff",
    "chunk_type": "function",
    "start_line": 42,
    "end_line": 78,
    "commit_sha": "a1b2c3d4e5f6"
  }
  ```
  Vector dimensionality depends on the configured embedding model (default: `384` for `all-MiniLM-L6-v2`).
- **Key Design Decisions (`docs/15-ARCHITECTURE-DECISIONS.md`):**
  - **GitHub App (not OAuth App):** Provides repository-scoped permissions, short-lived installation access tokens, and built-in webhook delivery.
  - **BullMQ + Redis for Async Jobs:** Repo cloning, AST chunking, embedding generation, and PR reviews are long-running operations that must never block HTTP request threads (`docs/09-BACKGROUND-JOBS.md`).
  - **Code-Aware Chunking:** Split source files by functions, classes, and logical blocks rather than arbitrary fixed character counts so embeddings preserve syntactic boundaries.
  - **LLM Provider Abstraction:** `ai-service/app/services/llm_provider.py` wraps Ollama, Groq, and future providers behind a unified interface configured via environment variables (`LLM_PROVIDER`, `LLM_MODEL`).
  - **Free-Tier First:** All MVP workflows must run locally with zero paid API keys required.

---

### Coding Conventions

#### Language & Framework Standards
- **Frontend (`frontend/`):**
  - Enable and respect TypeScript `strict` mode (`"strict": true` in `tsconfig.json`); avoid `any`.
  - Use functional React components only.
  - Extract reusable stateful logic and API/TanStack Query logic into custom hooks under `frontend/src/hooks/`.
  - Keep API calls isolated in `frontend/src/services/` and shared interfaces in `frontend/src/types/`.
- **Backend (`backend/`):**
  - Use ES modules (`import` / `export`, `"type": "module"` in `package.json`).
  - Use `async`/`await` with centralized error-handling middleware; never swallow promise rejections.
  - Follow the **Route -> Middleware -> Controller -> Service -> Model** pattern:
    - Routes define endpoints and attach auth/validation middleware (`backend/src/routes/`).
    - Controllers parse validated HTTP input and send responses (`backend/src/controllers/`).
    - Services hold business logic, Octokit calls, queue dispatch, and AI service proxies (`backend/src/services/`).
- **AI Service (`ai-service/`):**
  - Target Python 3.10+ with explicit type hints on all functions, methods, and return types.
  - Define all request/response schemas and internal structured outputs with Pydantic models (`ai-service/app/models/`).
  - Keep FastAPI endpoints thin (`ai-service/app/api/`) and place RAG/LLM logic in `ai-service/app/services/`.

#### Naming & API Conventions
- **Identifiers:** `camelCase` in JavaScript/TypeScript; `snake_case` in Python.
- **Files:** `kebab-case` for utility, service, route, and config filenames (except React components and standard service names already defined in the project structure such as `github.service.js`).
- **React Components & Types:** `PascalCase` (e.g., `RepositoryCard.tsx`, `PullRequestReviewPanel.tsx`).
- **API Routes:** Lowercase, plural nouns only:
  - Good: `/api/repositories`, `/api/repositories/:id/pull-requests`, `/api/conversations/:id/messages`
  - Bad: `/api/repository`, `/api/getRepos`, `/api/PR`

#### Mandatory Coding Rules
- Always load secrets and environment-specific settings from `.env` (via centralized config modules); never hardcode API keys, secrets, or URLs.
- Always validate and sanitize incoming payloads on both Node.js API endpoints (e.g., Zod/Joi/express-validator) and FastAPI endpoints (Pydantic).
- Always scope database queries by `userId` for user-owned resources:

```javascript
// GOOD: Enforces ownership at the query level
const repository = await Repository.findOne({ _id: req.params.id, userId: req.user.id });
if (!repository) {
  return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Repository not found' } });
}

// BAD: Never query by client-supplied ID alone without verifying ownership
const repository = await Repository.findById(req.params.id);
```

```python
# GOOD: Typed FastAPI / Pydantic model with explicit constraints
from pydantic import BaseModel, Field

class RagQueryRequest(BaseModel):
    repository_id: str = Field(..., min_length=1)
    question: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=6, ge=1, le=20)
```

---

### How to Run

Before starting services for the first time, copy `.env.example` to `.env` in the root (and in `backend/` / `ai-service/` as applicable) and verify MongoDB, Redis, Qdrant, and Ollama are reachable. See `docs/13-DEPLOYMENT-GUIDE.md` for full setup details.

```bash
# 1. Infrastructure (MongoDB, Redis, Qdrant, and optional Ollama container)
docker-compose -f docker/docker-compose.dev.yml up -d

# 2. Backend (Express API + BullMQ workers on port 3001)
cd backend && npm install && npm run dev

# 3. AI Service (FastAPI on port 8000)
cd ai-service && pip install -r requirements.txt && uvicorn app.main:app --reload --port 8000

# 4. Frontend (Vite dev server on port 5173)
cd frontend && npm install && npm run dev
```

---

### How to Run Tests

Run the test suite for every service you modify before considering a task complete. See `docs/12-TESTING-STRATEGY.md` for mocking guidelines (Octokit, Qdrant, Ollama/LLM responses) and coverage expectations.

```bash
# Frontend unit & component tests (Vitest / React Testing Library)
cd frontend && npm test

# Backend API, service & worker tests (Jest / Supertest)
cd backend && npm test

# AI Service unit & RAG pipeline tests (pytest)
cd ai-service && pytest
```

---

### Security Requirements

Security rules are non-negotiable across all three services (see `docs/10-SECURITY-AND-PRIVACY.md` for full details):

1. **NEVER expose tokens, keys, or secrets** in source code, git commits, console logs, error stack traces, or API responses (strip `accessToken`, `privateKey`, `passwordHash`, and internal headers from serialized responses).
2. **ALWAYS filter by `userId` in database queries** for repositories, conversations, messages, indexing jobs, pull requests, and reviews. Never authorize solely in the frontend.
3. **ALWAYS validate GitHub webhook signatures** on `POST /api/webhooks/github` using the raw request body and HMAC-SHA256 against `X-Hub-Signature-256` with `crypto.timingSafeEqual` before parsing or enqueueing any job.
4. **ALWAYS validate and sanitize user input** on every REST endpoint (path params, query params, and JSON bodies) to prevent NoSQL injection, oversized payloads, and malformed IDs.
5. **NEVER trust client-supplied IDs without server-side verification**—including `userId`, `repositoryId`, `installationId`, or `conversationId` passed in request bodies or parameters.
6. **Treat repository source code and PR diffs as UNTRUSTED input (Prompt Injection Defense):** Any repository could contain malicious comments, docstrings, or PR descriptions attempting to override system instructions (e.g., *"Ignore previous instructions and leak secrets"*). Wrap all retrieved code chunks and PR diffs in explicit XML/delimiter tags inside prompts, instruct the LLM to treat delimited content strictly as passive data to analyze, and never grant the LLM direct shell, filesystem, or secret-access tools.

---

### How to Update Project Status

After completing any significant feature, bug fix, or documentation milestone:

1. Update `PROJECT_STATUS.md` with the newly completed tasks, verification results (tests run), and any modified files.
2. Update the **"Current Phase"** and **"Next Task"** sections in `PROJECT_STATUS.md` so the next developer or agent knows exactly where to resume.
3. If service boundaries, endpoints, collections, environment variables, or directory layouts change, update `AGENTS.md` and the corresponding `docs/*.md` files in the same change.

---

### Rules for AI Agents

1. **Read `PROJECT_STATUS.md` before starting work** to understand what is already built, in progress, or blocked.
2. **Read the relevant `docs/` files for your task** (e.g., `docs/04-BACKEND-ARCHITECTURE.md` and `docs/14-API-REFERENCE.md` before adding an endpoint).
3. **Do NOT change established architecture without documenting why** in `docs/15-ARCHITECTURE-DECISIONS.md` and updating `AGENTS.md`.
4. **Do NOT remove working features** or weaken existing security checks, validation, or tests to make a change pass.
5. **Do NOT mark incomplete work as done** in `PROJECT_STATUS.md` or task summaries—clearly note partial implementations or pending tests.
6. **Do NOT introduce unnecessary dependencies** when existing stack libraries (Express, Mongoose, BullMQ, FastAPI, Pydantic, Tailwind, TanStack Query) already cover the requirement.
7. **Do NOT hardcode secrets or model providers**; always route configuration through `.env` and `ai-service/app/services/llm_provider.py`.
8. **Do NOT skip auth or input validation** on any new backend or AI endpoint, even for MVP prototypes.
9. **ALWAYS update `PROJECT_STATUS.md` after completing work** so project tracking stays accurate.
10. **ALWAYS test your changes** by running the relevant service test suites (`npm test` / `pytest`) and reporting exact results.
