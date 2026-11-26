# Product Requirements Document (PRD): AI Codebase & Pull Request Analyzer

**Document ID:** `01-PRODUCT-REQUIREMENTS.md`  
**Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
**Version:** 1.0 (MVP)  
**Target Audience:** Full-Stack & AI Engineering Developers  

---

## Table of Contents

1. [Product Vision](#1-product-vision)
2. [Target Users](#2-target-users)
3. [User Roles](#3-user-roles)
4. [Main Use Cases](#4-main-use-cases)
5. [Functional Requirements (MVP)](#5-functional-requirements-mvp)
6. [Non-Functional Requirements](#6-non-functional-requirements)
7. [MVP Scope](#7-mvp-scope)
8. [Future Features (Post-MVP)](#8-future-features-post-mvp)
9. [Acceptance Criteria](#9-acceptance-criteria)

---

## 1. Product Vision

### Vision Statement

The **AI Codebase & Pull Request Analyzer** empowers developers to understand unfamiliar codebases in minutes rather than days and perform thorough, consistent pull request reviews without relying on expensive proprietary AI APIs. By combining GitHub App repository integration, code-aware Retrieval-Augmented Generation (RAG), and a flexible local-first LLM abstraction (Ollama primary, Groq optional), the platform provides grounded, citation-backed answers and structured code review insights inside a clean, self-hostable developer workspace.

### Problem Statement

Modern software engineers spend more time reading and reviewing code than writing it, yet existing workflows suffer from four recurring pain points:

1. **Slow Codebase Onboarding:** Joining a new project, auditing an open-source dependency, or revisiting legacy modules requires manually tracing imports, grep-searching symbols, and piecing together architecture from scattered files.
2. **Unreliable Generic AI Chat:** Pasting isolated snippets into a generic chat window loses repository-wide context, leading to hallucinated file paths, invented function signatures, and answers that cannot be verified against actual source code.
3. **Inconsistent & Time-Consuming PR Reviews:** Reviewers under deadline pressure frequently miss subtle edge cases, security issues, missing error handling, or architectural regressions inside large multi-file diffs.
4. **High Cost & Privacy Barriers:** Many AI coding tools require paid per-seat subscriptions or force teams to send private source code exclusively to third-party cloud LLM providers, blocking students, solo builders, and privacy-conscious teams.

This project solves these problems by indexing entire GitHub repositories using **code-aware chunking** (splitting by functions, classes, and logical blocks rather than naive character limits), storing vector embeddings in **Qdrant**, orchestrating asynchronous indexing and review jobs with **Redis + BullMQ**, and grounding every LLM response in exact file paths and line numbers.

---

## 2. Target Users

### Primary Audience: Individual Developers Seeking AI-Assisted Code Understanding

Solo developers, students, open-source contributors, and engineers onboarding onto new repositories who want to:
- Ask natural-language questions such as *"How does JWT authentication middleware validate tokens?"* and immediately jump to the exact lines of code.
- Explore repository directory trees alongside AI explanations without cloning dozens of projects locally.
- Run the full stack on a personal laptop or free-tier infrastructure using local Ollama models.

### Secondary Audience: Small Engineering Teams Conducting Code Reviews

Small startup or project teams (2–10 developers) who want a structured "first-pass reviewer" on GitHub pull requests to:
- Summarize multi-file PR diffs before a human reviewer dives in.
- Flag potential bugs, security risks, code smells, and missing test coverage with severity levels and line references.
- Standardize review quality and preserve a searchable history of past PR analyses.

### User Personas

| Persona | Background | Goals | Pain Points | How Git-Analyzer Helps |
| :--- | :--- | :--- | :--- | :--- |
| **Maya (CS Student & Open-Source Contributor)** | Final-year CS student contributing to mid-sized TypeScript and Python repos on GitHub. | Understand unfamiliar architectures quickly; run AI tooling at \$0 cost on her laptop. | Gets overwhelmed by 100+ file repositories; cannot afford paid AI subscriptions. | Connects a repo via GitHub App, indexes it locally with Ollama + `all-MiniLM-L6-v2`, and asks citation-backed questions. |
| **Devon (Full-Stack Developer Onboarding)** | Recently joined a 6-person startup using Express, React, and FastAPI. | Trace end-to-end request flows without interrupting senior engineers every hour. | Documentation is outdated; `Ctrl+F` returns dozens of noisy matches. | Uses RAG Q&A to trace features across frontend and backend files and inspects referenced code directly in the built-in explorer. |
| **Priya (Tech Lead of a Small Team)** | Leads 4 engineers shipping features rapidly across multiple repositories. | Catch obvious bugs, missing validation, and risky diffs early in PR review. | Reviewing 500-line PRs late in the day leads to review fatigue and missed edge cases. | Lists open PRs, triggers automated AI analysis, and reviews categorized findings (bugs, security, performance, style) before approving. |

---

## 3. User Roles

The system enforces role-based access control (RBAC) across the public site and authenticated application workspace.

| Role | Scope | Capabilities | Restrictions | Authentication Mechanism |
| :--- | :--- | :--- | :--- | :--- |
| **Anonymous Visitor** | Public routes (`/`, `/features`, `/about`, `/login`, `/register`) | View marketing/landing pages, architecture overview, feature documentation, sign up, or log in. | Cannot access dashboard, repositories, chat, file explorer, or PR analysis endpoints. | None (unauthenticated) |
| **Registered User** (MVP Default) | Authenticated app routes (`/app/*`) | Manage own profile; install/link GitHub App; connect and index repositories; browse files; run RAG Q&A; trigger and view PR analyses; manage own conversation/review history. | Can only access repositories, conversations, and PR reviews owned by or authorized for their account. | JWT (`Authorization: Bearer <token>`) issued by Node.js backend |
| **Team Admin** *(Post-MVP / Future)* | Organization / Team Workspace | Manage shared team repositories, invite/remove team members, configure organization-wide LLM provider defaults and webhook policies. | Scoped to assigned organization(s); cannot modify system-wide infrastructure outside org bounds. | JWT + Team/Org RBAC claims |

---

## 4. Main Use Cases

The diagram below illustrates the primary user journey from registration through codebase Q&A and pull request analysis.

```mermaid
flowchart LR
    V["Anonymous Visitor"] --> UC1["UC-1: Register & Log In"]
    UC1 --> U["Registered User"]
    U --> UC2["UC-2: Install GitHub App"]
    UC2 --> UC3["UC-3: Connect & Index Repo"]
    UC3 --> UC4["UC-4: Ask Codebase Q&A (RAG)"]
    UC3 --> UC5["UC-5: Browse Repo Files"]
    UC3 --> UC6["UC-6: Analyze Pull Request"]
    UC4 --> UC7["UC-7: Inspect Citations & History"]
    UC6 --> UC7
```

### UC-1: User Registration and Login
- **Actor:** Anonymous Visitor
- **Precondition:** Visitor is on `/register` or `/login` and has a valid email address.
- **Flow:**
  1. Visitor submits name, email, and password on the registration form.
  2. Frontend sends `POST /api/auth/register` to the Node.js backend.
  3. Backend validates input, hashes the password, creates a document in MongoDB `users`, and returns a signed JWT + user profile.
  4. Frontend stores auth state and redirects the user to `/app/dashboard`.
- **Postcondition:** User is authenticated and holds a valid JWT for subsequent API requests.

### UC-2: GitHub App Installation and Authorization
- **Actor:** Registered User
- **Precondition:** User is logged in and has a GitHub account with access to at least one repository.
- **Flow:**
  1. User clicks **"Connect GitHub"** from the dashboard or settings page.
  2. Frontend redirects the user to the GitHub App installation URL (`https://github.com/apps/<app-slug>/installations/new`).
  3. User chooses an account/organization and grants access to *All repositories* or *Selected repositories*.
  4. GitHub redirects back to the frontend callback route with `installation_id` (and `setup_action`).
  5. Frontend sends `installation_id` to `POST /api/github/installations`, and the backend verifies it via Octokit and persists the installation link on the user record.
- **Postcondition:** The backend can mint short-lived GitHub App installation access tokens via Octokit for the authorized repositories.

### UC-3: Connect and Index a Repository
- **Actor:** Registered User
- **Precondition:** User has an active GitHub App installation with at least one accessible repository.
- **Flow:**
  1. User opens `/app/repos/connect` and views available GitHub repositories fetched via the backend.
  2. User selects a repository and clicks **"Connect & Index"**.
  3. Node.js creates a `repositories` document (status: `pending`) and an `indexing_jobs` document (status: `queued`), then enqueues a BullMQ job on Redis.
  4. BullMQ worker clones/fetches repo files, filters out ignored binaries/directories (e.g., `node_modules`, `.git`), and dispatches source files to the Python AI service (`POST /internal/index`).
  5. Python AI service runs code-aware chunking, generates 384-dimensional embeddings (`all-MiniLM-L6-v2` by default), and upserts vectors + metadata into Qdrant (`code_embeddings`).
  6. Worker updates `indexing_jobs` and `repositories` status to `indexed` (or `failed` with error details).
  7. Frontend polls job status via TanStack Query and displays progress (`queued` → `processing` → `indexed`).
- **Postcondition:** Repository code chunks are embedded in Qdrant and ready for RAG queries.

### UC-4: Ask Natural-Language Questions About the Codebase (RAG)
- **Actor:** Registered User
- **Precondition:** Target repository has status `indexed`.
- **Flow:**
  1. User opens `/app/repos/:repoId/chat` and types a question (e.g., *"Where are BullMQ indexing jobs defined and processed?"*).
  2. Frontend sends `POST /api/repos/:repoId/chat` with the prompt and optional `conversationId`.
  3. Node.js persists the user message in MongoDB `messages` (linked to `conversations`) and forwards the query, `repoId`, and recent conversation turns to Python (`POST /internal/rag/query`).
  4. Python embeds the query, performs top-$k$ similarity search in Qdrant filtered by `repository_id`, constructs a grounded prompt with retrieved code chunks, and invokes the configured LLM (Ollama or Groq).
  5. Python returns the markdown answer and structured citation objects (`filePath`, `startLine`, `endLine`, `snippet`, `score`).
  6. Node.js stores the assistant response + citations in `messages` and returns them to the frontend.
- **Postcondition:** User sees the answer with clickable citations and the exchange is saved in conversation history.

### UC-5: Explore Repository Files and Jump to Cited Code
- **Actor:** Registered User
- **Precondition:** Repository is connected in the system.
- **Flow:**
  1. User navigates to `/app/repos/:repoId/files` or clicks a citation link inside a chat answer.
  2. Frontend requests the repository file tree (`GET /api/repos/:repoId/tree`) and file content (`GET /api/repos/:repoId/file?path=...`).
  3. Backend fetches content via Octokit (or cached snapshot) and returns file text + language metadata.
  4. Frontend renders a syntax-highlighted viewer and automatically scrolls to/highlights `startLine`–`endLine` when opened from a citation.
- **Postcondition:** User inspects the exact source code verifying the AI's explanation.

### UC-6: List and Trigger Automated Pull Request Analysis
- **Actor:** Registered User
- **Precondition:** Connected repository has open or closed pull requests on GitHub.
- **Flow:**
  1. User navigates to `/app/repos/:repoId/pulls` and views the synced PR list.
  2. User selects a PR and clicks **"Analyze PR"**.
  3. Node.js creates/updates a `pull_requests` record and `reviews` record (status: `queued`), then enqueues a BullMQ PR analysis job.
  4. Worker fetches PR metadata and file diffs via Octokit and sends the diff + repository context to Python (`POST /internal/pr/analyze`).
  5. Python optionally retrieves related codebase context from Qdrant, runs the PR analyzer prompt against the configured LLM, and returns structured findings (summary, risk score, categorized issues).
  6. Worker saves the structured review in MongoDB `reviews` (status: `completed`).
- **Postcondition:** User can inspect the full structured PR review in the UI.

### UC-7: Review Historical Conversations and PR Analyses
- **Actor:** Registered User
- **Precondition:** User has previously asked questions or analyzed PRs.
- **Flow:**
  1. User opens `/app/repos/:repoId/chat` or `/app/repos/:repoId/pulls/:prNumber`.
  2. Frontend requests past conversations (`GET /api/repos/:repoId/conversations`) or past reviews (`GET /api/repos/:repoId/pulls/:prNumber/reviews`).
  3. User selects a past thread or analysis run to view messages, citations, and findings.
- **Postcondition:** Previous AI insights remain auditable and reusable without re-running LLM inference.

---

## 5. Functional Requirements (MVP)

Each functional requirement below specifies **what it does**, **why it is necessary**, **user interaction**, **backend functionality**, and **required data**. (For full endpoint contracts and database schemas, see `03-DATABASE-SCHEMA.md` and `04-API-SPECIFICATION.md`.)

---

### FR-1: User Registration and Authentication

- **What it does:** Enables users to create an account with email/password, log in, log out, and access protected endpoints using stateless JSON Web Tokens (JWT).
- **Why it is necessary:** Isolates user data (connected repositories, GitHub installation links, chat conversations, and PR reviews) and secures all backend REST APIs against unauthorized access.
- **How the user interacts with it:**
  - Visits `/register` (name, email, password, confirm password) or `/login` (email, password).
  - Sees inline validation errors (e.g., invalid email, weak password, duplicate email) and toast notifications on auth failure.
  - Once authenticated, the React app attaches `Authorization: Bearer <token>` to API calls via an Axios/Fetch client and redirects expired sessions back to `/login`.
- **Backend functionality required:**
  - Password hashing using `bcryptjs` or `argon2` before persistence.
  - JWT signing and verification middleware (`auth.middleware.js`) in Express.js.
  - Endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`.
- **Data needed:**
  - MongoDB `users` collection: `_id`, `name`, `email` (unique index), `passwordHash`, `role` (`"user"`), `githubInstallationIds`, `createdAt`, `updatedAt`.
  - Example login response payload:
    ```json
    {
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "user": {
        "id": "6745a1b2c3d4e5f607182930",
        "name": "Maya Lin",
        "email": "maya@example.edu",
        "role": "user",
        "githubConnected": true
      }
    }
    ```

---

### FR-2: GitHub App Installation and Authorization

- **What it does:** Integrates with a GitHub App (rather than a broad OAuth App) so users can grant granular repository permissions and allow the backend to access repositories and pull requests via Octokit.
- **Why it is necessary:** GitHub Apps follow the principle of least privilege—users can authorize specific repositories instead of every private repo in their account, and installation tokens are short-lived and revocable.
- **How the user interacts with it:**
  - Clicks **"Connect GitHub App"** on the Dashboard or Settings page.
  - Completes repository selection on GitHub's hosted installation screen.
  - Returns to `/app/github/callback?installation_id=...&setup_action=install`, where the UI confirms the connection and displays accessible installations.
- **Backend functionality required:**
  - `github.service.js` configured with `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`, and `GITHUB_WEBHOOK_SECRET` using `@octokit/app` / `@octokit/rest`.
  - Verify `installation_id` with GitHub API and associate it with the authenticated user in MongoDB `users`.
  - Handle GitHub installation webhook events (`installation.deleted`, `installation_repositories.added/removed`) at `POST /api/webhooks/github` with HMAC-SHA256 signature verification (`X-Hub-Signature-256`).
- **Data needed:**
  - `users.githubInstallations[]`: `{ installationId, accountLogin, accountType, repositorySelection, linkedAt }`.

---

### FR-3: Repository Listing and Selection

- **What it does:** Fetches and displays the list of GitHub repositories accessible through the user's installed GitHub App so the user can choose which repositories to connect to Git-Analyzer.
- **Why it is necessary:** Users may have dozens of repositories on GitHub but only want to index and analyze a few active projects to conserve disk, vector storage, and LLM compute.
- **How the user interacts with it:**
  - Navigates to **"Connect Repository"** (`/app/repos/connect`).
  - Searches or filters available GitHub repositories by name, visibility (`public`/`private`), or primary language.
  - Sees a clear badge indicating which repositories are already connected vs. available to connect.
- **Backend functionality required:**
  - `GET /api/github/repositories` calls Octokit (`GET /installation/repositories`) using an installation access token.
  - Cross-references results against MongoDB `repositories` to mark `isConnected: true/false`.
- **Data needed:**
  - Ephemeral GitHub API payload combined with `repositories` query by `userId` + `githubRepoId`:
    ```json
    {
      "repositories": [
        {
          "githubRepoId": 84920112,
          "fullName": "mayalin/taskflow-api",
          "defaultBranch": "main",
          "private": true,
          "language": "TypeScript",
          "stargazersCount": 14,
          "isConnected": false
        }
      ]
    }
    ```

---

### FR-4: Repository Connection and Metadata Display

- **What it does:** Persists a selected GitHub repository inside Git-Analyzer and presents a dedicated repository workspace header and overview page with key metadata and indexing status.
- **Why it is necessary:** Establishes a durable internal `repositoryId` that anchors all indexing jobs, vector chunks in Qdrant, Q&A conversations, and PR reviews.
- **How the user interacts with it:**
  - Clicks **"Connect"** on a repository; redirected to `/app/repos/:repoId`.
  - Views metadata card: repo name (`owner/name`), description, default branch, primary language, last commit SHA/timestamp, total indexed files/chunks, and indexing status badge (`pending`, `indexing`, `indexed`, `failed`).
  - Can also disconnect/delete a repository, cleaning up its Qdrant vectors and MongoDB records.
- **Backend functionality required:**
  - Endpoints: `POST /api/repos`, `GET /api/repos`, `GET /api/repos/:repoId`, `DELETE /api/repos/:repoId`.
  - On `POST /api/repos`: fetch metadata via Octokit, store in MongoDB `repositories`, and optionally trigger initial indexing (FR-5).
  - On `DELETE /api/repos/:repoId`: delete vectors in Qdrant (`repository_id == repoId`) via Python service and cascade-clean MongoDB records.
- **Data needed:**
  - MongoDB `repositories` collection: `_id`, `userId`, `installationId`, `githubRepoId`, `owner`, `name`, `fullName`, `defaultBranch`, `private`, `language`, `description`, `indexingStatus`, `lastIndexedAt`, `lastCommitSha`, `stats: { fileCount, chunkCount }`, `createdAt`, `updatedAt`.

---

### FR-5: Repository Code Indexing (Async)

- **What it does:** Downloads repository source files, splits code using **code-aware chunking** (functions, classes, methods, and fallback blocks), generates dense vector embeddings, and stores them in Qdrant asynchronously in the background.
- **Why it is necessary:** Indexing a medium-sized repository (500–2,000 files) takes tens of seconds to minutes; executing this synchronously inside an HTTP request would cause browser/proxy timeouts and block the Express event loop.
- **How the user interacts with it:**
  - Clicks **"Index Repository"** (or **"Re-index"**) on the repository page.
  - Views a live progress indicator (`Queued` → `Fetching Files` → `Chunking & Embedding` → `Completed`) updated automatically via TanStack Query polling (`GET /api/repos/:repoId/indexing-status`).
  - Sees clear error diagnostics if indexing fails (e.g., repository empty, AI service unreachable).
- **Backend functionality required:**
  - Express creates an `indexing_jobs` document and enqueues a job via `queue.service.js` into BullMQ (`indexing-queue` on Redis).
  - BullMQ worker (`indexing.worker.js`):
    1. Fetches repository tree & blobs via Octokit (zipball or recursive Git tree API) for `defaultBranch`.
    2. Filters out binary files, lockfiles, `node_modules/`, `dist/`, `.git/`, and oversized files (>250 KB).
    3. Sends batches of source files to Python AI service `POST /internal/index`.
  - Python AI service (`ai-service`):
    1. Parses files using language-aware splitters (e.g., AST / Tree-sitter / LangChain `RecursiveCharacterTextSplitter.from_language`) so chunks preserve function/class boundaries and exact `startLine`/`endLine`.
    2. Embeds chunks using `sentence-transformers/all-MiniLM-L6-v2` (384 dimensions, configurable).
    3. Upserts points into Qdrant collection `code_embeddings`.
  - Worker updates `indexing_jobs` progress percentage and final `repositories.indexingStatus`.
- **Data needed:**
  - MongoDB `indexing_jobs`: `_id`, `repositoryId`, `userId`, `bullJobId`, `status` (`queued | active | completed | failed`), `progress` (`0–100`), `totalFiles`, `processedFiles`, `totalChunks`, `errorMessage`, `startedAt`, `completedAt`.
  - Qdrant `code_embeddings` point payload:
    ```json
    {
      "id": "b7e2c1a0-8f12-4c9a-9b21-1a2b3c4d5e6f",
      "vector": [0.0124, -0.0451, "... (384 floats total)"],
      "payload": {
        "repository_id": "6745b2c3d4e5f607182931",
        "file_path": "backend/src/middleware/auth.middleware.js",
        "language": "javascript",
        "symbol_name": "verifyJwtToken",
        "chunk_type": "function",
        "start_line": 14,
        "end_line": 42,
        "content": "export function verifyJwtToken(req, res, next) { ... }"
      }
    }
    ```

---

### FR-6: AI Q&A About Codebase (RAG)

- **What it does:** Allows users to ask natural-language questions about a connected, indexed repository and receive accurate, context-grounded answers generated via Retrieval-Augmented Generation (RAG).
- **Why it is necessary:** Reading raw files does not scale for architectural questions like *"How do the Node.js API and Python AI service communicate?"* or *"Where is rate limiting configured?"* RAG retrieves only the relevant code chunks and synthesizes a clear explanation.
- **How the user interacts with it:**
  - Opens the **Codebase Chat** tab (`/app/repos/:repoId/chat`).
  - Types a question (or selects a suggested starter prompt such as *"Explain the project architecture"*).
  - Views loading state while the RAG pipeline runs, followed by a formatted Markdown response with syntax-highlighted code blocks.
  - Can ask follow-up questions in the same conversation thread (maintaining multi-turn context).
- **Backend functionality required:**
  - Node.js endpoint `POST /api/repos/:repoId/chat`:
    - Validates that `repository.indexingStatus === "indexed"`.
    - Creates or appends to a MongoDB `conversations` document and saves the user's message in `messages`.
    - Calls Python AI service `POST /internal/rag/query` via `ai.service.js` with `{ repository_id, query, chat_history, top_k }`.
  - Python `rag_pipeline.py`:
    - Generates embedding for the query (with optional query rewriting for follow-up questions).
    - Queries Qdrant `code_embeddings` filtered by `repository_id` (`top_k = 8` default).
    - Formats retrieved chunks (including file paths and line numbers) into the RAG prompt template.
    - Invokes the active LLM via `llm_provider.py` (Ollama local primary or Groq hosted fallback).
    - Returns structured answer, citations, token/latency metadata, and model identifier.
- **Data needed:**
  - MongoDB `conversations`: `_id`, `repositoryId`, `userId`, `title`, `createdAt`, `updatedAt`.
  - MongoDB `messages`: `_id`, `conversationId`, `role` (`user | assistant`), `content`, `citations[]`, `modelUsed`, `latencyMs`, `createdAt`.

---

### FR-7: Answer Citations with File Paths and Line Numbers

- **What it does:** Attaches verifiable source references—repository file path, start line, end line, symbol name, and relevance score—to every AI Q&A answer, rendered as interactive clickable links.
- **Why it is necessary:** Prevents blind trust in LLM outputs. Developers must be able to verify claims directly against the real source code in one click.
- **How the user interacts with it:**
  - Below or inline within each assistant message, sees citation pills (e.g., `backend/src/services/ai.service.js:24-58`).
  - Clicking a citation opens the built-in File Explorer (FR-8) directly at that file and highlights lines `24–58` (or opens a split code preview drawer).
- **Backend functionality required:**
  - Python `rag_pipeline.py` enforces prompt instructions to cite `[file_path:start_line-end_line]` and returns the exact Qdrant metadata of retrieved chunks used to generate the answer.
  - Node.js persists the `citations` array directly inside the assistant `messages` document.
- **Data needed:**
  - Citation schema embedded in `messages.citations[]`:
    ```json
    [
      {
        "filePath": "backend/src/services/ai.service.js",
        "startLine": 24,
        "endLine": 58,
        "symbolName": "queryCodebaseRag",
        "score": 0.874,
        "snippet": "async function queryCodebaseRag({ repositoryId, query, history }) {"
      }
    ]
    ```

---

### FR-8: Repository File Explorer

- **What it does:** Provides an in-browser file tree and syntax-highlighted code viewer for any connected repository, supporting line-range highlighting from RAG citations and PR findings.
- **Why it is necessary:** Eliminates context switching to GitHub.com or a local IDE when verifying citations or inspecting files referenced in a PR review.
- **How the user interacts with it:**
  - Navigates to the **Files** tab (`/app/repos/:repoId/files`).
  - Expands/collapses folders in the left sidebar tree and filters files by name.
  - Clicks a file to view its contents with line numbers and language syntax highlighting.
  - Deep-links via query params (e.g., `?path=src/app.js&line=14-42`) automatically scroll to and highlight the target lines.
- **Backend functionality required:**
  - `GET /api/repos/:repoId/tree`: Fetches recursive file tree for the repository's default branch via Octokit (cached briefly in Redis to avoid GitHub rate-limit exhaustion).
  - `GET /api/repos/:repoId/file?path=<encodedPath>`: Fetches raw file contents via Octokit (`repos.getContent`), decodes Base64, enforces size safety limits, and returns UTF-8 text + metadata.
- **Data needed:**
  - Repository `installationId`, `owner`, `name`, `defaultBranch` from MongoDB `repositories`.
  - Redis cache keys (optional TTL 5–15 min): `repo:tree:{repoId}:{commitSha}`.

---

### FR-9: Pull Request Listing

- **What it does:** Syncs and displays pull requests (open, closed, merged) for a connected GitHub repository, along with PR metadata and whether an AI review has been performed.
- **Why it is necessary:** Gives developers a central triage view to choose which pull requests need automated AI review or to revisit previous review reports.
- **How the user interacts with it:**
  - Opens the **Pull Requests** tab (`/app/repos/:repoId/pulls`).
  - Filters PRs by state (`open`, `closed`, `all`).
  - Views PR number (`#42`), title, author avatar/login, source → target branch (`feat/rag-citations → main`), changed file counts (`+142 / -38`), updated timestamp, and review status badge (`Not Analyzed`, `Analyzing`, `Reviewed`).
- **Backend functionality required:**
  - `GET /api/repos/:repoId/pulls?state=open`: Queries GitHub via Octokit (`pulls.list`), upserts/synchronizes metadata into MongoDB `pull_requests`, and joins the latest status from `reviews`.
  - `GET /api/repos/:repoId/pulls/:prNumber`: Returns detailed PR metadata and changed files summary.
- **Data needed:**
  - MongoDB `pull_requests` collection: `_id`, `repositoryId`, `githubPrId`, `prNumber`, `title`, `body`, `state` (`open | closed`), `merged`, `authorLogin`, `headRef`, `baseRef`, `headSha`, `additions`, `deletions`, `changedFiles`, `htmlUrl`, `githubUpdatedAt`, `createdAt`, `updatedAt`.

---

### FR-10: Automated PR Code Review Analysis

- **What it does:** Analyzes a pull request's title, description, and file diffs using an LLM (optionally enriched with related repository context from Qdrant) to produce a structured automated code review.
- **Why it is necessary:** Large or rushed PRs often hide logic bugs, unhandled exceptions, injection risks, or style inconsistencies. Running analysis asynchronously via BullMQ prevents timeouts on multi-file diffs.
- **How the user interacts with it:**
  - Opens a PR detail page (`/app/repos/:repoId/pulls/:prNumber`) and clicks **"Run AI Review"** (or **"Re-analyze"** if new commits were pushed).
  - Sees job status (`queued` → `analyzing` → `completed`) with TanStack Query polling.
  - Can inspect the PR's changed file list alongside the analysis status.
- **Backend functionality required:**
  - `POST /api/repos/:repoId/pulls/:prNumber/analyze`:
    - Creates a `reviews` document with `status: "queued"` and records the PR's current `headSha`.
    - Enqueues a job into BullMQ `pr-analysis-queue` on Redis.
  - BullMQ worker (`pr-analysis.worker.js`):
    - Fetches PR changed files and unified diffs (`patch`) via Octokit (`pulls.listFiles`).
    - Truncates/chunks overly large diffs or filters generated lockfiles cleanly.
    - Sends PR metadata + diffs to Python AI service `POST /internal/pr/analyze`.
  - Python `pr_analyzer.py`:
    - Optionally retrieves relevant existing symbol definitions from Qdrant `code_embeddings` so the reviewer understands callers/callees outside the diff.
    - Prompts the configured LLM to return strict JSON matching a Pydantic schema (enforced via structured output / JSON repair validation).
  - Worker saves the validated result to MongoDB `reviews`.
- **Data needed:**
  - Input payload from Node.js to Python:
    ```json
    {
      "repository_id": "6745b2c3d4e5f607182931",
      "pr_number": 42,
      "title": "Add JWT refresh middleware",
      "description": "Adds token validation and error handler.",
      "base_branch": "main",
      "head_branch": "feat/jwt-auth",
      "files": [
        {
          "filename": "backend/src/middleware/auth.middleware.js",
          "status": "modified",
          "additions": 35,
          "deletions": 4,
          "patch": "@@ -10,6 +10,37 @@ ..."
        }
      ]
    }
    ```

---

### FR-11: Structured Review Findings Display

- **What it does:** Renders the AI PR analysis output in a structured, filterable UI containing an executive summary, overall risk assessment, and categorized line-level findings.
- **Why it is necessary:** A wall of unstructured AI text is hard to act on during code review. Categorizing findings by severity and type lets reviewers prioritize critical bugs and security flaws immediately.
- **How the user interacts with it:**
  - Views the **PR Summary** card (high-level walkthrough of changes, impact areas, and overall risk badge: `Low`, `Medium`, `High`).
  - Filters findings by severity (`critical`, `high`, `medium`, `low`, `info`) or category (`bug`, `security`, `performance`, `maintainability`, `testing`).
  - Reads each finding's file path, line reference, explanation, and suggested fix snippet, with a one-click link to view the file.
- **Backend functionality required:**
  - `GET /api/repos/:repoId/pulls/:prNumber/reviews` returns stored review documents sorted newest-first.
  - Pydantic schema validation in Python guarantees every finding conforms to expected enums before saving to MongoDB `reviews`.
- **Data needed:**
  - MongoDB `reviews` collection: `_id`, `repositoryId`, `pullRequestId`, `prNumber`, `headSha`, `triggeredByUserId`, `status` (`queued | processing | completed | failed`), `summary`, `riskLevel` (`low | medium | high`), `findings[]`, `modelUsed`, `errorMessage`, `createdAt`, `completedAt`.
  - Example `findings[]` item:
    ```json
    {
      "severity": "high",
      "category": "security",
      "filePath": "backend/src/middleware/auth.middleware.js",
      "line": 28,
      "title": "Missing algorithm restriction in jwt.verify",
      "description": "Calling jwt.verify without specifying allowed algorithms may expose the endpoint to algorithm confusion if public keys are introduced later.",
      "suggestion": "Pass { algorithms: ['HS256'] } in jwt.verify options."
    }
    ```

---

### FR-12: Conversation and Analysis History

- **What it does:** Persists all Q&A chat threads and PR review runs in MongoDB so users can revisit, rename, or delete past conversations and compare historical PR reviews across commits.
- **Why it is necessary:** Developers frequently return to architectural explanations or compare whether a new commit fixed findings from an earlier PR analysis run; re-running LLM calls wastes time and compute.
- **How the user interacts with it:**
  - In **Codebase Chat**, sees a sidebar listing previous conversations for the repository (sorted by `updatedAt`), can start a **"New Conversation"**, switch threads, or delete old threads.
  - In **Pull Request Detail**, sees a history dropdown/timeline of previous AI review runs tagged by `headSha` and timestamp.
- **Backend functionality required:**
  - Conversation endpoints: `GET /api/repos/:repoId/conversations`, `GET /api/conversations/:conversationId`, `DELETE /api/conversations/:conversationId`.
  - Review history endpoint: `GET /api/repos/:repoId/pulls/:prNumber/reviews`.
  - Ownership check middleware ensures users can only read or delete their own conversations and reviews.
- **Data needed:**
  - MongoDB `conversations`, `messages`, and `reviews` collections indexed by `(userId, repositoryId, updatedAt)` and `(repositoryId, prNumber, createdAt)`.

---

## 6. Non-Functional Requirements

### Performance Targets

| Metric | Target (MVP Local/Standard Hardware) | Notes |
| :--- | :--- | :--- |
| **REST API Latency (CRUD / Metadata)** | `< 200 ms` p95 | Standard Express + MongoDB queries excluding GitHub API or LLM calls. |
| **Repository Indexing Throughput** | `>= 15 files/sec` (chunking + embedding) on CPU; `< 2 min` for a 500-file (~50k LOC) repo | Dependent on local CPU/GPU for `all-MiniLM-L6-v2` batching in Python. |
| **Qdrant Vector Search Latency** | `< 50 ms` p95 for top-8 filtered search | Up to 100k vectors in `code_embeddings` collection with payload index on `repository_id`. |
| **RAG Q&A Time-to-Response** | `< 8 sec` (Groq / GPU Ollama) / `< 20 sec` (CPU Ollama) | Depends on local LLM quantization (`llama3.1:8b`, `qwen2.5-coder:7b`) and context size. |
| **PR Analysis Job Completion** | `< 30 sec` for typical PRs (`<= 15` changed files, `< 1,500` diff lines) | Executed asynchronously via BullMQ without blocking API requests. |

### Security Requirements

1. **Authentication & Transport:**
   - Passwords hashed with strong one-way hashing (`bcrypt` cost factor $\ge 10$).
   - JWTs signed with a strong secret (`JWT_SECRET`), short-to-moderate expiration (e.g., `7d` or `24h`), and validated on every protected `/api/*` route.
   - HTTPS/TLS enforced at the Nginx reverse proxy in production deployments.
2. **GitHub Webhook & Token Hygiene:**
   - GitHub App private key (`GITHUB_PRIVATE_KEY`) and installation tokens never leave the Node.js backend; never exposed to the browser or Python AI service.
   - Incoming GitHub webhooks (`POST /api/webhooks/github`) must verify `X-Hub-Signature-256` using HMAC-SHA256 and `crypto.timingSafeEqual`.
3. **Service-to-Service Isolation:**
   - Python FastAPI AI service (port `8000`) is bound to the internal Docker network only and is not exposed publicly via Nginx.
4. **Input Validation & Prompt Injection Mitigation:**
   - Strict schema validation on Express routes (e.g., `zod` / `express-validator`) and Pydantic models in FastAPI.
   - Untrusted repository code and PR diffs are delimited clearly inside system/user prompt templates with instructions treating repository text strictly as data, never executable instructions.
5. **Authorization (IDOR Prevention):**
   - Every repository, conversation, message, and review endpoint verifies `resource.userId === req.user.id`.

### Scalability Considerations

- **Stateless API Tier:** Both Express (port `3001`) and FastAPI (port `8000`) are stateless HTTP services and can scale horizontally behind a load balancer.
- **Decoupled Background Workers:** Heavy indexing and PR analysis tasks run in BullMQ workers backed by Redis, allowing worker concurrency (`BULLMQ_CONCURRENCY`) to be tuned independently from web API pods.
- **Vector Filtering:** Qdrant stores embeddings in a shared `code_embeddings` collection partitioned logically via indexed `repository_id` payload filtering, avoiding collection-per-repo overhead at MVP scale.
- **LLM Provider Abstraction:** `llm_provider.py` decouples application logic from inference hosting, enabling seamless scaling from local Ollama to hosted Groq or vLLM endpoints via environment variables.

### Availability

- **Graceful Dependency Degradation:** If Ollama/Groq is temporarily unreachable, the Express API, authentication, file explorer, and historical chat/review views remain fully operational (`99%+` uptime for core web app), returning clear retryable error states for AI jobs.
- **Job Retries & Idempotency:** BullMQ jobs configure exponential backoff retries (e.g., 3 attempts) for transient network or GitHub rate-limit errors, and Qdrant vector upserts use deterministic/clean replacement per repository to prevent duplicate chunks on re-index.
- **Health Checks:** All three services expose health endpoints (`GET /api/health` on Node.js, `GET /health` on FastAPI) wired into Docker Compose `healthcheck` definitions.

### Usability

- **Zero-Paid-API Onboarding:** A student or developer can clone the repo, run Docker Compose with local Ollama, and test every MVP feature without a credit card or paid SaaS API key.
- **Clear Asynchronous Feedback:** Long-running operations (repo indexing, PR analysis) never freeze the UI; users see explicit state badges (`queued`, `processing`, `completed`, `failed`), progress percentages, and actionable error messages.
- **Responsive Developer UI:** Clean dark/light developer-centric interface built with Tailwind CSS, featuring monospace code blocks, copy buttons, line numbers, and keyboard-friendly chat input (`Enter` to submit, `Shift+Enter` for newline).

---

## 7. MVP Scope

### In Scope (MVP)

- Email/password user registration, login, and JWT session management.
- GitHub App integration (install, list authorized repos, fetch trees/files/PRs/diffs via Octokit).
- Full-repository snapshot indexing on the repository's default branch via Redis + BullMQ workers.
- Code-aware chunking + `all-MiniLM-L6-v2` embeddings stored in Qdrant (`code_embeddings`, 384 dims).
- Conversational RAG Q&A over an indexed repository with persisted history in MongoDB (`conversations`, `messages`).
- Verifiable citations (`filePath`, `startLine`, `endLine`) linked to an in-app repository File Explorer.
- Pull request listing and on-demand automated PR analysis via BullMQ + Python `pr_analyzer.py`.
- Structured PR review output (summary, risk level, categorized findings) stored in MongoDB `reviews`.
- Configurable LLM provider abstraction supporting **Ollama** (local primary) and **Groq** (optional hosted).
- Public landing/marketing pages (`Landing`, `Features`, `About`) and authenticated app workspace.
- Containerized 3-service deployment via Docker & Docker Compose (Frontend Nginx/Vite, Node.js Backend, Python AI Service, MongoDB, Qdrant, Redis).

### Out of Scope (Not in MVP)

- **Automatic GitHub PR Comment Posting:** The MVP displays PR findings inside the Git-Analyzer web UI; it does *not* automatically post review comments back onto GitHub PR threads.
- **Incremental Git-Diff Re-Indexing:** Re-indexing in the MVP performs a full re-index of the default branch rather than diffing individual commits.
- **Multi-Branch Indexing:** Only the repository's `defaultBranch` is indexed in the MVP.
- **Multi-User Teams & Organizations:** No workspace invites, shared team billing, or Team Admin RBAC in MVP.
- **IDE Extensions / CLI Client:** Web SPA only; no VS Code extension or standalone CLI in MVP.
- **Multi-Repo Cross-Project Chat:** Each chat conversation is scoped to a single repository in MVP.
- **Streaming Token Output (SSE/WebSockets):** MVP uses standard request/response for chat and polling for background jobs (streaming is a post-MVP enhancement).
- **Private Self-Hosted GitLab / Bitbucket Support:** GitHub only for MVP.

---

## 8. Future Features (Post-MVP)

The architecture is intentionally designed to support the following post-MVP enhancements without major rewrites (see `02-SYSTEM-ARCHITECTURE.md` and `05-AI-RAG-PIPELINE.md`):

1. **Incremental Re-Indexing:**
   - Listen to GitHub `push` webhooks on the default branch, compute changed/added/deleted files between `lastCommitSha` and `after`, delete stale Qdrant points by `file_path`, and re-embed only modified files.
2. **Multi-Branch Support:**
   - Allow users to index and query specific feature or release branches by adding `branch` to Qdrant payload metadata and filtering queries by `(repository_id, branch)`.
3. **LangGraph Agent Workflows:**
   - Upgrade linear `rag_pipeline.py` and `pr_analyzer.py` into stateful **LangGraph** multi-step agent graphs (e.g., *planner → retriever → symbol tracer → verifier → synthesizer*) capable of iterative retrieval and self-correction when initial context is insufficient.
4. **Real-Time Collaboration:**
   - Team workspaces (`Team Admin` role), shared repository connections, live WebSocket/SSE streaming for chat and job progress, and shared PR review annotations.
5. **Webhook-Triggered Auto-Analysis:**
   - Automatically enqueue a PR analysis job whenever GitHub fires `pull_request.opened` or `pull_request.synchronize` webhooks, with optional posting of a summary comment back to GitHub.
6. **Code Symbol Search:**
   - Dedicated AST-derived symbol index (functions, classes, interfaces, routes) enabling instant jump-to-definition and hybrid BM25 + dense vector retrieval.
7. **MCP Tool Integration:**
   - Expose Git-Analyzer's indexed repository search and PR context as a **Model Context Protocol (MCP)** server so external AI coding agents (e.g., IDE assistants) can query repository knowledge directly.

---

## 9. Acceptance Criteria

Each MVP feature must satisfy the following **Given / When / Then** acceptance criteria before release.

### FR-1: User Registration and Authentication
- **AC-1.1 (Successful Registration):** *Given* an anonymous visitor on `/register`, *when* they submit a valid name, unique email, and password meeting minimum length requirements, *then* the backend creates a `users` document with a hashed password, returns `201 Created` with a valid JWT, and redirects the user to `/app/dashboard`.
- **AC-1.2 (Duplicate Email Rejection):** *Given* an email already registered in `users`, *when* a visitor submits `/register` with that email, *then* the backend returns `409 Conflict` and the UI displays an inline error without leaking internal stack traces.
- **AC-1.3 (Protected Route Enforcement):** *Given* an unauthenticated request (missing or expired JWT) to `/api/repos`, *when* the backend processes the request, *then* it responds with `401 Unauthorized` and the frontend redirects to `/login`.

### FR-2: GitHub App Installation and Authorization
- **AC-2.1 (Link Installation):** *Given* a logged-in user returning from GitHub with a valid `installation_id`, *when* the frontend posts the ID to `/api/github/installations`, *then* the backend verifies the installation via Octokit and persists it to the user's `users` record.
- **AC-2.2 (Webhook Signature Verification):** *Given* an incoming webhook request to `POST /api/webhooks/github` with an invalid or missing `X-Hub-Signature-256`, *when* Express processes the request, *then* it rejects the payload with `401 Unauthorized`.

### FR-3: Repository Listing and Selection
- **AC-3.1 (Fetch Authorized Repos):** *Given* a user with a linked GitHub App installation, *when* they open `/app/repos/connect`, *then* the UI displays only repositories authorized for that installation, accurately marking already-connected repositories.

### FR-4: Repository Connection and Metadata Display
- **AC-4.1 (Connect Repo):** *Given* an available repository selected by the user, *when* they click **"Connect"**, *then* a `repositories` document is created in MongoDB and `/app/repos/:repoId` displays its name, default branch, language, and indexing status.
- **AC-4.2 (Disconnect Repo Cleanup):** *Given* a connected repository owned by the user, *when* they confirm repository deletion, *then* its MongoDB records and associated Qdrant vectors (`repository_id`) are removed.

### FR-5: Repository Code Indexing (Async)
- **AC-5.1 (Queue & Complete Indexing):** *Given* a newly connected repository, *when* the user triggers indexing, *then* `POST /api/repos/:repoId/index` returns `202 Accepted` immediately with a job ID, a BullMQ worker processes files through Python `/internal/index`, Qdrant `code_embeddings` contains vectors for the repo, and `repositories.indexingStatus` transitions to `indexed`.
- **AC-5.2 (Failure Handling):** *Given* the Python AI service is unavailable during an indexing job, *when* retries exhaust, *then* `indexing_jobs.status` and `repositories.indexingStatus` become `failed` with a readable `errorMessage` shown in the UI.

### FR-6: AI Q&A About Codebase (RAG)
- **AC-6.1 (Grounded Answer):** *Given* an `indexed` repository, *when* a user submits *"How does authentication work?"* in chat, *then* Python retrieves relevant chunks from Qdrant filtered by `repository_id`, generates a Markdown answer via the configured LLM provider, and stores both turns in MongoDB `messages`.
- **AC-6.2 (Guard Against Unindexed Repo):** *Given* a repository whose status is `pending` or `indexing`, *when* a user attempts to send a chat query, *then* the backend returns `400 Bad Request` (or `409 Conflict`) and the UI prompts the user to complete indexing first.

### FR-7: Answer Citations with File Paths and Line Numbers
- **AC-7.1 (Verifiable Citations):** *Given* a completed RAG Q&A response, *when* the answer renders in the chat UI, *then* every referenced source chunk displays a clickable citation containing `filePath`, `startLine`, and `endLine`, and clicking it opens the File Explorer scrolled to those exact lines.

### FR-8: Repository File Explorer
- **AC-8.1 (Browse & View Code):** *Given* a connected repository, *when* the user opens the Files tab and selects a file, *then* the UI displays the syntax-highlighted source code with line numbers; if `line=start-end` is present in the URL, those lines are visibly highlighted.

### FR-9: Pull Request Listing
- **AC-9.1 (List & Filter PRs):** *Given* a connected repository with PRs on GitHub, *when* the user opens `/app/repos/:repoId/pulls` and toggles between `open` and `closed`, *then* the UI displays synced PR numbers, titles, authors, branches, and current AI review status.

### FR-10: Automated PR Code Review Analysis
- **AC-10.1 (Async PR Analysis):** *Given* a selected PR on a connected repository, *when* the user clicks **"Run AI Review"**, *then* the backend returns `202 Accepted`, creates a `reviews` document with `status: "queued"`, processes the GitHub diff via BullMQ + Python `/internal/pr/analyze`, and transitions `reviews.status` to `completed`.

### FR-11: Structured Review Findings Display
- **AC-11.1 (Render Categorized Findings):** *Given* a `completed` PR review, *when* the user views the PR detail page, *then* the UI displays the executive summary, overall risk badge (`low`/`medium`/`high`), and filterable findings showing severity, category, `filePath`, `line`, description, and suggestion.

### FR-12: Conversation and Analysis History
- **AC-12.1 (Persist & Reload History):** *Given* a user who completed a chat conversation or PR analysis and reloads the browser, *when* they return to `/app/repos/:repoId/chat` or `/app/repos/:repoId/pulls/:prNumber`, *then* all prior conversations, messages, citations, and PR review runs load from MongoDB.
- **AC-12.2 (Access Isolation):** *Given* User B attempting to fetch User A's `conversationId` or `repositoryId`, *when* User B calls the API, *then* the backend denies access with `403 Forbidden` or `404 Not Found`.

---

## Related Documentation

- `02-SYSTEM-ARCHITECTURE.md` — Three-service topology, Docker Compose networking, and sequence diagrams.
- `03-DATABASE-SCHEMA.md` — MongoDB collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) and Qdrant `code_embeddings` schema.
- `04-API-SPECIFICATION.md` — Full REST endpoints, request/response payloads, and error codes.
- `05-AI-RAG-PIPELINE.md` — Code-aware chunking, embedding models, Qdrant retrieval, PR analyzer prompts, and Ollama/Groq provider abstraction.
