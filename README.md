# 🔍 Git-Analyzer — AI Codebase & Pull Request Analyzer

**Connect any public or private GitHub repository, ask natural-language questions grounded in exact file and line citations, and run automated AI Pull Request reviews.**

[![Architecture](https://img.shields.io/badge/Architecture-3--Service%20Monorepo-0ea5e9)](#%EF%B8%8F-architecture)
[![AI](https://img.shields.io/badge/LLM-Ollama%20%7C%20OpenRouter%20%7C%20Groq-10b981)](#%EF%B8%8F-tech-stack)
[![MCP](https://img.shields.io/badge/MCP-Stdio%20Server-6366f1)](#%E2%9C%A8-main-features)

---

## Overview

**Git-Analyzer** (`Git Intelligence`) is a developer intelligence platform designed to help engineers onboard onto unfamiliar codebases and review Pull Requests faster without mandatory paid AI subscriptions.

- Paste any **public GitHub repository URL** immediately (`https://github.com/owner/repo`)—or install a **GitHub App** for private repositories, webhooks, and posting reviews directly onto GitHub PRs.
- Source code is parsed into function, class, method, and section chunks (Python AST + regex/brace extraction for JS/TS/Go/Java/Rust/C/C#/C++ + Markdown/config windows), embedded into **Qdrant** vectors (`sentence-transformers/all-MiniLM-L6-v2`, 384d), and queried via **Agentic RAG** (`planner -> retriever -> symbol_tracer -> verifier -> synthesizer`) with strict `userId` + `repositoryId` + `branch` tenant isolation.
- Supports local zero-cost LLMs (**Ollama**) as well as hosted APIs (**OpenRouter** and **Groq**).

---

## ✨ Main Features

- **Public URL & GitHub App Repository Onboarding:** Connect public repositories directly by URL/slug with zero GitHub App setup, or link a GitHub App installation for private repos, OAuth, and `HMAC-SHA256`-verified webhooks (`pull_request` + incremental `push` delta updates).
- **Multi-Branch Indexing & AST Symbol Search:** Index and query multiple branches independently, search extracted functions/classes/methods (`Files | Symbols` switcher), and jump directly to exact highlighted line ranges.
- **Grounded RAG Codebase Chat (with SSE Streaming):** Real-time token streaming (`text/event-stream`), prompt-injection XML boundary defense, clickable file/line citations, conversation persistence, and `agentTrace` transparency.
- **Automated & On-Demand Pull Request Analysis:** Annotates unified diffs (`[L<num>]`), retrieves surrounding repository context from Qdrant, flags potential bugs/security/testing issues as structured severity-ranked findings, saves review history, exports `.md` reports, and optionally publishes reviews back to GitHub.
- **Codebase Architecture Insights:** Displays language distribution, top directory modules, and AST symbol breakdowns per repository branch.
- **Standalone MCP Server (`mcp-server/`):** Zero-dependency Node 20+ stdio JSON-RPC 2.0 server exposing `list_repositories`, `search_codebase`, `search_symbols`, and `get_pull_request_reviews` to IDE coding assistants.
- **Offline Demo Mode:** Preview the full React workspace locally without running any database.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    User["Developer Browser"] -->|"HTTPS / REST + SSE + Bearer JWT"| FE["Frontend (frontend/)\nReact 19 + TypeScript + Vite"]
    FE -->|"REST API (/api/*)"| BE["Backend Gateway (backend/)\nNode.js 22 + Express 5"]
    GH["GitHub (REST, Raw, App Webhooks)"] <-->|"Octokit / HMAC-SHA256"| BE
    BE <-->|"Mongoose ODM"| MONGO[("MongoDB\n7 collections scoped by userId")]
    BE <-->|"BullMQ / Optional In-Process Fallback"| REDIS[("Redis\n(Optional in dev / opt-in prod)")]
    BE -->|"Internal HTTP + X-Internal-Secret"| AI["AI Service (ai-service/)\nPython 3.13 + FastAPI"]
    AI <-->|"HTTP / Embedded Disk"| QDRANT[("Qdrant Vector DB\ncode_embeddings (384d)")]
    AI -->|"Provider Abstraction"| LLM["LLM Provider\nOllama | OpenRouter | Groq"]
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript (strict), Vite 8, Tailwind CSS v4, React Router v7, TanStack Query v5, Zustand |
| **Backend API** | Node.js 22 (ESM), Express 5, Mongoose 9, Zod v4, `jsonwebtoken`, `bcryptjs`, `@octokit/app`, `@octokit/rest`, BullMQ, `ioredis` |
| **AI Service** | Python 3.13, FastAPI, Pydantic v2, `qdrant-client`, `fastembed` (`all-MiniLM-L6-v2` ONNX), `httpx` |
| **Data Stores** | MongoDB (Local / Atlas M0), Qdrant (Server / Cloud / Embedded disk `local`), Redis (Optional / Upstash) |
| **Infrastructure & Tooling** | Docker Compose, Nginx, GitHub Actions CI, Vercel SPA rewrite (`vercel.json`), Render Blueprint (`render.yaml`), `mcp-server/` |

---

## 💻 Local Installation & Environment Setup

### Prerequisites
- **Node.js** `20+` (`v22.17.0` verified)
- **Python** `3.10+` (`3.13.3` verified)
- **MongoDB** (local Docker or MongoDB Atlas M0 free URI)
- **LLM Runtime:** Ollama locally (`http://127.0.0.1:11434`), **OR** `OPENROUTER_API_KEY`, **OR** `GROQ_API_KEY`
- *(Optional)* Docker Desktop for Redis + standalone Qdrant + Nginx production compose

### 1. Clone & Configure Environment Files

```bash
git clone https://github.com/sairamvelpurii/Git-repo-intelligence.git
cd Git-repo-intelligence
```

Copy the example environment templates:
- Root (for Docker Compose): `cp .env.example .env`
- Backend: `cp backend/.env.example backend/.env` (set `MONGODB_URI`, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`)
- AI Service: `cp ai-service/.env.example ai-service/.env` (set `QDRANT_URL=local` for zero-Docker embedded storage, plus `LLM_PROVIDER=ollama` or `openrouter` with `OPENROUTER_API_KEY`)
- Frontend: `cp frontend/.env.example frontend/.env` (`VITE_API_URL=http://localhost:3001/api`)

---

## ▶️ How to Run Each Service

Run all three services in separate terminals (with MongoDB reachable and `QDRANT_URL=local` in `ai-service/.env`, no Docker or Redis is required locally):

```bash
# Terminal 1 — Python AI Service (port 8000)
cd ai-service
python -m venv .venv
# Windows: .venv\Scripts\Activate.ps1   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Terminal 2 — Node.js Express Backend (port 3001)
cd backend
npm install
npm run dev

# Terminal 3 — React + Vite Frontend (port 5173)
cd frontend
npm install
npm run dev
```

Open **[http://localhost:5173](http://localhost:5173)**.

### Run Verification Test Suites

```bash
cd frontend && npm run typecheck && npm run build && npm test
cd backend && npm test
cd ai-service && pytest -v
cd mcp-server && npm test
cd e2e && npm test
```

---

## ☁️ How to Deploy

See **[docs/DEPLOYMENT-ARCHITECTURE.md](docs/DEPLOYMENT-ARCHITECTURE.md)** for full architecture, cost tables, and free-tier constraints, and **[docs/DEPLOYMENT-GUIDE.md](docs/DEPLOYMENT-GUIDE.md)** for exact step-by-step instructions across:
- **Frontend:** Vercel (`frontend/vercel.json` included)
- **Backend & AI Service:** Render (`render.yaml` included), Railway, or Fly.io (`>= 1 GB` RAM recommended for AI Service `fastembed`)
- **Databases & Inference:** MongoDB Atlas (M0), Qdrant Cloud (Free Cluster), OpenRouter / Groq, and optional Upstash Redis

---

## ⚠️ Known Limitations

- Public repos without `GITHUB_PUBLIC_TOKEN` share GitHub's `60 req/hr` unauthenticated REST quota per IP; setting a read-only `GITHUB_PUBLIC_TOKEN` raises this to `5,000 req/hr`.
- Indexing is capped at `150` files per run and `200 KB` per file; only supported source/config extensions in `backend/src/utils/fileFilter.js` are indexed.
- Non-Python languages use heuristic regex/brace chunking rather than full Tree-sitter AST parsing.
- Private repositories, GitHub webhooks, and posting PR review comments onto GitHub require configuring a GitHub App.
- Local Ollama cannot serve cloud deployments automatically; cloud deploys require OpenRouter, Groq, or an encrypted tunnel.
- See **[docs/KNOWN-LIMITATIONS.md](docs/KNOWN-LIMITATIONS.md)** and **[docs/FINAL-PROJECT-AUDIT.md](docs/FINAL-PROJECT-AUDIT.md)** for the complete list.

---

## 📚 Audit, Security & Operations Docs

- **[docs/FINAL-PROJECT-AUDIT.md](docs/FINAL-PROJECT-AUDIT.md)** — Completed vs. partial vs. missing features, fixes applied, technical debt
- **[docs/PRODUCTION-TEST-REPORT.md](docs/PRODUCTION-TEST-REPORT.md)** — Feature-by-feature & Scenario A–D verification results
- **[docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md)** — Auth, isolation, prompt-injection, webhook HMAC, dependency scans
- **[docs/DEPLOYMENT-ARCHITECTURE.md](docs/DEPLOYMENT-ARCHITECTURE.md)** — Provider selection, memory benchmarks, cost estimates
- **[docs/DEPLOYMENT-GUIDE.md](docs/DEPLOYMENT-GUIDE.md)** — Cloud & Docker deployment runbooks
- **[docs/KNOWN-LIMITATIONS.md](docs/KNOWN-LIMITATIONS.md)** — Verified scale, AI, and operational limits
- **[docs/OPERATIONS-GUIDE.md](docs/OPERATIONS-GUIDE.md)** — Monitoring, health checks, incident playbooks, secret rotation
- **[PROJECT_STATUS.md](PROJECT_STATUS.md)** — Current milestone & test status
