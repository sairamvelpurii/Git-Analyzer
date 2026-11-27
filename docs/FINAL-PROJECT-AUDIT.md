# Final Project Audit — Git-Analyzer

**Audit Date:** 2026-11-27  
**Repository:** `Git-Analyzer` (`https://github.com/sairamvelpurii/Git-repo-intelligence`)

---

## 1. Project Overview

`Git-Analyzer` (AI Codebase & Pull Request Analyzer) is a full-stack developer intelligence platform that connects to GitHub repositories (either via a GitHub App installation or directly via public repository URL), ingests and indexes source code into semantic vector embeddings in Qdrant, answers natural-language codebase questions via Retrieval-Augmented Generation (RAG) with clickable file/line citations, and runs automated AI code reviews on Pull Requests.

---

## 2. Implemented Architecture

The codebase implements a **three-service monorepo** plus an optional **Model Context Protocol (MCP) stdio server** and **full-stack E2E suite**:

1. **Frontend (`frontend/`, React + TypeScript + Vite):** Serves 6 public pages (`/`, `/features`, `/architecture`, `/about`, `/login`, `/register`) and 9 workspace pages (`/app/dashboard`, `/app/repos`, `/app/repos/:repoId`, `/app/repos/:repoId/files`, `/app/chat`, `/app/repos/:repoId/chat`, `/app/pulls`, `/app/repos/:repoId/pulls`, `/app/repos/:repoId/pulls/:prNumber`, `/app/history`, `/app/settings`). Supports live backend REST + SSE streaming AND an offline local-storage **Demo Mode**.
2. **Backend (`backend/`, Node.js 22 + Express 5 ES Modules):** Owns user registration/login (JWT), AES-256-GCM token encryption, GitHub App OAuth/Octokit integration, public GitHub URL ingestion, webhook signature verification (`HMAC-SHA256`), MongoDB persistence (7 Mongoose models), rate limiting, and BullMQ job dispatch (with an in-process async fallback when Redis is absent in `development` or when `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true`).
3. **AI Service (`ai-service/`, Python 3.13 + FastAPI + Pydantic v2):** Owns Python AST / regex-brace / Markdown / sliding-window chunking (`chunker.py`), CPU ONNX embeddings via `fastembed` (`sentence-transformers/all-MiniLM-L6-v2`, 384 dims), Qdrant vector storage (`QdrantVectorStore` supporting Qdrant server/cloud HTTP, `local` embedded disk, or `:memory:`), multi-step Agentic RAG (`planner -> retriever -> symbol_tracer -> verifier -> synthesizer`), and structured PR diff analysis (`pr_analyzer.py`).
4. **MCP Server (`mcp-server/`, Node 20+ zero-dependency stdio JSON-RPC 2.0):** Exposes `list_repositories`, `search_codebase`, `search_symbols`, and `get_pull_request_reviews` to external IDE coding assistants over live Backend REST APIs.

---

## 3. Technologies & Verified Versions Used

| Layer | Technology & Installed/Locked Version | Notes |
| :--- | :--- | :--- |
| **Runtime** | Node.js `v22.17.0`, npm `11.4.2`, Python `3.13.3` | Verified on host |
| **Frontend** | `react` `^19.3.1`, `react-router-dom` `^7.18.7`, `@tanstack/react-query` `^5.108.4`, `zustand` `^5.1.0`, `tailwindcss` `^4.3.5`, `vite` `8.4.0`, `typescript` `^5.8.3`, `vitest` `^5.1.2` | Strict TS mode enabled |
| **Backend** | `express` `^5.1.0`, `mongoose` `^9.13.1`, `@octokit/app` `^16.1.4`, `@octokit/rest` `^22.0.1`, `bullmq` `^6.7.10`, `ioredis` `^6.1.0`, `zod` `^4.0.0`, `jsonwebtoken` `^9.0.3`, `bcryptjs` `^3.0.3`, `helmet` `^8.1.0`, `express-rate-limit` `^7.5.0`, `jest` `^29.7.0` | ES Modules (`"type": "module"`) |
| **AI Service** | `fastapi` `0.165.0`, `uvicorn` `0.54.0`, `pydantic` `2.14.4`, `pydantic-settings` `2.16.3`, `qdrant-client` `1.20.0`, `fastembed` `0.9.1`, `onnxruntime` `1.32.0`, `httpx` `0.29.0`, `pytest` `9.2.0` | **Spec vs. Actual:** Docs mention LangChain/LangGraph; implementation uses clean native Python async clients (`httpx` + custom pipeline) with zero LangChain bloat |
| **Data Stores** | MongoDB Atlas (live connected via `mongodb+srv://`), Qdrant (`local` embedded disk locally / Qdrant Cloud ready), Redis (optional locally) | Docker not installed on audit workstation |

