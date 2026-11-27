# 🔍 AI Codebase & Pull Request Analyzer

**Understand any GitHub repository in seconds and automate intelligent pull request reviews with local-first AI.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](#license)
[![Architecture](https://img.shields.io/badge/Architecture-3--Service%20Monorepo-0ea5e9)](#%EF%B8%8F-architecture)
[![AI](https://img.shields.io/badge/LLM-Ollama%20%7C%20Groq-10b981)](#%EF%B8%8F-tech-stack)
[![Docs](https://img.shields.io/badge/Docs-17%20Specifications-8b5cf6)](#-documentation)

---

## Overview

The **AI Codebase & Pull Request Analyzer** (`Git-Analyzer`) is an AI-powered developer assistant that connects to GitHub repositories, indexes source code using structure-aware Retrieval-Augmented Generation (RAG), answers natural-language questions about complex codebases, and generates automated pull request (PR) reviews. Instead of manually tracing imports across dozens of files or waiting for initial review feedback, developers can ask questions grounded in actual repository symbols and receive actionable diff diagnostics backed by surrounding codebase context.

Built as a learning-friendly, production-structured monorepo (`/frontend`, `/backend`, `/ai-service`, `/docker`, `/docs`), the platform separates user-facing APIs from AI inference and long-running background work. A React + TypeScript single-page application communicates with a Node.js/Express API gateway over JWT-authenticated REST calls, while Redis + BullMQ workers coordinate repository ingestion and PR analysis with a Python/FastAPI AI service. Metadata and conversation state live in MongoDB across seven collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`), and code vectors are stored in Qdrant (`code_embeddings`, 384 dimensions by default with `all-MiniLM-L6-v2`).

The system is designed **free-tier first**: you can run every database, queue, embedding model, and LLM locally via Docker Compose and Ollama with zero paid API keys required, or swap to a hosted provider like Groq through a single configuration change in the LLM abstraction layer. For a deeper walkthrough of the project vision and architecture, see [00-PROJECT-OVERVIEW.md](docs/00-PROJECT-OVERVIEW.md) and [02-SYSTEM-ARCHITECTURE.md](docs/02-SYSTEM-ARCHITECTURE.md).

---

## ✨ Features

- **GitHub App Integration & Webhook Automation**: Connects to repositories via a GitHub App (using Octokit and fine-grained installation tokens rather than broad OAuth scopes) and listens for `pull_request` and `push` events at `POST /api/webhooks/github` (see [06-GITHUB-INTEGRATION.md](docs/06-GITHUB-INTEGRATION.md)).
- **Code-Aware RAG Q&A**: Parses and chunks source files along syntactic boundaries (functions, classes, methods) instead of arbitrary fixed-size text splits, enabling accurate natural-language answers with file path, symbol name, and line-range citations (see [07-AI-RAG-ARCHITECTURE.md](docs/07-AI-RAG-ARCHITECTURE.md)).
- **Automated & On-Demand Pull Request Analysis**: Combines PR git diffs with semantically retrieved repository context from Qdrant to detect potential bugs, edge cases, security risks, and maintainability issues, producing structured summaries and review comments (see [08-PULL-REQUEST-ANALYSIS.md](docs/08-PULL-REQUEST-ANALYSIS.md)).
- **Asynchronous Job Orchestration**: Offloads repository cloning, code chunking, embedding generation, and PR review pipelines to Redis + BullMQ background workers (`indexing_jobs`) so HTTP requests stay fast and resilient (see [09-BACKGROUND-JOBS.md](docs/09-BACKGROUND-JOBS.md)).
- **Pluggable LLM Provider Abstraction**: Switch seamlessly between local inference with **Ollama** (primary) and hosted inference with **Groq** (optional) via `LLM_PROVIDER` without modifying retrieval or prompt logic (see [15-ARCHITECTURE-DECISIONS.md](docs/15-ARCHITECTURE-DECISIONS.md)).
- **Modern Developer Dashboard**: React + TypeScript SPA built with Vite, Tailwind CSS, React Router, and TanStack Query featuring repository onboarding, live indexing progress, multi-turn codebase chat, and PR review inspection (see [03-UI-UX-DESIGN-SPECIFICATION.md](docs/03-UI-UX-DESIGN-SPECIFICATION.md)).
- **Zero-Cost Local Development**: Runs completely on open-source infrastructure (MongoDB, Qdrant, Redis, Ollama, `all-MiniLM-L6-v2`) with Docker Compose orchestration and GitHub Actions CI/CD (see [13-DEPLOYMENT-GUIDE.md](docs/13-DEPLOYMENT-GUIDE.md)).

---

## 🏗️ Architecture

The application uses a **three-service architecture** backed by MongoDB, Redis, Qdrant, and an LLM runtime. The Node.js/Express service acts as the single authenticated boundary for clients and GitHub webhooks, while the Python/FastAPI service runs on an internal network with no direct client exposure.

```mermaid
flowchart LR
    User["Developer Browser"] -->|"HTTP :5173 (Dev) / :80 (Prod)"| FE["Frontend<br/>React + TypeScript + Vite / Nginx"]
    FE -->|"REST API + JWT (:3001)"| BE["Backend API<br/>Node.js + Express"]

    GH["GitHub<br/>GitHub App + Webhooks"] -->|"POST /api/webhooks/github"| BE
    BE <-->|"Octokit REST API"| GH

    BE -->|"Mongoose ODM"| MONGO[("MongoDB<br/>users, repositories, conversations,<br/>messages, indexing_jobs,<br/>pull_requests, reviews")]
    BE -->|"BullMQ Enqueue"| REDIS[("Redis<br/>Job Queues")]
    REDIS -->|"Worker Consume"| WORKER["BullMQ Workers"]

    BE -->|"Internal HTTP (:8000)"| AI["AI Service<br/>Python + FastAPI + LangChain"]
    WORKER -->|"Internal HTTP (:8000)"| AI

    AI -->|"gRPC / HTTP (:6333)"| QDRANT[("Qdrant<br/>code_embeddings (384-dim)")]
    AI -->|"Provider Abstraction"| LLM["LLM Runtime<br/>Ollama (Local) / Groq (Optional)"]
```

### Communication & Service Boundaries

| Path | Protocol / Mechanism | Purpose | Reference |
| :--- | :--- | :--- | :--- |
| **Frontend → Backend** | HTTP REST + JWT (`:5173` / `:80` → `:3001`) | User auth, repo management, codebase chat, PR review views | [14-API-REFERENCE.md](docs/14-API-REFERENCE.md) |
| **Backend → AI Service** | Internal REST (`:3001` → `:8000`, no user JWT) | Code chunking/indexing, RAG queries, PR diff analysis | [02-SYSTEM-ARCHITECTURE.md](docs/02-SYSTEM-ARCHITECTURE.md) |
| **Backend → MongoDB** | Mongoose ODM (`:27017`) | Persists `users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews` | [05-DATABASE-DESIGN.md](docs/05-DATABASE-DESIGN.md) |
| **Backend ↔ Redis** | BullMQ (`:6379`) | Queues and retries async indexing and PR review jobs | [09-BACKGROUND-JOBS.md](docs/09-BACKGROUND-JOBS.md) |
| **AI Service → Qdrant** | Qdrant Python Client gRPC/HTTP (`:6333`) | Upserts and searches `code_embeddings` filtered by `repository_id` | [07-AI-RAG-ARCHITECTURE.md](docs/07-AI-RAG-ARCHITECTURE.md) |
| **GitHub ↔ Backend** | Webhooks + Octokit API | Receives HMAC-verified `pull_request`/`push` events and fetches repo files/diffs | [06-GITHUB-INTEGRATION.md](docs/06-GITHUB-INTEGRATION.md) |

### Example: Internal RAG Query Contract & Qdrant Payload

When a developer asks a question in the chat UI, the Node.js backend verifies JWT ownership in MongoDB and calls `POST http://ai-service:8000/api/v1/query`:

```json
{
  "repository_id": "6745a1b2c3d4e5f600001234",
  "user_id": "6745a1b2c3d4e5f600009999",
  "repository_name": "acme/web-api",
  "question": "How are GitHub webhook signatures verified before queuing a PR job?",
  "history": [
    { "role": "user", "content": "Where are GitHub webhooks handled?" },
    { "role": "assistant", "content": "Incoming events hit POST /api/webhooks/github in the Express backend." }
  ],
  "top_k": 6
}
```

Qdrant filters the `code_embeddings` collection by `repository_id` and returns matching syntactic chunks with metadata for grounded citations:

```json
{
  "id": "chunk_8f21c9",
  "vector": [0.0142, -0.0381, "... (384 dims for all-MiniLM-L6-v2)"],
  "payload": {
    "repository_id": "6745a1b2c3d4e5f600001234",
    "file_path": "backend/src/middleware/verifyWebhook.js",
    "language": "javascript",
    "symbol_name": "verifyGitHubSignature",
    "symbol_type": "function",
    "start_line": 12,
    "end_line": 39,
    "commit_sha": "a94e31f"
  }
}
```

---

## 🛠️ Tech Stack

| Layer | Technologies | Role in System |
| :--- | :--- | :--- |
| **Frontend** | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query | Responsive SPA, client routing, server-state caching, chat & PR review UI |
| **Backend API** | Node.js, Express.js, Mongoose ODM, Octokit, JSON Web Tokens (JWT) | REST gateway, auth middleware, GitHub App & webhook handler, service proxy |
| **AI Service** | Python, FastAPI, LangChain, LangGraph (future), Qdrant Client, Pydantic | Code-aware chunking, embedding generation, RAG retrieval, PR diff analyzer |
| **Databases** | MongoDB, Qdrant | App data (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) & vector store (`code_embeddings`) |
| **Queue & Workers** | Redis, BullMQ | Asynchronous background job queues for repo indexing, embeddings, and PR reviews |
| **LLM & Embeddings** | Ollama (primary local), Groq (optional hosted), `all-MiniLM-L6-v2` (384-dim) | Pluggable LLM provider abstraction and local dense vector embeddings |
| **Infrastructure & CI/CD** | Docker, Docker Compose, Nginx, GitHub Actions | Multi-container local/prod environments, reverse proxy, automated lint/test CI |

---

## 🚀 Quick Start

For full environment tables, production Docker Compose profiles, and troubleshooting, see [13-DEPLOYMENT-GUIDE.md](docs/13-DEPLOYMENT-GUIDE.md).

### Prerequisites

| Tool | Recommended Version | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `20.x` LTS (`>= 18.x`) | Backend API, BullMQ workers, and Vite frontend |
| **Python** | `3.11+` (`>= 3.10`) | FastAPI AI service and embedding/RAG pipeline |
| **Docker & Docker Compose** | Docker `24+`, Compose `v2+` | Running MongoDB, Redis, Qdrant (and full stack in prod) |
| **Ollama** | Latest ([ollama.com](https://ollama.com)) | Free local LLM inference |
| **GitHub App** | Configured in GitHub Developer Settings | App ID, private `.pem` key, Client ID/Secret, and Webhook Secret |

### 1. Clone and Configure Environment

```bash
git clone https://github.com/<your-username>/Git-Analyzer.git
cd Git-Analyzer
cp .env.example .env
```

Update `.env` with your local values (at minimum `JWT_SECRET`, `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY_PATH`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GITHUB_WEBHOOK_SECRET`). Keep `LLM_PROVIDER=ollama` for free local inference, or set `LLM_PROVIDER=groq` with `GROQ_API_KEY` for hosted inference.

### 2. Pull the Local LLM Model

```bash
ollama pull qwen2.5-coder:7b
curl http://localhost:11434/api/tags
```

### 3. Option A — Hybrid Local Development (Recommended for Coding)

Run MongoDB, Redis, and Qdrant in Docker while running `backend`, `ai-service`, and `frontend` locally with hot-reload:

```bash
# 1. Start stateful databases (MongoDB :27017, Redis :6379, Qdrant :6333)
docker compose -f docker/docker-compose.dev.yml up -d

# 2. Terminal 1 — Start Node.js API & BullMQ workers (port 3001)
cd backend
npm install
npm run dev

# 3. Terminal 2 — Start Python FastAPI AI service (port 8000)
cd ai-service
python -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 4. Terminal 3 — Start React + Vite frontend (port 5173)
cd frontend
npm install
npm run dev
```

### 4. Option B — Full Stack via Docker Compose

```bash
docker compose -f docker/docker-compose.yml up --build -d
```

### 5. Access the Services

| Service | Local Dev URL | Production Compose URL |
| :--- | :--- | :--- |
| **Frontend (React SPA)** | `http://localhost:5173` | `http://localhost:80` |
| **Backend API (Express)** | `http://localhost:3001` | `http://localhost/api` (via Nginx) |
| **AI Service (FastAPI Docs)** | `http://localhost:8000/docs` | Internal Docker network (`ai-service:8000`) |
| **Qdrant Dashboard** | `http://localhost:6333/dashboard` | Internal Docker network (`qdrant:6333`) |

---

## 📚 Documentation

All architectural, product, database, AI, security, and learning specifications live in the [`docs/`](docs/) directory:

| Document | Topic |
| :--- | :--- |
| [00-PROJECT-OVERVIEW.md](docs/00-PROJECT-OVERVIEW.md) | Vision, capabilities, high-level architecture, and project summary |
| [01-PRODUCT-REQUIREMENTS.md](docs/01-PRODUCT-REQUIREMENTS.md) | User personas, functional requirements, user stories, and MVP scope |
| [02-SYSTEM-ARCHITECTURE.md](docs/02-SYSTEM-ARCHITECTURE.md) | Three-service topology, service boundaries, network flows, and sequence diagrams |
| [03-UI-UX-DESIGN-SPECIFICATION.md](docs/03-UI-UX-DESIGN-SPECIFICATION.md) | Frontend routes, page wireframes, Tailwind design tokens, and component patterns |
| [04-BACKEND-ARCHITECTURE.md](docs/04-BACKEND-ARCHITECTURE.md) | Express layering, controllers, middleware, services, and AI service proxy |
| [05-DATABASE-DESIGN.md](docs/05-DATABASE-DESIGN.md) | MongoDB schemas (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) and Qdrant `code_embeddings` |
| [06-GITHUB-INTEGRATION.md](docs/06-GITHUB-INTEGRATION.md) | GitHub App setup, installation tokens, Octokit patterns, and webhook HMAC verification |
| [07-AI-RAG-ARCHITECTURE.md](docs/07-AI-RAG-ARCHITECTURE.md) | Code-aware chunking, `all-MiniLM-L6-v2` embeddings, Qdrant retrieval, prompts, and LLM abstraction |
| [08-PULL-REQUEST-ANALYSIS.md](docs/08-PULL-REQUEST-ANALYSIS.md) | PR diff parsing, context retrieval, structured review schema, and GitHub comment posting |
| [09-BACKGROUND-JOBS.md](docs/09-BACKGROUND-JOBS.md) | Redis + BullMQ queue design, worker lifecycles, retries, and progress updates |
| [10-SECURITY-AND-PRIVACY.md](docs/10-SECURITY-AND-PRIVACY.md) | JWT auth, secret handling, webhook verification, prompt-injection defenses, and data privacy |
| [11-IMPLEMENTATION-ROADMAP.md](docs/11-IMPLEMENTATION-ROADMAP.md) | Phased build plan (Phase 0 through Phase 8) with tasks and acceptance criteria |
| [12-TESTING-STRATEGY.md](docs/12-TESTING-STRATEGY.md) | Unit, integration, RAG evaluation, and end-to-end testing strategy across services |
| [13-DEPLOYMENT-GUIDE.md](docs/13-DEPLOYMENT-GUIDE.md) | Local hybrid setup, environment variable reference, Docker Compose, Nginx, and CI/CD |
| [14-API-REFERENCE.md](docs/14-API-REFERENCE.md) | Complete REST API contracts for Backend (`/api/*`) and AI Service (`/api/v1/*`) |
| [15-ARCHITECTURE-DECISIONS.md](docs/15-ARCHITECTURE-DECISIONS.md) | Architecture Decision Records (ADRs) explaining key technology and design choices |
| [16-LEARNING-GUIDE.md](docs/16-LEARNING-GUIDE.md) | Student-friendly guide explaining full-stack, RAG, queues, and AI engineering concepts |

---

## 📊 Project Status

All core and post-MVP implementation phases (**Phases 0–10**: Frontend SPA with Symbol Search & Architecture Insights, Backend API + BullMQ workers + GitHub PR Review Publishing, Multi-Branch Qdrant RAG with Agentic Symbol Tracing, OpenRouter/Ollama/Groq support, Standalone MCP Server (`mcp-server/`), Full-Stack E2E verification (`e2e/`), Docker Compose / Nginx deployment configs, and GitHub Actions CI) are **100% built and verified**.

For detailed milestone checklists, verified test counts, and runtime setup prerequisites (such as Qdrant, Redis, Ollama/Groq/OpenRouter, and GitHub App credentials), check **[PROJECT_STATUS.md](PROJECT_STATUS.md)**.

---

## 🤝 Contributing

Contributions are welcome from students, full-stack engineers, and AI builders! To contribute:

1. **Read the Docs First**: Review [02-SYSTEM-ARCHITECTURE.md](docs/02-SYSTEM-ARCHITECTURE.md), [11-IMPLEMENTATION-ROADMAP.md](docs/11-IMPLEMENTATION-ROADMAP.md), and [AGENTS.md](AGENTS.md) (when present) before starting work.
2. **Create a Focused Branch**: Branch from `main` using descriptive names such as `feat/code-aware-chunker` or `fix/webhook-hmac-check`.
3. **Keep Boundaries Clean**: Respect service responsibilities (`frontend/` for UI, `backend/` for auth/GitHub/MongoDB/BullMQ orchestration, `ai-service/` for chunking/embeddings/RAG/LLM).
4. **Add Tests & Keep Docs Synced**: Follow [12-TESTING-STRATEGY.md](docs/12-TESTING-STRATEGY.md) and update matching files in `docs/` whenever APIs, schemas, or environment variables change.
5. **Open a Pull Request**: Describe the motivation, implementation details, and how you verified your changes.

---

## 📄 License

This project is licensed under the **MIT License**. See the `LICENSE` file in the repository root for details.
