# 11 — Implementation Roadmap

> **Document ID:** `11-IMPLEMENTATION-ROADMAP.md`  
> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, full-stack engineers, and AI coding agents  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `01-PRODUCT-REQUIREMENTS.md`, `02-SYSTEM-ARCHITECTURE.md`, `03-DATABASE-DESIGN.md`, `04-API-SPECIFICATION.md`, `05-AI-RAG-PIPELINE.md`, `06-GITHUB-INTEGRATION.md`, `07-BACKGROUND-JOBS-AND-QUEUES.md`, `08-FRONTEND-ARCHITECTURE.md`, `09-UI-UX-DESIGN-SYSTEM.md`, `10-SECURITY-AND-AUTHENTICATION.md`, `12-DEPLOYMENT-AND-DEVOPS.md`

---

## Table of Contents

1. [Roadmap Philosophy & How to Use This Guide](#1-roadmap-philosophy--how-to-use-this-guide)
2. [Phase Dependency Map](#2-phase-dependency-map)
3. [Phase 0 — Architecture & Planning](#phase-0--architecture--planning)
4. [Phase 1 — Frontend Foundation](#phase-1--frontend-foundation)
5. [Phase 2 — Backend Foundation](#phase-2--backend-foundation)
6. [Phase 3 — GitHub Integration](#phase-3--github-integration)
7. [Phase 4 — Repository Indexing](#phase-4--repository-indexing)
8. [Phase 5 — RAG Q&A](#phase-5--rag-qa)
9. [Phase 6 — Pull Request Analysis](#phase-6--pull-request-analysis)
10. [Phase 7 — Polish & Advanced Features](#phase-7--polish--advanced-features)
11. [Phase 8 — Testing & Deployment](#phase-8--testing--deployment)
12. [Gantt-style Overview](#gantt-style-overview)
13. [Parallel Work Opportunities](#parallel-work-opportunities)
14. [Definition of Done Checklist](#definition-of-done-checklist)

---

## 1. Roadmap Philosophy & How to Use This Guide

Building a multi-service AI system (`React SPA` + `Node.js/Express` + `Python/FastAPI` + `MongoDB` + `Qdrant` + `Redis/BullMQ` + `Ollama/Groq`) can easily become overwhelming if you try to wire everything together at once. This roadmap uses **vertical slices layered over solid foundations**:

1. **UI First with Mock Data (Phase 1):** You lock down routes, layouts, and component contracts early so backend APIs are shaped around real screens rather than guesswork.
2. **Core API & Auth Gateway (Phase 2):** You establish MongoDB models, JWT authentication, validation, and rate limiting before touching external GitHub APIs or AI models.
3. **Real External Data Before AI (Phase 3):** You integrate the GitHub App and safely store encrypted installation tokens so real repositories flow into MongoDB.
4. **Data Pipeline Before Reasoning (Phase 4 → Phase 5 → Phase 6):** You build code-aware indexing and Qdrant storage first, validate retrieval-augmented Q&A with real citations second, and layer automated PR diff analysis on top of that proven RAG pipeline third.
5. **Hardening & Productionization (Phase 7 → Phase 8):** You refine UX/prompts and lock down automated tests, Docker Compose, Nginx, and GitHub Actions CI.

Each phase below includes:
- **Numbered tasks** with concrete technical instructions and code/payload examples.
- **Dependencies** and **Expected outcome**.
- **Exact files to create or modify** matching the monorepo structure.
- **Acceptance criteria** and **Testing requirements** so you know objectively when a phase is complete.

---

## 2. Phase Dependency Map

```mermaid
flowchart TD
    P0["Phase 0: Architecture & Planning<br/>(Current — In Progress)"]
    P1["Phase 1: Frontend Foundation<br/>(React + Tailwind + Mock UI)"]
    P2["Phase 2: Backend Foundation<br/>(Express + MongoDB + JWT Auth)"]
    P3["Phase 3: GitHub Integration<br/>(GitHub App + Octokit + Repo Sync)"]
    P4["Phase 4: Repository Indexing<br/>(BullMQ + FastAPI + Chunking + Qdrant)"]
    P5["Phase 5: RAG Q&A<br/>(Retrieval + Ollama/Groq + Citations)"]
    P6["Phase 6: Pull Request Analysis<br/>(Webhooks + Diffs + Structured Reviews)"]
    P7["Phase 7: Polish & Advanced Features<br/>(File Explorer + Streaming + Incremental Index)"]
    P8["Phase 8: Testing & Deployment<br/>(Vitest/Jest/Pytest + Docker + CI/CD)"]

    P0 --> P1
    P1 --> P2
    P2 --> P3
    P3 --> P4
    P4 --> P5
    P5 --> P6
    P6 --> P7
    P7 --> P8
```

---

## Phase 0 — Architecture & Planning

**Status:** ✅ In Progress (completing now)  
**Estimated Duration:** 3–4 days  
**Dependencies:** None

### Tasks

- **0.1 Inspect workspace and initialize repository baseline:** Verify the root monorepo directories (`/frontend`, `/backend`, `/ai-service`, `/docs`, `/docker`), initialize Git tracking, and establish a root `.gitignore` excluding `node_modules/`, `.venv/`, `__pycache__/`, `.env`, `dist/`, and local database volumes (`qdrant_storage/`, `mongo_data/`, `redis_data/`).
- **0.2 Finalize product requirements and MVP boundaries:** Document target users, core user journeys, functional/non-functional requirements, and strict MVP vs. post-MVP boundaries in `01-PRODUCT-REQUIREMENTS.md`.
- **0.3 Define three-service system architecture:** Specify runtime ports (`5173`/`80` frontend, `3001` Node.js backend, `8000` FastAPI AI service), service boundaries, internal vs. external trust zones, and free-tier-first design decisions in `02-SYSTEM-ARCHITECTURE.md`.
- **0.4 Design database schemas and vector payloads:** Define Mongoose schemas and indexes for all 7 MongoDB collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) and the Qdrant `code_embeddings` collection schema (default `384` dimensions for `all-MiniLM-L6-v2`). See `03-DATABASE-DESIGN.md` for details.
- **0.5 Specify REST API and internal AI service contracts:** Document all public REST endpoints (`/api/auth/*`, `/api/github/*`, `/api/repos/*`, `/api/chat/*`, `/api/prs/*`, `/api/webhooks/github`) and internal FastAPI endpoints (`/internal/index`, `/internal/rag/query`, `/internal/pr/analyze`) with request/response JSON schemas and error codes. See `04-API-SPECIFICATION.md` for details.
- **0.6 Design AI/RAG pipeline, GitHub App, queues, UI system, security, and DevOps blueprints:** Author the remaining specification docs (`05` through `12`), create `AGENTS.md` with AI coding-agent conventions, and initialize `PROJECT_STATUS.md` as the live tracker.

### Expected Outcome

A complete, self-consistent technical blueprint covering product scope, architecture, schemas, API contracts, UI design system, security rules, and phased execution plan—enabling any developer or AI agent to begin coding Phase 1 without architectural ambiguity.

### Files to Create or Modify

- `docs/00-PROJECT-OVERVIEW.md`
- `docs/01-PRODUCT-REQUIREMENTS.md`
- `docs/02-SYSTEM-ARCHITECTURE.md`
- `docs/03-DATABASE-DESIGN.md`
- `docs/04-API-SPECIFICATION.md`
- `docs/05-AI-RAG-PIPELINE.md`
- `docs/06-GITHUB-INTEGRATION.md`
- `docs/07-BACKGROUND-JOBS-AND-QUEUES.md`
- `docs/08-FRONTEND-ARCHITECTURE.md`
- `docs/09-UI-UX-DESIGN-SYSTEM.md`
- `docs/10-SECURITY-AND-AUTHENTICATION.md`
- `docs/11-IMPLEMENTATION-ROADMAP.md` (this file)
- `docs/12-DEPLOYMENT-AND-DEVOPS.md`
- `.gitignore`
- `.env.example`
- `AGENTS.md`
- `PROJECT_STATUS.md`

### Acceptance Criteria

- [ ] Every core service, database collection, queue, and API route has a documented schema or contract.
- [ ] All cross-document links and file paths match the monorepo layout.
- [ ] `PROJECT_STATUS.md` reflects Phase 0 completion and Phase 1 readiness.

### Testing Requirements

- Manual documentation walkthrough: verify that a reader can trace an end-to-end request (Chat Q&A and PR Webhook) from browser → Node.js → Redis/BullMQ → Python/FastAPI → Qdrant/Ollama and back without missing payload fields.

---

## Phase 1 — Frontend Foundation

**Estimated Duration:** 1.5–2 weeks  
**Dependencies:** None (can start immediately; uses mock data aligned with `04-API-SPECIFICATION.md`)

### Tasks

- **1.1 Initialize Vite + React + TypeScript project:** Scaffold `frontend/` with `npm create vite@latest frontend -- --template react-ts`, configure strict TypeScript (`"strict": true`, path aliases `@/*` -> `./src/*` in `frontend/tsconfig.json` and `frontend/vite.config.ts`), and install `react-router-dom`, `@tanstack/react-query`, `lucide-react`, and `clsx`/`tailwind-merge`.
- **1.2 Configure Tailwind CSS with design tokens:** Install Tailwind CSS (`tailwindcss`, `postcss`, `autoprefixer`), define color palette, typography scale, spacing, border radii, and code-font tokens in `frontend/tailwind.config.ts` and CSS custom properties in `frontend/src/styles/index.css`. See `09-UI-UX-DESIGN-SYSTEM.md` for exact tokens.
- **1.3 Set up React Router with public and app route groups:** Configure `createBrowserRouter` in `frontend/src/App.tsx` separating public marketing/auth routes (`/`, `/features`, `/architecture`, `/about`, `/login`, `/register`) from authenticated workspace routes (`/app/dashboard`, `/app/repos`, `/app/repos/:repoId`, `/app/chat`, `/app/chat/:conversationId`, `/app/prs`, `/app/prs/:prId`). Include a route-guard wrapper component prepared for auth state.
- **1.4 Build design system components:** Implement reusable UI primitives in `frontend/src/components/ui/`: `Button` (variants: `primary`, `secondary`, `ghost`, `danger`; loading spinner state), `Input`, `Select`, `Card`, `Badge` (status & severity variants: `critical`, `high`, `medium`, `low`, `info`), `Modal`, `Tabs`, `Skeleton`, `EmptyState`, and `Toast`.
- **1.5 Build layout components:** Create `PublicLayout` (top navigation bar + footer) and `AppLayout` (collapsible left sidebar with workspace nav, top `Navbar` with user menu + active repo switcher, and main content viewport) in `frontend/src/components/layout/`.
- **1.6 Build Landing Page:** Implement `frontend/src/pages/public/LandingPage.tsx` with hero section, value proposition ("Understand any repo in seconds"), interactive architecture preview card, feature highlights (Code-Aware RAG, Automated PR Reviews, Local-First Ollama), and CTAs to `/register` and `/architecture`.
- **1.7 Build Features, Architecture, and About pages:** Create `FeaturesPage.tsx`, `ArchitecturePage.tsx` (visualizing the 3-service flow: React → Express → FastAPI → Qdrant/Ollama), and `AboutPage.tsx` in `frontend/src/pages/public/`.
- **1.8 Build Login and Registration pages (UI only, no backend):** Create `LoginPage.tsx` and `RegisterPage.tsx` with client-side validation (email format, password length >= 8, matching confirm password), inline error banners, loading states, and mock submit handlers that temporarily navigate to `/app/dashboard`.
- **1.9 Build Dashboard page (with mock data):** Build `DashboardPage.tsx` in `frontend/src/pages/app/` displaying summary KPI cards (Connected Repos, Indexed Chunks, Open PR Reviews, Questions Asked), recent indexing job status widget, and recent PR findings feed backed by typed mock data in `frontend/src/types/` and `frontend/src/utils/mockData.ts`.
- **1.10 Build Repository List page (with mock data):** Build `RepositoriesPage.tsx` showing repo cards/table with language badge, branch name, indexing status (`pending`, `indexing`, `completed`, `failed`), chunk count, last indexed timestamp, search/filter input, and an "Index / Re-index" trigger button (mocked).
- **1.11 Build AI Chat interface (UI shell):** Build `ChatPage.tsx` and feature components (`ChatMessageList`, `ChatInput`, `CitationCard`, `ConversationSidebar`) in `frontend/src/components/features/chat/` supporting Markdown rendering, syntax-highlighted code blocks, and collapsible source citation pills (`file_path:start_line-end_line`).
- **1.12 Build PR Analysis page (UI shell):** Build `PullRequestsPage.tsx` and `PullRequestDetailPage.tsx` showing PR list (`open`, `closed`, `merged`), diff stats (`+additions / -deletions`), AI summary card, severity-grouped review findings (`critical`, `warning`, `suggestion`), and an "Analyze PR" button (mocked).
- **1.13 Responsive design pass:** Audit all public and `/app/*` screens at mobile (`375px`), tablet (`768px`), and desktop (`1280px+`) viewports; ensure sidebar collapses to a slide-over drawer on mobile and code blocks scroll horizontally without breaking page width.

### Expected Outcome

A complete, navigable React + TypeScript SPA with a consistent design system and realistic mock data for every MVP screen, ready to plug into real REST endpoints in Phase 2+. See `08-FRONTEND-ARCHITECTURE.md` and `09-UI-UX-DESIGN-SYSTEM.md` for details.

### Files to Create or Modify

- `frontend/package.json`, `frontend/index.html`, `frontend/vite.config.ts`, `frontend/tailwind.config.ts`, `frontend/tsconfig.json`
- `frontend/src/styles/index.css`
- `frontend/src/types/index.ts`, `frontend/src/types/api.ts`
- `frontend/src/utils/cn.ts`, `frontend/src/utils/mockData.ts`
- `frontend/src/components/ui/{Button,Input,Card,Badge,Modal,Skeleton,EmptyState,Toast}.tsx`
- `frontend/src/components/layout/{PublicLayout,AppLayout,Sidebar,Navbar}.tsx`
- `frontend/src/components/features/chat/{ChatMessageList,ChatInput,CitationCard}.tsx`
- `frontend/src/components/features/prs/{PRList,PRFindingCard,PRSummaryCard}.tsx`
- `frontend/src/pages/public/{LandingPage,FeaturesPage,ArchitecturePage,AboutPage,LoginPage,RegisterPage}.tsx`
- `frontend/src/pages/app/{DashboardPage,RepositoriesPage,ChatPage,PullRequestsPage,PullRequestDetailPage}.tsx`
- `frontend/src/App.tsx`, `frontend/src/main.tsx`

### Acceptance Criteria

- [ ] `npm run build` and `npx tsc --noEmit` succeed with zero TypeScript errors.
- [ ] Every route renders cleanly without console errors or React key warnings.
- [ ] All interactive shells (navigation, tabs, mock chat send, mock repo filter, mobile drawer) work smoothly across `375px`, `768px`, and `1440px` widths.

### Testing Requirements

- Manual visual review across all routes + responsive browser devtools check (`375px`, `768px`, `1440px`).
- Optional Storybook setup or lightweight Vitest smoke test verifying `App.tsx` renders public and app routes without crashing.

---

## Phase 2 — Backend Foundation

**Estimated Duration:** 1–1.5 weeks  
**Dependencies:** Phase 1 (frontend auth pages exist for end-to-end integration)

### Tasks

- **2.1 Initialize Node.js + Express project:** Initialize `backend/package.json` (ESM `"type": "module"` or standard CommonJS—stay consistent across `backend/`), install `express`, `mongoose`, `dotenv`, `cors`, `helmet`, `jsonwebtoken`, `bcryptjs`, `zod` (or `express-validator`), `express-rate-limit`, `morgan`, and `pino`/`winston`. Create `backend/src/app.js` and server entrypoint `backend/src/server.js`.
- **2.2 Configure MongoDB connection (Mongoose):** Implement `backend/src/config/db.js` and `backend/src/config/env.js` to validate required environment variables on startup and connect to MongoDB with retry logic and graceful `SIGINT`/`SIGTERM` shutdown.
- **2.3 Create all Mongoose models:** Implement schemas, timestamps, and indexes in `backend/src/models/` for all 7 collections:
  - `User.js` (`users`) — email (unique), passwordHash, name, githubInstallationId, encryptedTokens
  - `Repository.js` (`repositories`) — userId, githubRepoId, fullName, defaultBranch, status, lastIndexedAt, chunkCount
  - `Conversation.js` (`conversations`) — userId, repositoryId, title, lastMessageAt
  - `Message.js` (`messages`) — conversationId, role (`user`|`assistant`), content, citations (`filePath`, `symbolName`, `startLine`, `endLine`)
  - `IndexingJob.js` (`indexing_jobs`) — repositoryId, bullmqJobId, status, progress, totalFiles, processedFiles, errorMessage
  - `PullRequest.js` (`pull_requests`) — repositoryId, githubPrNumber, title, author, state, headSha, baseBranch
  - `Review.js` (`reviews`) — pullRequestId, summary, findings (`severity`, `category`, `filePath`, `line`, `message`, `suggestion`), modelUsed
  See `03-DATABASE-DESIGN.md` for full field definitions.
- **2.4 Implement JWT authentication (`register`, `login`, `logout`, `me`):** Create `backend/src/controllers/auth.controller.js` and `backend/src/services/auth.service.js`:
  - Hash passwords with `bcryptjs` (cost factor `12`).
  - Issue signed JWTs (`HS256`, configurable expiry e.g. `7d`) containing `{ sub: user._id, email: user.email }`.
  - Support token return (plus optional `httpOnly` cookie or `Authorization: Bearer` header; keep aligned with `10-SECURITY-AND-AUTHENTICATION.md`).
- **2.5 Implement auth middleware:** Create `backend/src/middleware/auth.middleware.js` (`requireAuth`) to parse `Authorization: Bearer <token>`, verify the JWT, attach `req.user` (excluding `passwordHash`), and return `401 Unauthorized` on missing/expired/invalid tokens.
- **2.6 Implement validation middleware:** Create `backend/src/middleware/validate.middleware.js` using Zod schemas to validate `req.body`, `req.params`, and `req.query`, returning structured `400 Bad Request` field errors.
- **2.7 Implement error handling middleware:** Create a custom `AppError` class (`backend/src/utils/AppError.js`) and centralized Express error handler (`backend/src/middleware/error.middleware.js`) that formats consistent JSON error responses and hides stack traces in production.
- **2.8 Implement rate limiting:** Configure `express-rate-limit` in `backend/src/middleware/rateLimit.middleware.js` with stricter limits on `/api/auth/login` and `/api/auth/register` (e.g., 10 requests / 15 min per IP) and general API limits elsewhere.
- **2.9 Create API routes structure:** Wire `backend/src/routes/index.js` with `/api/health`, `/api/auth/*`, and stub routers for `/api/github`, `/api/repos`, `/api/chat`, `/api/prs`, and `/api/webhooks`.
- **2.10 Add request logging:** Configure structured HTTP request logging (`morgan` piped into `pino`/`winston` or `pino-http`) with request IDs and latency tracking, redacting `authorization` and password fields.
- **2.11 Create `.env.example`:** Document `PORT=3001`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN=http://localhost:5173`, and `NODE_ENV` in `backend/.env.example`.
- **2.12 Connect frontend auth pages to backend:** Create Axios/Fetch client in `frontend/src/services/apiClient.ts`, auth hooks/store in `frontend/src/stores/authStore.ts` and `frontend/src/hooks/useAuth.ts`, and wire `LoginPage`, `RegisterPage`, `AppLayout` logout button, and protected route checks to `/api/auth/*`.

#### Example: Auth Response & Validation Error Format

```json
// POST /api/auth/login -> 200 OK
{
  "success": true,
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "user": {
      "id": "674a1d108e12ab0012c34001",
      "name": "Aarav Sharma",
      "email": "aarav@example.com",
      "githubConnected": false
    }
  }
}
```

```json
// POST /api/auth/register -> 400 Bad Request
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      { "field": "password", "message": "Password must be at least 8 characters" }
    ]
  }
}
```

### Expected Outcome

A secure, validated Node.js + Express backend connected to MongoDB with all 7 Mongoose models created, working user registration/login/logout/profile endpoints, and live frontend authentication.

### Files to Create or Modify

- `backend/package.json`, `backend/.env.example`
- `backend/src/app.js`, `backend/src/server.js`
- `backend/src/config/{env.js,db.js}`
- `backend/src/models/{User.js,Repository.js,Conversation.js,Message.js,IndexingJob.js,PullRequest.js,Review.js}`
- `backend/src/controllers/auth.controller.js`
- `backend/src/services/auth.service.js`
- `backend/src/middleware/{auth.middleware.js,validate.middleware.js,error.middleware.js,rateLimit.middleware.js}`
- `backend/src/routes/{index.js,auth.routes.js}`
- `backend/src/utils/{AppError.js,logger.js}`
- `frontend/src/services/{apiClient.ts,authService.ts}`
- `frontend/src/stores/authStore.ts`
- `frontend/src/hooks/useAuth.ts`
- `frontend/src/pages/public/{LoginPage.tsx,RegisterPage.tsx}`, `frontend/src/components/layout/AppLayout.tsx`

### Acceptance Criteria

- [ ] A new user can register on `/register`, receive a JWT, and be redirected to `/app/dashboard`.
- [ ] Reloading `/app/dashboard` calls `GET /api/auth/me` and preserves the authenticated session.
- [ ] Unauthenticated calls to `GET /api/auth/me` return `401`; invalid inputs return `400` with field-level details.
- [ ] Passwords are never stored in plaintext or returned in API responses.

### Testing Requirements

- **Automated (Jest + Supertest):** Test `POST /api/auth/register` (happy path + duplicate email `409`), `POST /api/auth/login` (valid + wrong password `401`), `GET /api/auth/me` (with/without JWT), and `POST /api/auth/logout`.
- **Manual:** Verify flows in Postman/Insomnia and end-to-end in the browser against local MongoDB.

---

## Phase 3 — GitHub Integration

**Estimated Duration:** 1 week  
**Dependencies:** Phase 2 (auth system and `User`/`Repository` models exist)

### Tasks

- **3.1 Create GitHub App on GitHub (manual step, document in guide):** Register a GitHub App in GitHub Developer Settings with repository permissions (`Contents: Read`, `Metadata: Read`, `Pull requests: Read & Write` optional for comment posting), subscribe to `pull_request` and `push` events, generate a private `.pem` key, and document the setup steps in `06-GITHUB-INTEGRATION.md`.
- **3.2 Implement GitHub App authentication (JWT + installation tokens):** Install `@octokit/app` and `@octokit/rest` in `backend/`. In `backend/src/services/github.service.js`, implement app-level JWT signing using `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` to mint short-lived installation access tokens (`getInstallationOctokit(installationId)`).
- **3.3 Implement OAuth callback handler:** Implement `GET /api/github/install` (redirects user to `https://github.com/apps/<app-slug>/installations/new`) and `GET /api/github/callback` (handles `installation_id` and `code`, exchanges OAuth code if needed, links `installationId` to the authenticated user in MongoDB, and redirects back to `/app/repos`).
- **3.4 Implement repository listing from GitHub API:** Create `GET /api/github/repos` in `backend/src/controllers/github.controller.js` calling Octokit's `apps.listReposAccessibleToInstallation` with pagination, returning repo ID, `full_name`, `private`, `language`, `default_branch`, and whether it is already connected in MongoDB.
- **3.5 Implement repository connection (save to MongoDB):** Create `POST /api/repos` and `DELETE /api/repos/:repoId` so users can connect/disconnect selected GitHub repositories into the `repositories` collection, verifying the installation actually grants access to that repo.
- **3.6 Implement repository metadata fetching:** Fetch and store `defaultBranch`, `primaryLanguage`, `description`, `htmlUrl`, `stars`, and latest `headCommitSha` when connecting or syncing a repository (`GET /api/repos/:repoId`).
- **3.7 Build frontend: GitHub connect button, repo listing, repo detail page:** Replace mock data in `RepositoriesPage.tsx` with TanStack Query hooks (`useGitHubRepos`, `useConnectedRepos`, `useConnectRepo`), add a "Connect GitHub App" banner/button, an "Import Repository" modal listing GitHub repos, and create `RepositoryDetailPage.tsx` (`/app/repos/:repoId`).
- **3.8 Implement token encryption for storage:** Implement AES-256-GCM encryption/decryption helper in `backend/src/utils/crypto.js` using a 32-byte `ENCRYPTION_KEY` env var so any stored GitHub user OAuth tokens or installation metadata tokens are encrypted at rest in MongoDB. See `10-SECURITY-AND-AUTHENTICATION.md` for details.

#### Example: AES-256-GCM Encryption Helper Pattern

```javascript
// backend/src/utils/crypto.js
import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';

export function encryptToken(plaintext, hexKey) {
  const key = Buffer.from(hexKey, 'hex'); // 32 bytes
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}
```

### Expected Outcome

Users can install/connect the GitHub App from the UI, browse repositories accessible to their installation, connect one or more repositories into MongoDB, and view live repository metadata.

### Files to Create or Modify

- `docs/06-GITHUB-INTEGRATION.md` (App setup walkthrough)
- `backend/.env.example` (add `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `ENCRYPTION_KEY`)
- `backend/src/utils/crypto.js`
- `backend/src/services/github.service.js`
- `backend/src/controllers/{github.controller.js,repo.controller.js}`
- `backend/src/routes/{github.routes.js,repo.routes.js}`
- `frontend/src/services/{githubService.ts,repoService.ts}`
- `frontend/src/hooks/useRepos.ts`
- `frontend/src/pages/app/{RepositoriesPage.tsx,RepositoryDetailPage.tsx}`
- `frontend/src/components/features/repos/{GitHubConnectCard.tsx,ImportRepoModal.tsx}`

### Acceptance Criteria

- [ ] Clicking "Connect GitHub" completes the GitHub App installation flow and persists `installationId` on the user record.
- [ ] User sees real GitHub repositories in the Import modal and can connect a repo to MongoDB.
- [ ] Sensitive tokens stored in MongoDB appear as `iv:authTag:ciphertext` rather than plaintext.
- [ ] Attempting to connect or view another user's repository returns `403` or `404`.

### Testing Requirements

- **Unit tests (Jest):** Test `encryptToken` / `decryptToken` round-trip and tamper detection (authTag mismatch throws).
- **Integration tests (Jest + mocked Octokit / test GitHub repo):** Test `GET /api/github/repos`, `POST /api/repos`, and `GET /api/repos/:repoId`.
- **Manual verification:** Install the GitHub App on a personal test repository and verify it appears in the frontend repository list.

---

## Phase 4 — Repository Indexing

**Estimated Duration:** 1.5–2 weeks  
**Dependencies:** Phase 3 (GitHub integration provides repo file access)

### Tasks

- **4.1 Set up Redis + BullMQ:** Run local Redis (via Docker or native install), add `ioredis` and `bullmq` to `backend/package.json`, and configure shared Redis connection options in `backend/src/config/redis.js`.
- **4.2 Create indexing queue and worker:** Implement `repo-indexing` queue producer in `backend/src/services/queue.service.js` and worker consumer in `backend/src/workers/indexing.worker.js` with concurrency limits (e.g., `concurrency: 2`), exponential backoff retries (`attempts: 3`), and dead-letter error recording into `indexing_jobs`. See `07-BACKGROUND-JOBS-AND-QUEUES.md` for details.
- **4.3 Implement file fetching from GitHub:** Extend `github.service.js` to fetch the recursive Git tree for the repository's default branch (`git.getTree({ recursive: '1' })`) and retrieve file contents in controlled batches (respecting GitHub rate limits).
- **4.4 Implement file filtering:** Filter out binary files, oversized files (e.g., `> 200 KB`), lockfiles (`package-lock.json`, `yarn.lock`, `poetry.lock`), build artifacts (`dist/`, `build/`, `.next/`), `node_modules/`, `.git/`, and non-supported extensions before sending files to the AI service.
- **4.5 Set up Python FastAPI project structure:** Initialize `ai-service/` with Python `3.11+`, virtual environment, `ai-service/requirements.txt` (`fastapi`, `uvicorn`, `pydantic-settings`, `qdrant-client`, `sentence-transformers`, `tree-sitter` or AST chunking libs, `langchain`, `httpx`), `ai-service/app/main.py`, `ai-service/app/core/config.py`, and `GET /health`.
- **4.6 Implement code chunking (function/class-level + fallback):** Build `ai-service/app/services/chunker.py` using language-aware parsing (Python `ast` + Tree-sitter / regex boundary splitters for JS/TS/Go/Java) to split files into semantic chunks (functions, classes, methods) with `start_line`, `end_line`, `symbol_name`, and `symbol_type`, falling back to line-aware overlapping splits (e.g., 60 lines with 10-line overlap) for Markdown/JSON/unparsed files. See `05-AI-RAG-PIPELINE.md` for details.
- **4.7 Implement embedding generation (`sentence-transformers`):** Create `ai-service/app/services/embeddings.py` loading `sentence-transformers/all-MiniLM-L6-v2` (384-dimensional vectors) once at FastAPI startup, exposing batched `embed_texts(texts: list[str]) -> list[list[float]]`.
- **4.8 Set up Qdrant collection and client:** Run Qdrant locally (`docker run -p 6333:6333 -p 6334:6334 qdrant/qdrant`), implement `ai-service/app/services/retrieval.py`, and ensure the `code_embeddings` collection is created on startup with `Cosine` distance, `size=384` (derived from embedding model config), and payload indexes on `repo_id` and `file_path`.
- **4.9 Implement vector upsert with metadata:** Expose `POST /internal/index` in `ai-service/app/api/index.py` that receives `{ repository_id, commit_sha, files: [{ path, content, language }] }`, chunks files, generates embeddings in batches (e.g., batch size 32), and upserts points into Qdrant `code_embeddings` with deterministic UUIDs (`uuid5(repo_id + file_path + start_line)`).
- **4.10 Implement progress tracking (job → frontend polling):** Update `indexing_jobs` in MongoDB during worker stages (`queued` -> `fetching_files` -> `chunking_and_embedding` -> `completed`/`failed`) and expose `GET /api/repos/:repoId/indexing-status` and `POST /api/repos/:repoId/index`.
- **4.11 Build frontend: indexing status, progress bar:** Wire `RepositoryDetailPage.tsx` and `RepositoriesPage.tsx` with TanStack Query polling (`refetchInterval: 2000` while status is `queued` or `processing`), showing percentage progress bar, processed file count, chunk count, and error retry button.
- **4.12 Implement re-indexing (clear old vectors, re-process):** Add `DELETE /internal/index/{repository_id}` in FastAPI using Qdrant's filter-based point deletion (`Filter(must=[FieldCondition(key="repo_id", match=MatchValue(value=repo_id))])`) and invoke it at the start of a re-index job before upserting fresh vectors.

#### Example: BullMQ Indexing Job Payload & FastAPI Request

```json
// BullMQ job payload ("repo-indexing" queue)
{
  "jobId": "674a2b908e12ab0012c34099",
  "repositoryId": "674a1d108e12ab0012c34010",
  "userId": "674a1d108e12ab0012c34001",
  "installationId": 51234567,
  "fullName": "saira/sample-express-api",
  "branch": "main",
  "isReindex": true
}
```

```json
// Node.js Worker -> FastAPI POST http://localhost:8000/internal/index
{
  "repository_id": "674a1d108e12ab0012c34010",
  "commit_sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "files": [
    {
      "path": "src/middleware/auth.js",
      "language": "javascript",
      "content": "export function verifyJwt(req, res, next) {\n  // ...\n}"
    }
  ]
}
```

### Expected Outcome

Selecting any connected repository and clicking **Index Repository** runs an asynchronous BullMQ job that fetches filtered source files from GitHub, chunks them by function/class, embeds them via `all-MiniLM-L6-v2`, stores vectors in Qdrant `code_embeddings`, and streams progress back to the UI until completion.

### Files to Create or Modify

- `backend/src/config/redis.js`
- `backend/src/services/{queue.service.js,ai.service.js,github.service.js}`
- `backend/src/workers/indexing.worker.js`
- `backend/src/utils/fileFilter.js`
- `backend/src/controllers/repo.controller.js`, `backend/src/routes/repo.routes.js`
- `ai-service/requirements.txt`, `ai-service/.env.example`, `ai-service/Dockerfile`
- `ai-service/app/{main.py,core/config.py}`
- `ai-service/app/models/indexing.py`
- `ai-service/app/api/index.py`
- `ai-service/app/services/{chunker.py,embeddings.py,retrieval.py}`
- `frontend/src/components/features/repos/IndexingProgressCard.tsx`
- `frontend/src/pages/app/{RepositoriesPage.tsx,RepositoryDetailPage.tsx}`

### Acceptance Criteria

- [ ] Triggering `POST /api/repos/:repoId/index` returns `202 Accepted` immediately while indexing proceeds asynchronously.
- [ ] Binary files, lockfiles, and `node_modules/` are excluded from indexing.
- [ ] Qdrant `code_embeddings` holds points with valid 384-dim vectors and complete payload metadata (`repo_id`, `file_path`, `symbol_name`, `start_line`, `end_line`).
- [ ] Re-indexing replaces old vectors without creating duplicate chunks in Qdrant.

### Testing Requirements

- **AI Service (pytest):** Unit tests for `chunker.py` (Python/JS function extraction + fallback chunking), `embeddings.py` (output dimension `== 384`), and `POST /internal/index` + `DELETE /internal/index/{repo_id}` against a test Qdrant instance.
- **Backend (Jest):** Unit tests for `fileFilter.js` and worker job-state transitions (`queued` → `processing` → `completed`/`failed`).
- **Integration test:** Index a small public test repository end-to-end and inspect Qdrant point count via `GET http://localhost:6333/collections/code_embeddings`.

---

## Phase 5 — RAG Q&A

**Estimated Duration:** 1.5–2 weeks  
**Dependencies:** Phase 4 (repository code vectors exist in Qdrant `code_embeddings`)

### Tasks

- **5.1 Implement query embedding endpoint / helper:** Reuse `embeddings.py` (`embed_query(question: str)`) to convert natural-language questions into 384-dim query vectors using the exact same `all-MiniLM-L6-v2` model used at index time.
- **5.2 Implement Qdrant similarity search with filtering:** In `ai-service/app/services/retrieval.py`, implement `search_code_chunks(repo_id, query_vector, top_k=6, score_threshold=0.25, file_filter=None)` filtering strictly by `repo_id` so repositories never leak context across tenants/projects.
- **5.3 Implement context construction from retrieved chunks:** Deduplicate overlapping chunks, enforce a configurable character/token budget (e.g., max `~12,000` characters for local 8B Ollama models), and format each chunk with explicit header metadata (`[Source 1] file_path:start_line-end_line (symbol_name)`).
- **5.4 Design and implement system prompt:** Create `ai-service/app/prompts/rag_qa.py` instructing the model to: (a) answer only from provided repository context, (b) cite exact file paths and line numbers, and (c) explicitly state when the retrieved context is insufficient instead of hallucinating symbol names.
- **5.5 Implement LLM provider abstraction:** Define an abstract base class `LLMProvider` in `ai-service/app/services/llm_provider.py` with `generate(messages, temperature, max_tokens)` and `stream(messages, ...)` methods plus a factory driven by `LLM_PROVIDER` (`ollama` | `groq`).
- **5.6 Implement Ollama provider:** Implement `OllamaProvider` calling local Ollama (`POST http://localhost:11434/api/chat` or `langchain_ollama`), defaulting to a free local model (e.g., `llama3.1:8b` or `qwen2.5-coder:7b`) with configurable timeouts and clear error messages if Ollama isn't running.
- **5.7 Implement Groq provider (optional):** Implement `GroqProvider` using `GROQ_API_KEY` (optional hosted fast tier, e.g., `llama-3.1-8b-instant`) behind the same `LLMProvider` interface so users can swap providers via `.env` with zero code edits.
- **5.8 Implement RAG pipeline:** Orchestrate `embed query` → `Qdrant top-k search` → `context construction` → `prompt assembly` → `LLM generation` → `structured citations response` in `ai-service/app/services/rag_pipeline.py` and expose `POST /internal/rag/query`.
- **5.9 Implement chat API in backend:** Create `POST /api/chat/conversations`, `GET /api/chat/conversations`, `GET /api/chat/conversations/:id`, `DELETE /api/chat/conversations/:id`, and `POST /api/chat/conversations/:id/messages` in `backend/`, validating user ownership of the repo and forwarding conversation history + question via `ai.service.js`.
- **5.10 Implement conversation persistence (MongoDB):** Persist user messages and assistant messages (including `citations[]`, `provider`, `model`, `latencyMs`) in the `conversations` and `messages` collections; auto-generate a concise conversation title from the first question.
- **5.11 Build frontend: AI chat interface:** Connect `ChatPage.tsx` to the real backend endpoints with optimistic user message rendering, loading/typing indicator, provider/model badge, and error retry state.
- **5.12 Implement citations display:** Render clickable citation chips under each assistant response displaying `filePath`, `symbolName`, `startLine–endLine`, similarity `score`, and an expandable preview drawer showing the retrieved code snippet.
- **5.13 Implement conversation history page / sidebar:** Build persistent conversation switching, repository filtering, and delete conversation confirmation in `frontend/src/components/features/chat/ConversationSidebar.tsx`.

#### Example: `POST /internal/rag/query` Response

```json
{
  "answer": "JWT verification happens in `requireAuth` (`backend/src/middleware/auth.middleware.js`, lines 10-31). It extracts the Bearer token from the `Authorization` header, verifies it with `jsonwebtoken.verify`, and attaches the user object to `req.user`.",
  "citations": [
    {
      "file_path": "backend/src/middleware/auth.middleware.js",
      "symbol_name": "requireAuth",
      "symbol_type": "function",
      "start_line": 10,
      "end_line": 31,
      "score": 0.87,
      "snippet": "export async function requireAuth(req, res, next) {\n  const header = req.headers.authorization;\n  ..."
    }
  ],
  "provider": "ollama",
  "model": "qwen2.5-coder:7b",
  "latency_ms": 1420
}
```

### Expected Outcome

Developers can select an indexed repository, ask natural-language architecture or implementation questions, receive grounded answers from Ollama (or Groq), inspect exact file/line citations, and revisit past conversations saved in MongoDB.

### Files to Create or Modify

- `ai-service/app/prompts/rag_qa.py`
- `ai-service/app/models/rag.py`
- `ai-service/app/api/rag.py`
- `ai-service/app/services/{llm_provider.py,rag_pipeline.py,retrieval.py}`
- `backend/src/services/ai.service.js`
- `backend/src/controllers/chat.controller.js`
- `backend/src/routes/chat.routes.js`
- `frontend/src/services/chatService.ts`
- `frontend/src/hooks/useChat.ts`
- `frontend/src/pages/app/ChatPage.tsx`
- `frontend/src/components/features/chat/{ConversationSidebar.tsx,CitationCard.tsx,ChatMessageList.tsx}`

### Acceptance Criteria

- [ ] Questions about an indexed repo return grounded answers referencing real files and line numbers from that repo.
- [ ] Asking about an unindexed repository returns a clear `400`/`409` prompt telling the user to index the repo first.
- [ ] Switching `LLM_PROVIDER=ollama` vs `LLM_PROVIDER=groq` works purely via `.env` configuration.
- [ ] Conversations and citations survive page reloads via MongoDB persistence.

### Testing Requirements

- **AI Service (pytest):** Mock LLM provider tests verifying prompt assembly, `repo_id` filter enforcement, empty-retrieval fallback behavior ("I could not find relevant code..."), and `LLMProvider` factory selection.
- **Backend (Jest + Supertest):** Integration tests for conversation CRUD and message creation (with mocked `ai.service.js`).
- **Evaluation test:** Ask 5 known questions against a real indexed test repository (e.g., "Where are routes defined?", "How is auth verified?") and verify retrieved citations point to the actual files/lines.

---

## Phase 6 — Pull Request Analysis

**Estimated Duration:** 1.5–2 weeks  
**Dependencies:** Phase 5 (RAG pipeline, Qdrant retrieval, and LLM abstraction exist)

### Tasks

- **6.1 Implement webhook endpoint with signature verification:** Expose `POST /api/webhooks/github` in `backend/src/routes/webhook.routes.js` using `express.raw({ type: 'application/json' })` on that route so raw bytes are preserved. Verify `X-Hub-Signature-256` using `crypto.timingSafeEqual` and `GITHUB_WEBHOOK_SECRET` before parsing JSON. See `10-SECURITY-AND-AUTHENTICATION.md` for details.
- **6.2 Implement PR listing from GitHub API:** Create `GET /api/repos/:repoId/prs` and `GET /api/repos/:repoId/prs/:prNumber` syncing pull requests from Octokit (`pulls.list`, `pulls.get`) into the `pull_requests` collection.
- **6.3 Implement PR diff fetching and parsing:** Extend `github.service.js` to fetch PR changed files (`pulls.listFiles`) and patch hunks, parsing added/modified file paths, patch diffs, additions/deletions counts, and filtering out huge generated diffs (`> 100 KB` per file or lockfiles).
- **6.4 Create PR analysis queue and worker:** Add `pr-analysis` queue to `queue.service.js` and implement `backend/src/workers/prAnalysis.worker.js` to fetch PR diffs, call `POST /internal/pr/analyze` on FastAPI, and store the resulting `Review` document in MongoDB.
- **6.5 Implement PR analysis in AI service:** Create `ai-service/app/services/pr_analyzer.py`, prompt templates in `ai-service/app/prompts/pr_review.py`, and `POST /internal/pr/analyze`. For each changed file, retrieve related repository context from Qdrant (`code_embeddings`) so the LLM understands callers, types, and conventions—not just isolated diff lines.
- **6.6 Implement structured findings parsing and storage:** Enforce structured JSON output from the LLM (via JSON mode / Pydantic validation + fallback parser) containing `summary`, `risk_level` (`low`|`medium`|`high`), and `findings[]` (`severity`, `category`, `file_path`, `line`, `title`, `description`, `suggestion`), saving records in `reviews`.
- **6.7 Build frontend: PR list, PR detail, analysis findings display:** Wire `PullRequestsPage.tsx` and `PullRequestDetailPage.tsx` to real APIs, showing PR metadata, changed files list, AI review summary, risk badge, and filterable findings cards (`bug`, `security`, `performance`, `maintainability`).
- **6.8 Implement manual "Analyze" button trigger:** Expose `POST /api/repos/:repoId/prs/:prNumber/analyze` returning `202 Accepted` + job ID, with UI polling until the new `Review` record appears.
- **6.9 Implement webhook-triggered analysis (auto on PR open/update):** Handle GitHub `pull_request` webhook actions `opened`, `synchronize`, and `reopened` in `webhook.controller.js`, verify the repo is connected in MongoDB, upsert `pull_requests`, and enqueue a `pr-analysis` BullMQ job automatically.

#### Example: Structured PR Review Output (`reviews` collection / AI response)

```json
{
  "summary": "Adds rate limiting to authentication routes and updates error middleware formatting.",
  "risk_level": "medium",
  "findings": [
    {
      "severity": "high",
      "category": "security",
      "file_path": "backend/src/routes/webhook.routes.js",
      "line": 14,
      "title": "JSON body parser runs before HMAC signature check",
      "description": "Parsing req.body with express.json() before verifyWebhookSignature alters whitespace and invalidates GitHub's SHA-256 signature.",
      "suggestion": "Mount express.raw({ type: 'application/json' }) specifically on POST /api/webhooks/github before the signature middleware."
    },
    {
      "severity": "low",
      "category": "maintainability",
      "file_path": "backend/src/middleware/rateLimit.middleware.js",
      "line": 22,
      "title": "In-memory rate limit store used",
      "description": "Default MemoryStore resets across restarts and is not shared across multiple backend replicas.",
      "suggestion": "Use rate-limit-redis backed by the existing Redis client."
    }
  ],
  "provider": "ollama",
  "model": "qwen2.5-coder:7b"
}
```

### Expected Outcome

Both manual triggers from the UI and real GitHub `pull_request` webhooks enqueue background PR analysis jobs that combine PR diffs with Qdrant codebase context and produce structured, severity-ranked review findings in the UI.

### Files to Create or Modify

- `backend/src/middleware/verifyWebhook.middleware.js`
- `backend/src/controllers/{webhook.controller.js,pr.controller.js}`
- `backend/src/routes/{webhook.routes.js,pr.routes.js}`
- `backend/src/workers/prAnalysis.worker.js`
- `backend/src/services/{github.service.js,queue.service.js,ai.service.js}`
- `ai-service/app/prompts/pr_review.py`
- `ai-service/app/models/pr.py`
- `ai-service/app/api/pr.py`
- `ai-service/app/services/pr_analyzer.py`
- `frontend/src/services/prService.ts`
- `frontend/src/hooks/usePullRequests.ts`
- `frontend/src/pages/app/{PullRequestsPage.tsx,PullRequestDetailPage.tsx}`
- `frontend/src/components/features/prs/{PRFindingCard.tsx,PRDiffSummary.tsx}`

### Acceptance Criteria

- [ ] `POST /api/webhooks/github` rejects invalid signatures with `401` and accepts valid HMAC-SHA256 signatures with `202`.
- [ ] Clicking "Analyze PR" or opening/updating a PR on GitHub generates a persisted `Review` record with structured findings.
- [ ] Malformed LLM JSON responses are gracefully recovered or retried without crashing the worker.

### Testing Requirements

- **Backend (Jest + Supertest):** Unit/integration tests for HMAC-SHA256 webhook verification (valid signature, tampered body, missing header) and `prAnalysis.worker.js`.
- **AI Service (pytest):** Tests for diff chunking/truncation, structured JSON parsing + malformed-output fallback, and `POST /internal/pr/analyze`.
- **Manual E2E:** Open a test PR on a connected GitHub repo (using `smee.io` or `ngrok` locally to forward webhooks to `:3001/api/webhooks/github`) and verify findings appear in the UI.

---

## Phase 7 — Polish & Advanced Features

**Estimated Duration:** 1–1.5 weeks  
**Dependencies:** Phases 1–6 complete

### Tasks

- **7.1 Repository file explorer with syntax highlighting:** Add a read-only file tree + syntax-highlighted code viewer on `RepositoryDetailPage.tsx` so clicking a RAG citation or PR finding jumps directly to the referenced file and highlights lines `start_line..end_line`.
- **7.2 Incremental re-indexing (only changed files):** Compare incoming `push` webhook commits or Git tree file SHAs against previously indexed SHAs, deleting and re-embedding only added/modified/deleted file paths in Qdrant instead of re-embedding the whole repository.
- **7.3 Streaming responses in chat:** Implement Server-Sent Events (SSE) streaming from FastAPI (`/internal/rag/stream`) through Express (`POST /api/chat/conversations/:id/messages/stream`) to `ChatPage.tsx` so tokens render progressively in real time.
- **7.4 Search/filter across conversations and analyses:** Add full-text / metadata filtering across conversations, indexed repositories, and PR review findings (by severity, category, or repository).
- **7.5 User settings page:** Build `SettingsPage.tsx` (`/app/settings`) allowing users to inspect profile info, manage GitHub App installation status, and choose preferred default LLM provider/model (`ollama` vs `groq`, if configured).
- **7.6 Improve prompts based on testing:** Refine `rag_qa.py` and `pr_review.py` prompts using real failure cases collected in Phases 5–6 (reducing false positives in PR findings and improving citation precision).
- **7.7 Error recovery and edge case handling:** Handle empty repositories, huge PR diffs (> 50 files), expired GitHub installation permissions, Ollama offline states, and Qdrant connection retries with actionable user-facing messages.
- **7.8 Performance optimization:** Add MongoDB compound index audits, batched Qdrant upserts, React lazy route splitting (`React.lazy` + `Suspense`), and TanStack Query stale-time tuning.

### Expected Outcome

A polished, responsive developer tool with real-time streaming chat, jump-to-line code exploration, fast incremental re-indexing, and resilient error handling across all edge cases.

### Files to Create or Modify

- `frontend/src/pages/app/{RepositoryDetailPage.tsx,SettingsPage.tsx,ChatPage.tsx}`
- `frontend/src/components/features/repos/CodeViewer.tsx`
- `backend/src/controllers/{chat.controller.js,webhook.controller.js,user.controller.js}`
- `backend/src/workers/indexing.worker.js`
- `ai-service/app/api/{rag.py,index.py}`
- `ai-service/app/prompts/{rag_qa.py,pr_review.py}`
- `ai-service/app/services/{rag_pipeline.py,retrieval.py}`

### Acceptance Criteria

- [ ] Streaming chat displays tokens progressively and saves the completed message + citations once the stream closes.
- [ ] Incremental re-index on a 1-file commit updates only that file's vectors in Qdrant.
- [ ] Clicking any citation opens the referenced file scrolled to the cited line range.
- [ ] Disconnecting Ollama or Redis surfaces a clear recoverable error state rather than an unhandled server crash.

### Testing Requirements

- **Regression tests:** Add pytest and Jest cases for incremental vector deletion/upsert, SSE streaming events, and edge-case inputs (empty repo, oversized PR diff).
- **Manual exploratory testing:** Walk through all error states (Ollama stopped, invalid GitHub token, network drop mid-stream).

---

## Phase 8 — Testing & Deployment

**Estimated Duration:** 1 week  
**Dependencies:** All previous phases (1–7)

### Tasks

- **8.1 Frontend component tests (Vitest + Testing Library):** Configure Vitest + `@testing-library/react` + MSW (Mock Service Worker) in `frontend/` to test auth forms, protected route redirects, repository status badges, chat message + citation rendering, and PR findings filters.
- **8.2 Backend API tests (Jest + Supertest):** Expand test suite with `mongodb-memory-server` (or test container) and mocked Redis/GitHub/AI services covering auth, RBAC ownership checks, webhooks, repo CRUD, chat APIs, and PR endpoints.
- **8.3 AI service tests (pytest):** Expand `ai-service/tests/` with unit and FastAPI `TestClient` integration tests for chunking across languages, embeddings shape, Qdrant upsert/search, RAG pipeline, and PR analyzer.
- **8.4 E2E test: full workflow:** Write an end-to-end verification script/Playwright suite covering: register/login → connect test repo → trigger indexing → wait for completion → ask a codebase question and verify citation → trigger PR analysis and verify findings.
- **8.5 Docker Compose configuration (dev + prod):** Create `docker/docker-compose.dev.yml` (hot-reload volumes for `frontend`, `backend`, `ai-service` + `mongo`, `redis`, `qdrant`, optional `ollama` service) and `docker/docker-compose.yml` (production multi-stage builds, healthchecks, restart policies, named volumes, internal bridge network). See `12-DEPLOYMENT-AND-DEVOPS.md` for details.
- **8.6 Nginx configuration:** Configure `docker/nginx/nginx.conf` to serve the built React static bundle on port `80`, handle SPA fallback (`try_files $uri /index.html`), proxy `/api/*` requests to `http://backend:3001`, and enable SSE buffering disabled (`proxy_buffering off`) for streaming chat.
- **8.7 GitHub Actions CI pipeline:** Create `.github/workflows/ci.yml` running on PRs and pushes to `main`: frontend lint + typecheck + Vitest + Vite build, backend lint + Jest, AI service Ruff/Black + pytest, and Docker image build verification.
- **8.8 Environment documentation:** Audit root `.env.example`, `backend/.env.example`, `ai-service/.env.example`, and `frontend/.env.example`, ensuring every variable has a description, safe default (where applicable), and security note.
- **8.9 README finalization:** Write root `README.md` with project overview, architecture diagram, prerequisites (Docker, Node 20, Python 3.11, Ollama), 5-minute quickstart commands, screenshots/walkthrough, and links to `docs/`.

### Expected Outcome

A fully tested, containerized, CI-verified application that any student or developer can clone and launch cleanly with `docker compose up --build`.

### Files to Create or Modify

- `frontend/vitest.config.ts`, `frontend/src/__tests__/*`
- `backend/jest.config.js`, `backend/tests/*`
- `ai-service/pytest.ini`, `ai-service/tests/*`
- `e2e/` (Playwright or integration E2E suite)
- `frontend/Dockerfile`, `backend/Dockerfile`, `ai-service/Dockerfile`
- `docker/docker-compose.yml`, `docker/docker-compose.dev.yml`, `docker/nginx/nginx.conf`
- `.github/workflows/ci.yml`
- `.env.example`, `README.md`, `PROJECT_STATUS.md`

### Acceptance Criteria

- [ ] `frontend`, `backend`, and `ai-service` test suites all pass with zero skipped critical tests.
- [ ] `docker compose -f docker/docker-compose.yml up --build` starts all containers cleanly and passes all `/health` checks.
- [ ] Nginx serves the SPA on `http://localhost:80` and proxies `/api/*` and streaming endpoints without CORS or buffering issues.
- [ ] GitHub Actions CI pipeline runs green on a pull request.

### Testing Requirements

- Run full suite locally before merge:
  - Frontend: `cd frontend && npm run lint && npm run typecheck && npm test`
  - Backend: `cd backend && npm run lint && npm test`
  - AI Service: `cd ai-service && pytest -v`
  - Containers: `docker compose -f docker/docker-compose.yml up -d --build` + E2E smoke check.

---

## Gantt-style Overview

Approximate timeline for a solo student developer working part-time/full-time over **~10 weeks** (phases can compress to ~6–7 weeks when parallelized—see the next section).

```mermaid
gantt
    title Git-Analyzer Implementation Roadmap
    dateFormat  YYYY-MM-DD
    axisFormat  %b %d

    section Foundation
    Phase 0 - Architecture & Planning     :active, p0, 2026-12-01, 4d
    Phase 1 - Frontend Foundation         :p1, after p0, 10d
    Phase 2 - Backend Foundation          :p2, after p1, 9d

    section Core Integrations
    Phase 3 - GitHub Integration          :p3, after p2, 7d
    Phase 4 - Repository Indexing         :p4, after p3, 11d

    section AI Intelligence
    Phase 5 - RAG Q&A                     :p5, after p4, 10d
    Phase 6 - Pull Request Analysis       :p6, after p5, 10d

    section Hardening & Release
    Phase 7 - Polish & Advanced Features  :p7, after p6, 8d
    Phase 8 - Testing & Deployment        :p8, after p7, 7d
```

---

## Parallel Work Opportunities

If two or more developers (or parallel AI agents) are collaborating, several tasks have **no runtime dependency** on earlier phases because the API contracts (`04-API-SPECIFICATION.md`) and database schemas (`03-DATABASE-DESIGN.md`) are already locked in Phase 0.

```mermaid
flowchart LR
    P0["Phase 0 Locked Contracts"] --> T1["Track A (Frontend)<br/>Phase 1 UI + Mock Data"]
    P0 --> T2["Track B (Backend)<br/>Phase 2 Express + MongoDB + Auth"]
    P0 --> T3["Track C (AI Service)<br/>Tasks 4.5-4.8 FastAPI + Chunker + Embeddings + Qdrant"]
    P0 --> T4["Track D (Infra)<br/>Tasks 8.5-8.6 Docker Compose Dev Skeleton"]

    T1 & T2 --> Sync1["Sync Point 1:<br/>Wire Auth + GitHub Repos (Phase 2.12 + Phase 3)"]
    T2 & T3 --> Sync2["Sync Point 2:<br/>BullMQ Worker -> FastAPI /internal/index (Phase 4)"]
    Sync1 & Sync2 --> P5["Phase 5 & 6 Integration"]
```

### Concrete Parallelizable Pairs

| Concurrent Workstream | Tasks That Can Run in Parallel | Why It Is Safe | Sync / Merge Point |
| :--- | :--- | :--- | :--- |
| **UI Shell + Backend Core** | Phase 1 (`1.1`–`1.13`) alongside Phase 2 (`2.1`–`2.11`) | Frontend uses typed mock data matching `04-API-SPECIFICATION.md`; backend builds auth & Mongoose models independently. | Task `2.12` (wire frontend auth to `/api/auth/*`). |
| **AI Core + Backend/GitHub** | Phase 4 AI setup (`4.5` FastAPI, `4.6` Chunker, `4.7` Embeddings, `4.8` Qdrant) alongside Phase 2 & Phase 3 | Chunker, embeddings, and Qdrant retrieval operate on plain `{ path, language, content }` payloads and do not need GitHub or MongoDB. | Tasks `4.9` & `4.2` (Node worker calls `/internal/index`). |
| **LLM Abstraction + Indexing** | Phase 5 LLM layer (`5.4` Prompts, `5.5` Interface, `5.6` Ollama, `5.7` Groq) alongside Phase 4 (`4.1`–`4.12`) | Prompt templates and `LLMProvider` implementations can be unit-tested before live vectors exist in Qdrant. | Task `5.8` (RAG pipeline combines retrieval + LLM). |
| **Container Skeleton + Feature Dev** | Phase 8 Docker dev setup (`8.5` `docker-compose.dev.yml`) during Phase 2–4 | Running MongoDB, Redis, and Qdrant in Docker early gives every developer identical local dependencies. | Phase 8 production hardening (`8.5` prod + `8.6` Nginx). |
| **Component Tests + Feature Polish** | Phase 8 (`8.1` Vitest, `8.3` pytest) alongside Phase 7 (`7.1`–`7.8`) | Stabilized Phase 1–6 modules can receive automated tests while Phase 7 polish features are added. | Task `8.4` (full E2E suite) & `8.7` (CI green). |

---

## Definition of Done Checklist

A phase is **not complete** until all items below are satisfied:

1. **Code & Contracts:** Implementation matches `04-API-SPECIFICATION.md` and `03-DATABASE-DESIGN.md` (or those docs are updated in the same PR if a contract evolved).
2. **Environment Safety:** New env vars are added to the relevant `.env.example` files and never hardcoded or committed in `.env`.
3. **Verification:** All phase-specific unit/integration tests pass locally (`npm test` / `pytest`), and manual acceptance criteria are checked off.
4. **Status Tracking:** `PROJECT_STATUS.md` is updated to mark completed tasks and record any known limitations before starting the next phase.