---

## 4. Feature Implementation Classification

*(Classification is based strictly on code inspection and runtime verification—never UI presence alone.)*

### Completed Features (Verified End-to-End or via Live Integration)
- **User Registration, Login, Logout & Profile Preferences:** Verified live against MongoDB Atlas (`201`, `401`, `200`, token revocation `401`) and via Jest (`auth.test.js`).
- **Repository Connection (Public GitHub URL) & Management:** Verified live connecting `sindresorhus/is` and `sairamvelpurii/Git-repo-intelligence`, listing, filtering, disconnecting with Qdrant cascade vector purge.
- **File Explorer & AST Symbol Search:** Verified live tree fetch, file content viewer, citation line range highlighting, and Python AST / regex-brace symbol search (`GET /api/repositories/:id/symbols`).
- **Repository Indexing Pipeline:** Verified live (`sindresorhus/is`: 13 files -> 646 chunks embedded via `fastembed` `all-MiniLM-L6-v2` into Qdrant) and via Jest + pytest + E2E. Duplicate active indexing guard added and verified.
- **Multi-Branch Indexing & Branch-Scoped Queries:** Verified via Jest (`indexing.test.js`, `conversations.test.js`), pytest (`test_indexing.py`, `test_rag.py`), and E2E (`full-workflow.test.js`).
- **Codebase Q&A (RAG + Agentic Symbol Tracing + SSE Streaming + History):** Verified live against OpenRouter (`openrouter/free`) with real citations and unrelated-question refusal, plus SSE streaming in E2E (`full-workflow.test.js`) and Jest.
- **Pull Request Sync, AI PR Diff Analysis, Review History & `.md` Export:** Verified live syncing 30 PRs from `sindresorhus/is`, running live OpenRouter PR analysis (`/api/v1/analyze-pr` returning 4 line-accurate structured findings in 7.29s), persisting review history, and Jest tests (now works for public repos without `installationId` too!).
- **Codebase Architecture Insights:** Verified live (`sindresorhus/is` returning directory, language, and symbol stats) and via E2E/Vitest.
- **Standalone MCP Server (`mcp-server/`):** Verified via live HTTP E2E (`full-workflow.test.js`) and Node test runner (`server.test.js`).

