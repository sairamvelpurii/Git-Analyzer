# AI Codebase & Pull Request Analyzer

**Understand any GitHub repository in seconds and automate intelligent pull request reviews with local-first AI.**

---

## 1. What the Application Does

The **AI Codebase & Pull Request Analyzer** (`Git-Analyzer`) is an AI-powered developer assistant that connects directly to your GitHub repositories, indexes source code using structure-aware Retrieval-Augmented Generation (RAG), and provides both an interactive natural-language Q&A interface and automated pull request (PR) analysis. Instead of manually grepping through unfamiliar files or waiting hours for initial code review feedback, developers can ask architectural questions about how features work, trace data flows across modules, and receive context-rich PR summaries and issue diagnostics backed by actual repository symbols and file paths.

Under the hood, the platform combines a three-service architecture designed for clarity, modularity, and zero mandatory paid API costs. When you connect a repository through the GitHub App, a Node.js/Express backend enqueues asynchronous background jobs in Redis via BullMQ. Workers fetch repository contents and delegate parsing, code-aware chunking (by function and class rather than arbitrary character windows), embedding generation, and vector storage in Qdrant to a dedicated Python/FastAPI AI service. Metadata, users, conversation history, job statuses, and PR review records live in MongoDB.

Once indexed, every natural-language question or incoming GitHub pull request webhook triggers a grounded retrieval pipeline. Relevant code chunks are retrieved from Qdrant, assembled into structured prompts, and routed through a configurable LLM provider abstraction—defaulting to a local Ollama runtime for free, private inference, with optional support for hosted providers such as Groq. Results are returned to the React + TypeScript web interface or posted back to GitHub as structured PR reviews.

---

## 2. Key Features

- **GitHub App Integration & Webhook Automation**: Connects to personal or organization repositories using fine-grained GitHub App installation permissions and Octokit, receiving real-time `pull_request` and `push` webhook events at `/api/webhooks/github`.
- **Code-Aware RAG Q&A**: Answers natural-language questions about your codebase with grounded references to exact files, functions, classes, and line ranges, backed by semantic vector search in Qdrant (`code_embeddings`).
- **Automated & On-Demand Pull Request Analysis**: Evaluates PR diffs alongside surrounding repository context from the vector index to surface bug risks, edge cases, style inconsistencies, and concise change summaries.
- **Asynchronous Background Processing**: Offloads long-running repository cloning/fetching, code chunking, embedding generation, and PR analysis to Redis + BullMQ workers so API requests stay fast and non-blocking.
- **Pluggable LLM Provider Abstraction**: Swap between local inference with **Ollama** (primary) and fast hosted inference with **Groq** (optional) through configuration—no changes to business logic or prompt pipelines required.
- **Free-Tier-First Engineering**: Built so students and solo developers can run the entire stack locally with Docker Compose, open-source databases (MongoDB, Qdrant, Redis), and local models without paying for API keys.
- **Interactive Developer Workspace**: Modern React SPA featuring repository management, indexing job progress tracking, multi-turn codebase chat conversations, and structured PR review dashboards.

---

## 3. Technology Stack Summary

| Layer | Technologies | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query | Single-page application (SPA), routing, server-state caching, responsive UI |
| **Backend API** | Node.js, Express.js, Mongoose ODM, Octokit, JWT | REST API gateway, JWT authentication, GitHub App & webhook handling, job orchestration |
| **AI Service** | Python, FastAPI, LangChain, LangGraph (future), Qdrant Client, Pydantic | Code-aware chunking, embedding generation, RAG retrieval pipeline, PR analysis |
| **Primary Database** | MongoDB | Persistent storage for `users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews` |
| **Vector Database** | Qdrant | High-speed similarity search over `code_embeddings` (default 384 dims via `all-MiniLM-L6-v2`) |
| **Queue & Workers** | Redis, BullMQ | Asynchronous background queues for repo indexing, embeddings, and PR reviews |
| **LLM & Embeddings** | Ollama (primary local), Groq (optional hosted), `all-MiniLM-L6-v2` | Natural-language reasoning, PR code review generation, dense vector embeddings |
| **Infrastructure & CI/CD** | Docker, Docker Compose, Nginx, GitHub Actions | Containerized local/prod environments, reverse proxy, automated lint/test pipelines |

---

## 4. Architecture Overview

The system follows a **three-service architecture** orchestrated by Docker Compose. Client traffic enters the React SPA, communicates with the Node.js API over authenticated REST calls, and relies on internal service-to-service HTTP calls between Node.js and the Python FastAPI AI service.