### Partially Completed Features (Code Complete, Live External Credentials/Infra Blocked)
- **GitHub App OAuth Install Flow (`/api/github/install`, `/api/github/callback`, `/api/github/repositories`):** Code and OAuth CSRF/open-redirect tests pass cleanly, **but live execution is BLOCKED** on this workstation because GitHub App credentials (`GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `.pem` private key) are not configured.
- **Private Repository Access & Publishing AI Reviews to GitHub (`POST /api/pull-requests/:id/publish`, `autoPublishPrReviews`):** Business logic and mocked Octokit tests pass cleanly, **but live GitHub execution is BLOCKED** without a configured GitHub App installation.
- **Live GitHub Webhook Delivery (`POST /api/webhooks/github`):** Raw-body HMAC verification, idempotency, `pull_request` upsert, incremental `push` delta indexing, and `installation.deleted` unlinking pass in Jest/E2E, **but live GitHub webhook delivery is BLOCKED** without a public webhook URL and `GITHUB_WEBHOOK_SECRET`.
- **Redis + BullMQ Distributed Workers (`indexingWorker.js`, `prAnalysisWorker.js`):** Implemented and syntactically clean, **but Redis and Docker are not installed on the audit host**, so live Redis queue execution was not run locally (backend used in-process fallback).
- **Groq & Local Ollama LLM Inference:** Implemented in `llm_provider.py` and factory-tested (`test_rag.py`), **but neither Ollama daemon nor `GROQ_API_KEY` is active on the audit host** (Groq default `llama-3.1-8b-instant` also needs updating by users to active Groq models such as `openai/gpt-oss-20b`).

### Missing Features (Documented in Specs, Not Implemented)
- **`httpOnly` Cookie Refresh Token Rotation (`docs/10-SECURITY-AND-PRIVACY.md`):** Implemented as single 7-day Bearer JWT stored in `localStorage` rather than 15-min memory access token + `httpOnly` cookie `/api/auth/refresh`.
- **Redis-Backed Security Denylists / Replay Caches (`tokenRevocation.js`, `processedDeliveries`, `oauthStateStore`, `rateLimiter`):** Currently in-memory single-process Maps/Sets.
- **Production Cloud Deployment & Live Smoke Verification:** No PaaS CLI tools (`vercel`, `render`, `railway`, `flyctl`) or user cloud accounts are linked here (`BLOCKED` pending user execution).

---

## 5. Known Bugs Found & Fixed During This Audit

1. **Public Repo PR Analysis Wrongly Blocked (`pullRequests.service.js`):** `triggerPullRequestAnalysis` rejected repos with `!repo.installationId` with a copy-pasted GitHub comment-posting error, blocking public URL repos from running AI PR analysis. **Fixed + tested.**
2. **Crash on Fallback PR Detail Fetch (`logger.js`):** `pullRequests.service.js:241` called `logger.debug(...)`, which did not exist on `logger` (`info`, `warn`, `error` only), causing HTTP 500 whenever GitHub `pulls.listFiles` returned 500. **Fixed + tested.**
3. **OpenRouter Null Content Serialization (`llm_provider.py`, `pr_analyzer.py`):** Reasoning models on `openrouter/free` occasionally returned `"content": null` inside the JSON choice when `max_tokens=2000` was exhausted, which `str(None)` converted to `"None"` and persisted as a fake low-risk summary. **Fixed** (`None` -> `""`, raised `max_tokens=3000`, and raised `LLMProviderError` on empty output) **+ verified live & in pytest.**
4. **Duplicate Concurrent Indexing Jobs (`indexing.service.js`):** Concurrent `POST /api/repositories/:id/index` calls while already `queued`/`indexing` spawned duplicate jobs. **Fixed + tested.**
5. **Multi-Origin CORS & Production Redis-Optional Flag (`config.js`, `app.js`, `queue.service.js`):** Added comma-separated `CORS_ORIGIN` parsing and opt-in `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` for single-instance cloud deploys without Redis.
6. **Case-Sensitive XML Tag Escaping (`rag_qa.py`, `pr_review.py`):** Upgraded prompt-injection tag sanitization to `re.IGNORECASE` and tightened `hybrid_rerank_hits` slicing (`ranked[:max(1, top_k)]`) + SSE retrieval exception catching (`query.py`).
7. **Frontend UI Bugs (`SettingsPage.tsx`, `DashboardPage.tsx`, `LoginPage.tsx`, `FileExplorerPage.tsx`, `apiClient.ts`):** Removed hardcoded `@maya-lin` / `#58291044` when disconnected, removed fake unpersisted checkbox in Settings, cleared hardcoded `DevPassword2026` from Login form, fixed `null/null` LLM label on Dashboard, and surfaced GitHub fetch errors in `FileExplorerPage`.
8. **Deployment Missing Files:** Created `frontend/.env.example`, `frontend/vercel.json` (SPA routing rewrite), and `render.yaml` Blueprint.

---

## 6. Technical Debt

- JS/TS/Go/Java/Rust chunking relies on regex + brace counting rather than Tree-sitter AST parsing.
- In-memory security caches (`tokenRevocation`, `oauthStateStore`, `processedDeliveries`) prevent horizontal backend scaling without Redis backing.
- Default `GroqProvider` fallback model (`llama-3.1-8b-instant`) is outdated against Groq's current free catalog (`openai/gpt-oss-20b` / `openai/gpt-oss-120b`).
- Automated frontend Vitest tests (`App.test.tsx`) exercise UI flows via Demo Mode and route guards rather than mocking live `fetch` HTTP calls against `ChatPage`/`PRAnalysisPage`.
- `pip-audit` is not installed in `ai-service/.venv` or `.github/workflows/ci.yml`.

---

## 7. Current Project Readiness Summary

- **Local Development / Testing (Public Repos + MongoDB Atlas + OpenRouter):** **READY**
- **Docker Full-Stack Local Deployment:** **READY WITH LIMITATIONS** (Compose/Dockerfiles authored; untested on this host due to missing Docker runtime)
- **Public Cloud Demo (Vercel + Render/Railway + Atlas + Qdrant Cloud):** **READY WITH LIMITATIONS** (configs prepared; requires user cloud accounts, >=1 GB AI RAM for large repos, `AI_INTERNAL_SECRET`, and `GITHUB_PUBLIC_TOKEN`)
- **Production Private Repos / Commercial Multi-Tenant SaaS:** **NOT READY** (requires GitHub App credentials, Redis-backed BullMQ + token revocation, `httpOnly` cookie refresh auth, and paid compute/LLM quotas)