```mermaid
flowchart LR
    User["Developer Browser"] -->|"HTTP 5173 / 80"| FE["Frontend: React + Vite / Nginx"]
    FE -->|"REST + JWT (HTTP :3001)"| BE["Backend: Node.js + Express"]

    GH["GitHub (GitHub App + Webhooks)"] -->|"POST /api/webhooks/github"| BE
    BE -->|"Octokit REST API"| GH

    BE -->|"Mongoose ODM"| MONGO[("MongoDB: App Data")]
    BE -->|"BullMQ Job Queue"| REDIS[("Redis: Queue Broker")]
    REDIS -->|"Worker Pull"| WORKER["BullMQ Workers"]

    BE -->|"Internal REST (:8000)"| AI["AI Service: Python + FastAPI"]
    WORKER -->|"Internal REST (:8000)"| AI

    AI -->|"gRPC / HTTP"| QDRANT[("Qdrant: code_embeddings")]
    AI -->|"Provider Abstraction"| LLM["LLM: Ollama (Local) / Groq"]
```

### Key Communication Paths & Design Decisions

1. **Frontend → Backend (`:5173` / `:80` → `:3001`)**: REST API over HTTP authenticated with JSON Web Tokens (JWT). See [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md) and [04-API-SPECIFICATION.md](04-API-SPECIFICATION.md).
2. **Backend → AI Service (`:3001` → `:8000`)**: Internal REST calls over the private Docker network (no user JWT forwarded; service-to-service trust boundary). See [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md).
3. **GitHub App over OAuth App**: Uses GitHub App installations for fine-grained, repository-scoped permissions, higher API rate limits, and native webhook delivery. See [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md).
4. **Code-Aware Chunking**: Source files are segmented by syntactic boundaries (functions, classes, methods) rather than fixed character windows so retrieval preserves complete logic units. See [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md).
5. **Asynchronous Indexing via BullMQ**: Repository indexing and PR reviews execute in background workers backed by Redis, preventing HTTP timeouts on large repositories. See [07-BACKGROUND-JOBS-AND-QUEUES.md](07-BACKGROUND-JOBS-AND-QUEUES.md).

#### Example: Service-to-Service RAG Query Payload

When a developer asks a question in the chat UI, the Node.js backend validates the user's JWT and repository access in MongoDB, then forwards a structured request to the FastAPI AI service (`POST http://ai-service:8000/api/v1/rag/query`):

```json
{
  "repository_id": "665f1a9c2e8b4d0012a4b710",
  "question": "How are GitHub webhook signatures verified before queueing a PR review?",
  "top_k": 6,
  "conversation_history": [
    {
      "role": "user",
      "content": "Where are incoming GitHub events handled?"
    },
    {
      "role": "assistant",
      "content": "Incoming GitHub events are routed to POST /api/webhooks/github in backend/src/routes/."
    }
  ]
}
```

Example response returned by the AI service:

```json
{
  "answer": "Incoming GitHub webhook payloads are validated using HMAC-SHA256 against the X-Hub-Signature-256 header in the webhook middleware before enqueueing a BullMQ job.",
  "sources": [
    {
      "file_path": "backend/src/middleware/verifyWebhook.js",
      "symbol_name": "verifyGitHubSignature",
      "start_line": 12,
      "end_line": 38,
      "score": 0.89
    }
  ],
  "provider": "ollama",
  "model": "llama3.1:8b"
}
```

---

## 5. Project Structure Overview

The repository is organized as a clean monorepo separating the three runtime services, container infrastructure, and documentation:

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

## 6. Getting Started

### Prerequisites

Make sure the following tools are installed on your machine before running the stack:

- **Git** (latest stable)
- **Docker & Docker Compose** (v2+)
- **Ollama** (installed locally or run via container for local LLM inference) — *or a free Groq API key if using hosted inference*
- **GitHub App Credentials** (App ID, Private Key, and Webhook Secret — see [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md) for setup steps)
- *(Optional, for running services outside Docker)* **Node.js 20+** and **Python 3.11+**

### 1. Clone the Repository

```bash
git clone https://github.com/<your-org>/Git-Analyzer.git
cd Git-Analyzer
```

### 2. Configure Environment Variables

Copy the root and service environment templates and fill in your local values:

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp ai-service/.env.example ai-service/.env
```

Key configuration variables across services look like this:

```env
# Backend & Auth
PORT=3001
MONGODB_URI=mongodb://mongodb:27017/git_analyzer
REDIS_URL=redis://redis:6379
JWT_SECRET=replace-with-a-strong-random-secret
AI_SERVICE_URL=http://ai-service:8000

# GitHub App
GITHUB_APP_ID=123456
GITHUB_WEBHOOK_SECRET=replace-with-webhook-secret
GITHUB_PRIVATE_KEY_PATH=./secrets/github-app.pem

# AI Service & LLM Provider Abstraction
QDRANT_URL=http://qdrant:6333
QDRANT_COLLECTION=code_embeddings
EMBEDDING_MODEL=all-MiniLM-L6-v2
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://host.docker.internal:11434
OLLAMA_MODEL=llama3.1:8b
# Optional hosted fallback:
# LLM_PROVIDER=groq
# GROQ_API_KEY=gsk_...
```

### 3. Prepare Your Local LLM (Ollama)

If using the default local provider, pull your chat/review model before running queries:

```bash
ollama pull llama3.1:8b
```

### 4. Start the Stack with Docker Compose

Launch all services (`frontend`, `backend`, `ai-service`, `mongodb`, `qdrant`, `redis`):

```bash
# Development mode (hot-reloading enabled)
docker compose -f docker/docker-compose.dev.yml up --build

# Production-like build (Frontend served via Nginx on port 80)
docker compose -f docker/docker-compose.yml up --build -d
```

### 5. Verify Running Services

Once containers report healthy, open or inspect the endpoints:

- **Frontend (Dev)**: `http://localhost:5173` (or `http://localhost:80` in production compose)
- **Backend API**: `http://localhost:3001`
- **AI Service OpenAPI Docs**: `http://localhost:8000/docs`

For running individual services directly on your host machine without full Docker orchestration, see [13-LOCAL-DEVELOPMENT-GUIDE.md](13-LOCAL-DEVELOPMENT-GUIDE.md).

---

## 7. Documentation Index

The `docs/` directory contains end-to-end specifications covering architecture, data modeling, AI pipelines, frontend engineering, and operations.

| File | Description |
| :--- | :--- |
| [00-PROJECT-OVERVIEW.md](00-PROJECT-OVERVIEW.md) | Entry point introducing the project vision, stack, architecture, quickstart, and doc index. |
| [01-REQUIREMENTS-AND-SCOPE.md](01-REQUIREMENTS-AND-SCOPE.md) | Functional requirements, user stories, non-functional goals, and MVP boundaries. |
| [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md) | Detailed three-service architecture, network topology, data flows, and design tradeoffs. |
| [03-DATABASE-DESIGN.md](03-DATABASE-DESIGN.md) | MongoDB collection schemas, indexes, relationships, and Qdrant `code_embeddings` payload design. |
| [04-API-SPECIFICATION.md](04-API-SPECIFICATION.md) | Complete REST API contracts for Express (`/api/*`) and internal FastAPI AI endpoints. |
| [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md) | Code-aware AST chunking, `all-MiniLM-L6-v2` embeddings, Qdrant retrieval, prompt templates, and LLM abstraction. |
| [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md) | GitHub App registration, installation tokens, Octokit usage, and webhook signature verification. |
| [07-BACKGROUND-JOBS-AND-QUEUES.md](07-BACKGROUND-JOBS-AND-QUEUES.md) | Redis + BullMQ queue topologies, worker lifecycles, retry policies, and job state tracking. |
| [08-FRONTEND-ARCHITECTURE.md](08-FRONTEND-ARCHITECTURE.md) | React component structure, React Router flows, TanStack Query caching, and state stores. |
| [09-UI-UX-DESIGN-SYSTEM.md](09-UI-UX-DESIGN-SYSTEM.md) | Tailwind CSS design tokens, UI primitives, typography, layout patterns, and accessibility standards. |
| [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md) | JWT lifecycle, password/session security, webhook HMAC checks, secret management, and threat model. |
| [11-TESTING-STRATEGY.md](11-TESTING-STRATEGY.md) | Unit, integration, RAG evaluation, and end-to-end testing standards across JS and Python services. |
| [12-DEPLOYMENT-AND-DEVOPS.md](12-DEPLOYMENT-AND-DEVOPS.md) | Dockerfiles, Compose profiles, Nginx reverse proxy config, and GitHub Actions CI/CD workflows. |
| [13-LOCAL-DEVELOPMENT-GUIDE.md](13-LOCAL-DEVELOPMENT-GUIDE.md) | Step-by-step local setup for running services natively or hybrid with Docker dependencies. |
| [14-CODING-STANDARDS-AND-CONVENTIONS.md](14-CODING-STANDARDS-AND-CONVENTIONS.md) | Language-specific style guides, linting rules, commit conventions, and PR checklists. |
| [15-ERROR-HANDLING-AND-LOGGING.md](15-ERROR-HANDLING-AND-LOGGING.md) | Structured logging formats, standardized API error envelopes, and cross-service correlation IDs. |
| [16-FUTURE-ROADMAP.md](16-FUTURE-ROADMAP.md) | Post-MVP enhancements including LangGraph multi-step agentic workflows, incremental indexing, and IDE plugins. |

---

## 8. Development Status

This project is under active iterative development. For current milestone progress, completed modules, and active tasks, see [PROJECT_STATUS.md](../PROJECT_STATUS.md).

---

## 9. Contributing

Contributions from learners and open-source developers are welcome! To contribute cleanly:

1. Review [AGENTS.md](../AGENTS.md) and [14-CODING-STANDARDS-AND-CONVENTIONS.md](14-CODING-STANDARDS-AND-CONVENTIONS.md) before making changes.
2. Fork the repository or create a descriptive feature branch (e.g., `feat/pr-inline-comments` or `fix/qdrant-filter-bug`).
3. Keep changes focused and modular across `frontend/`, `backend/`, and `ai-service/`.
4. Add or update unit/integration tests covering your changes and ensure CI checks pass.
5. Update relevant files in `docs/` whenever you modify API contracts, schemas, or architecture.
6. Open a pull request describing the motivation, changes made, and verification steps.

---

## 10. License

This project is licensed under the **MIT License**. See the `LICENSE` file in the repository root for full terms.
