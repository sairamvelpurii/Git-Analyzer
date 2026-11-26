# 04 — Backend Architecture

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Service:** `backend/` (Node.js + Express.js REST API & BullMQ Workers)  
> **Port:** `3001`  
> **Audience:** Student developers and AI agents building or extending the backend service  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `02-SYSTEM-ARCHITECTURE.md`, `03-DATABASE-SCHEMA.md`, `05-AI-RAG-PIPELINE.md`, `06-GITHUB-INTEGRATION.md`, `07-BACKGROUND-JOBS-AND-QUEUES.md`, `10-SECURITY-AND-AUTHENTICATION.md`

---

## 1. Backend Overview

The `backend/` service is the central **API gateway, persistence owner, GitHub integration hub, and asynchronous job orchestrator** for the AI Codebase & Pull Request Analyzer. Built with **Node.js** and **Express.js**, it listens on port `3001` and acts as the single entry point for both the React SPA frontend and incoming GitHub webhooks.

### Core Responsibilities

1. **REST API Gateway for the Frontend:** Exposes authenticated `/api/*` endpoints for user accounts, connected repositories, file-tree browsing, codebase Q&A conversations, and pull request reviews.
2. **Authentication & Authorization:** Issues and verifies JSON Web Tokens (JWTs) for application users and enforces resource-ownership checks on every protected route.
3. **MongoDB Persistence Owner:** Owns all reads and writes across the 7 MongoDB collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) using Mongoose ODM.
4. **GitHub App Integration & Webhook Receiver:** Uses Octokit (`@octokit/app`, `@octokit/rest`) to manage GitHub App installations, generate short-lived installation access tokens, fetch repository trees/files/diffs, and verify incoming `POST /api/webhooks/github` payloads.
5. **Asynchronous Job Orchestration (Redis + BullMQ):** Offloads long-running tasks (repository indexing and PR analysis) to BullMQ queues so HTTP requests return immediately (`202 Accepted`) without timing out.
6. **AI Service Proxy:** Communicates with the internal Python/FastAPI AI service (`http://ai-service:8000`) over the private Docker network for synchronous RAG queries and worker-triggered indexing/PR analysis.

### Modular Layered Architecture

The backend follows a **layered MVC + Service + Worker** pattern. Each layer has one clear responsibility, making it easy to test, debug, and understand:

```mermaid
flowchart LR
    Req["HTTP Request"] --> Routes["routes/\nURL & Method Mapping"]
    Routes --> MW["middleware/\nAuth, Rate Limit, Validation"]
    MW --> Ctrl["controllers/\nParse Request & Format Response"]
    Ctrl --> Svc["services/\nBusiness Logic, GitHub, AI Proxy, Queue"]
    Svc --> Models["models/\nMongoose Schemas (MongoDB)"]
    Svc --> Queue[("Redis + BullMQ")]
    Queue --> Workers["workers/\nBackground Job Execution"]
    Workers --> Svc
    Workers --> Models
```

- **Routes (`routes/`)** only declare endpoints and attach middleware + controller handlers. They contain no business logic.
- **Middleware (`middleware/`)** handles cross-cutting concerns: rate limiting, CORS, body parsing, JWT authentication, ownership/role authorization, request validation, webhook HMAC verification, and centralized error formatting.
- **Controllers (`controllers/`)** extract validated data from `req`, call one or more services, and return the standardized JSON response.
- **Services (`services/`)** encapsulate reusable business logic, MongoDB operations, Octokit calls, BullMQ job enqueueing, and HTTP calls to the Python AI service.
- **Models (`models/`)** define Mongoose schemas, validation rules, indexes, and relationships for the 7 MongoDB collections.
- **Workers (`workers/`)** run as a separate Node.js process consuming BullMQ jobs from Redis so heavy indexing and PR review workflows never block API request threads.

### Directory Structure

```text
backend/
├── src/
│   ├── config/
│   │   ├── config.js                  # Centralized env parsing, defaults & startup validation
│   │   ├── db.js                      # Mongoose MongoDB connection & graceful shutdown
│   │   ├── redis.js                   # Shared IORedis connection for BullMQ & token denylist
│   │   └── github.js                  # Octokit GitHub App instance & private key loader
│   ├── controllers/
│   │   ├── auth.controller.js         # Register, login, logout, current user profile
│   │   ├── github.controller.js       # GitHub App install redirect, OAuth callback, repo listing
│   │   ├── repositories.controller.js # Connect repo, list/get repos, trigger index, status, file tree
│   │   ├── conversations.controller.js# AI chat endpoint, list/get/delete conversations
│   │   ├── pullRequests.controller.js # List PRs, get PR details, trigger analysis, get reviews
│   │   └── webhooks.controller.js     # Receive and dispatch verified GitHub webhook events
│   ├── middleware/
│   │   ├── authenticate.js            # Verify Bearer JWT & check Redis logout denylist
│   │   ├── authorize.js               # Role & resource-ownership checks (anti-IDOR)
│   │   ├── validate.js                # Request body/query/params schema validation (Zod/Joi)
│   │   ├── verifyWebhook.js           # HMAC-SHA256 verification of X-Hub-Signature-256
│   │   ├── rateLimiter.js             # Express rate limiting backed by Redis / memory store
│   │   └── errorHandler.js            # 404 handler & global error-to-JSON formatter
│   ├── models/
│   │   ├── User.js                    # Collection: users
│   │   ├── Repository.js              # Collection: repositories
│   │   ├── Conversation.js            # Collection: conversations
│   │   ├── Message.js                 # Collection: messages
│   │   ├── IndexingJob.js             # Collection: indexing_jobs
│   │   ├── PullRequest.js             # Collection: pull_requests
│   │   └── Review.js                  # Collection: reviews
│   ├── routes/
│   │   ├── index.js                   # Mounts all /api/* sub-routers + /api/health
│   │   ├── auth.routes.js             # /api/auth/*
│   │   ├── github.routes.js           # /api/github/*
│   │   ├── repositories.routes.js     # /api/repositories/* (and nested pulls)
│   │   ├── ai.routes.js               # /api/ai/chat
│   │   ├── conversations.routes.js    # /api/conversations/*
│   │   ├── pullRequests.routes.js     # /api/pulls/*
│   │   └── webhooks.routes.js         # /api/webhooks/*
│   ├── services/
│   │   ├── github.service.js          # Octokit wrapper: installation tokens, trees, files, PR diffs
│   │   ├── ai.service.js              # Axios HTTP client proxying requests to Python FastAPI (:8000)
│   │   ├── queue.service.js           # BullMQ queue definitions & job enqueue helpers
│   │   └── repository.service.js      # Repo connection, ownership queries, status & tree helpers
│   ├── workers/
│   │   ├── index.js                   # Worker process entry point (boots DB, Redis, workers)
│   │   ├── indexingWorker.js          # Consumes 'repo-indexing' queue jobs
│   │   └── prAnalysisWorker.js        # Consumes 'pr-analysis' queue jobs
│   ├── utils/
│   │   ├── apiError.js                # Custom ApiError class with HTTP status & error code
│   │   ├── apiResponse.js             # Helper builders for standard success & paginated responses
│   │   ├── asyncHandler.js            # Express async wrapper forwarding errors to next(err)
│   │   ├── logger.js                  # Structured JSON logger (Pino/Winston) with log levels
│   │   └── constants.js               # Enums: job statuses, queue names, error codes, file filters
│   ├── app.js                         # Express app configuration, middleware pipeline, route mounting
│   └── server.js                      # HTTP server startup & graceful shutdown hooks
├── .env.example                       # Sample backend environment variables
└── package.json                       # Dependencies & npm scripts (dev, start, worker, lint, test)
```

---

## 2. Module Descriptions

### 2.1 `config/`

- **Purpose:** Centralize all runtime configuration, environment validation, and external infrastructure client connections (MongoDB, Redis, GitHub App).
- **Files & Responsibilities:**
  - `config.js`: Loads `.env` via `dotenv`, validates required variables (such as `JWT_SECRET`, `MONGODB_URI`, `REDIS_URL`), applies safe development defaults, and exports an immutable configuration object.
  - `db.js`: Connects Mongoose to `MONGODB_URI`, logs connection lifecycle events (`connected`, `error`, `disconnected`), and exports `connectDatabase()` / `disconnectDatabase()`.
  - `redis.js`: Creates an `ioredis` client using `REDIS_URL` with `maxRetriesPerRequest: null` (required by BullMQ) so queues, workers, rate limiters, and JWT denylists share reliable Redis access.
  - `github.js`: Initializes the `@octokit/app` `App` instance using `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY` (or file path), `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET`.

### 2.2 `controllers/`

- **Purpose:** Act as the thin HTTP adapter layer between Express routes and domain services. Controllers never contain raw database queries or direct Axios calls to Python.
- **Files & Responsibilities:**
  - `auth.controller.js`: Handles `register`, `login`, `logout`, and `getMe`. Hashes/verifies passwords (`bcryptjs`), issues signed JWTs, and writes revoked token IDs (`jti`) to Redis on logout.
  - `github.controller.js`: Builds the GitHub App installation/OAuth redirect URL, processes the OAuth callback (`code` + `installation_id`), persists the installation linkage on the `User` document, and lists accessible GitHub repositories.
  - `repositories.controller.js`: Handles listing connected repos with pagination/filtering, connecting a GitHub repo, retrieving repo details, triggering indexing jobs (`202 Accepted`), polling indexing status/progress, and fetching the repo file tree.
  - `conversations.controller.js`: Handles `POST /api/ai/chat` (creating or continuing a conversation, persisting user/assistant messages, calling `aiService`), listing user conversations, retrieving conversation message history, and deleting conversations.
  - `pullRequests.controller.js`: Lists synced PRs for a repository, returns PR metadata and diff summary, enqueues on-demand PR analysis jobs (`202 Accepted`), and returns stored AI review findings.
  - `webhooks.controller.js`: Inspects `X-GitHub-Event` (`pull_request`, `push`, `installation`) and `X-GitHub-Delivery`, updates minimal MongoDB state if needed, enqueues BullMQ jobs, and responds immediately with `202 Accepted`.

### 2.3 `middleware/`

- **Purpose:** Enforce security, input integrity, rate limits, and consistent error responses across all endpoints before requests reach controllers.
- **Files & Responsibilities:**
  - `rateLimiter.js`: Protects public and expensive routes (e.g., `/api/auth/*`, `/api/ai/chat`) against brute-force or LLM-flooding attacks using sliding-window limits (`429 Too Many Requests`).
  - `authenticate.js`: Extracts `Authorization: Bearer <token>`, verifies the JWT signature and expiry, checks the Redis token denylist (`revoked:<jti>`), loads the user (excluding `passwordHash`), and attaches `req.user`.
  - `authorize.js`: Provides role guards (`requireRole('user', 'admin')`) and resource-ownership middleware (e.g., verifying `repository.userId === req.user.id` or `conversation.userId === req.user.id`) to prevent Insecure Direct Object Reference (IDOR) vulnerabilities.
  - `validate.js`: Accepts Zod (or Joi) schemas for `{ body, query, params }`, strips unknown fields, and forwards structured `VALIDATION_ERROR` details to `errorHandler` on failure.
  - `verifyWebhook.js`: Verifies GitHub's `X-Hub-Signature-256` header against `req.rawBody` using HMAC-SHA256 and `crypto.timingSafeEqual`. Must run on the unparsed raw request buffer.
  - `errorHandler.js`: Converts `ApiError`, Mongoose errors, JWT errors, and unexpected exceptions into the standard error JSON envelope.

### 2.4 `models/`

- **Purpose:** Define Mongoose schemas, field constraints, relationships, and indexes for the **7 MongoDB collections** (see `03-DATABASE-SCHEMA.md` for full field-level DDL).
- **Files & Responsibilities:**
  - `User.js` (`users` collection): Stores `name`, `email`, `passwordHash`, `role` (`'user' | 'admin'`), `avatarUrl`, `githubId`, `githubUsername`, and `githubInstallations` (array of `{ installationId, accountLogin, accountType }`).
  - `Repository.js` (`repositories` collection): Stores `userId`, `githubId`, `owner`, `name`, `fullName`, `defaultBranch`, `language`, `isPrivate`, `installationId`, `status` (`'pending' | 'indexing' | 'indexed' | 'failed'`), `lastIndexedAt`, `lastCommitSha`, and `stats` (`fileCount`, `chunkCount`).
  - `Conversation.js` (`conversations` collection): Stores `userId`, `repositoryId`, `title`, `messageCount`, and `lastMessageAt`. Indexed on `{ userId: 1, updatedAt: -1 }`.
  - `Message.js` (`messages` collection): Stores `conversationId`, `role` (`'user' | 'assistant'`), `content`, `citations` (`[{ filePath, symbolName, startLine, endLine, score }]`), `modelUsed`, and `latencyMs`. Indexed on `{ conversationId: 1, createdAt: 1 }`.
  - `IndexingJob.js` (`indexing_jobs` collection): Tracks BullMQ job lifecycle: `repositoryId`, `userId`, `bullJobId`, `status` (`'queued' | 'processing' | 'completed' | 'failed'`), `progress` (`0–100`), `stage` (`'fetching_files' | 'chunking_embedding' | 'finalizing'`), `filesProcessed`, `chunksCreated`, `errorMessage`, `startedAt`, and `completedAt`.
  - `PullRequest.js` (`pull_requests` collection): Stores `repositoryId`, `githubPrId`, `prNumber`, `title`, `description`, `author`, `state` (`'open' | 'closed' | 'merged'`), `baseBranch`, `headBranch`, `headSha`, `changedFilesCount`, `additions`, `deletions`, and `reviewStatus` (`'pending' | 'analyzing' | 'reviewed' | 'failed'`).
  - `Review.js` (`reviews` collection): Stores `pullRequestId`, `repositoryId`, `headSha`, `summary`, `riskLevel` (`'low' | 'medium' | 'high' | 'critical'`), `findings` (`[{ severity, category, filePath, line, title, description, suggestion }]`), `modelUsed`, `postedToGithub`, and `createdAt`.

### 2.5 `routes/`

- **Purpose:** Organize URL paths cleanly by domain resource and compose the exact middleware chain per endpoint.
- **Files & Responsibilities:**
  - `index.js`: Exposes `GET /api/health` and mounts `/auth`, `/github`, `/repositories`, `/ai`, `/conversations`, `/pulls`, and `/webhooks` under `/api`.
  - `auth.routes.js`: Public registration/login routes with strict rate limiting; protected logout and profile routes.
  - `github.routes.js`: GitHub App installation initiation, OAuth callback, and accessible repository discovery.
  - `repositories.routes.js`: Connected repository CRUD, indexing triggers, status polling, file tree retrieval, and nested `/:id/pulls` listing.
  - `ai.routes.js`: `POST /api/ai/chat` with `authenticate`, repository ownership validation, and AI-specific rate limiting.
  - `conversations.routes.js`: Conversation history listing, single-thread retrieval with messages, and deletion.
  - `pullRequests.routes.js`: PR detail retrieval, manual analysis trigger, and review history retrieval.
  - `webhooks.routes.js`: Unauthenticated external endpoint (`POST /api/webhooks/github`) protected by `verifyWebhook` instead of `authenticate`.

### 2.6 `services/`

- **Purpose:** Implement core business logic and external service integrations cleanly separated from Express `req`/`res` objects.
- **Files & Responsibilities:**
  - `github.service.js`: Generates GitHub App installation access tokens via Octokit; lists repositories accessible to an installation; fetches recursive Git trees; downloads source file contents while filtering binaries, lockfiles, and ignored directories (`node_modules`, `.git`, `dist`); fetches PR metadata and unified diffs; and optionally posts PR summary comments.
  - `ai.service.js`: Encapsulates an `axios` client pointed at `config.aiServiceUrl` (`http://ai-service:8000`). Exposes `indexRepository()`, `queryCodebase()`, `analyzePullRequest()`, and `checkHealth()`. Translates FastAPI HTTP/network errors into structured `ApiError` instances.
  - `queue.service.js`: Instantiates BullMQ `Queue` objects for `repo-indexing` and `pr-analysis` using `redis.js`, configures retry policies (exponential backoff), and provides `enqueueRepoIndexing()` and `enqueuePrAnalysis()`.
  - `repository.service.js`: Coordinates connecting repositories, verifying user ownership, validating state transitions (preventing duplicate concurrent indexing jobs), fetching cached or live repository file trees, and building status summaries from `Repository` + `IndexingJob`.

### 2.7 `workers/`

- **Purpose:** Execute CPU-, network-, and LLM-intensive background jobs asynchronously without blocking the Express event loop. See `07-BACKGROUND-JOBS-AND-QUEUES.md` for retry, dead-letter, and scaling details.
- **Files & Responsibilities:**
  - `index.js`: Bootstraps MongoDB and Redis connections, instantiates both BullMQ workers, and handles `SIGTERM`/`SIGINT` graceful shutdown so in-flight jobs complete cleanly.
  - `indexingWorker.js`: Listens to the `repo-indexing` queue. Updates `IndexingJob` progress (`10%` fetching -> `40%` sending to AI service -> `100%` done), fetches source files via `github.service.js`, calls `aiService.indexRepository()`, and updates `Repository.status` to `indexed` (or `failed` on final retry exhaustion).
  - `prAnalysisWorker.js`: Listens to the `pr-analysis` queue. Fetches PR diff & changed files via `github.service.js`, calls `aiService.analyzePullRequest()`, writes a new `Review` document, updates `PullRequest.reviewStatus` to `reviewed`, and optionally posts a GitHub PR comment.

### 2.8 `utils/`

- **Purpose:** Provide small, zero-side-effect shared primitives used across every module.
- **Files & Responsibilities:**
  - `apiError.js`: `ApiError` subclass of `Error` holding `statusCode`, `code`, `details`, and `isOperational`.
  - `apiResponse.js`: `sendSuccess(res, { statusCode, data, message, pagination })` ensuring all controllers emit the exact same JSON envelope.
  - `asyncHandler.js`: Higher-order function wrapping `async (req, res, next)` controllers so rejected promises automatically pass to `next(err)`.
  - `logger.js`: Configured structured logger emitting JSON logs in production and pretty-printed logs in development, automatically redacting sensitive keys (`password`, `token`, `authorization`).
  - `constants.js`: Shared constants for queue names (`QUEUES.REPO_INDEXING`, `QUEUES.PR_ANALYSIS`), ignored file extensions/paths, max file sizes, and error codes.

---

## 3. Complete API Reference

All endpoints below are prefixed with `/api` (except where noted) and return JSON formatted according to [Section 4: Standard Response Format](#4-standard-response-format).

> **Authentication Header:** Protected endpoints require `Authorization: Bearer <jwt_token>`.  
> **Pagination Query Params:** List endpoints accept `?page=1&limit=20` (`limit` capped at `100`).

---

### 3.1 Authentication APIs

#### `POST /api/auth/register`

- **Purpose:** Create a new developer account and return an initial session JWT.
- **Auth Required:** No (Public)
- **Request Body:**
  ```json
  {
    "name": "Maya Lin",
    "email": "maya@example.com",
    "password": "StrongPassword123!"
  }
  ```
  - **Validation Rules:**
    - `name`: `string`, required, trimmed, `2–80` characters.
    - `email`: `string`, required, valid email format, normalized to lowercase.
    - `password`: `string`, required, `8–128` characters (must contain at least 1 letter and 1 number).
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "665f1001a1b2c3d4e5f60001",
        "name": "Maya Lin",
        "email": "maya@example.com",
        "role": "user",
        "githubConnected": false,
        "createdAt": "2026-11-26T14:30:00.000Z"
      },
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    },
    "message": "Account created successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`VALIDATION_ERROR`) — Invalid email format or weak password.
  - `409 Conflict` (`EMAIL_ALREADY_EXISTS`) — An account with this email already exists.
  - `429 Too Many Requests` (`RATE_LIMITED`) — Registration rate limit exceeded.

---

#### `POST /api/auth/login`

- **Purpose:** Authenticate an existing user by email and password and issue a JWT.
- **Auth Required:** No (Public)
- **Request Body:**
  ```json
  {
    "email": "maya@example.com",
    "password": "StrongPassword123!"
  }
  ```
  - **Validation Rules:**
    - `email`: `string`, required, valid email.
    - `password`: `string`, required, non-empty string.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "665f1001a1b2c3d4e5f60001",
        "name": "Maya Lin",
        "email": "maya@example.com",
        "role": "user",
        "githubConnected": true,
        "githubUsername": "mayalin-dev"
      },
      "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
    },
    "message": "Login successful"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`VALIDATION_ERROR`) — Missing or malformed credentials.
  - `401 Unauthorized` (`INVALID_CREDENTIALS`) — Email not found or password mismatch.
  - `429 Too Many Requests` (`RATE_LIMITED`) — Too many failed login attempts.

---

#### `POST /api/auth/logout`

- **Purpose:** Invalidate the caller's current JWT so it cannot be reused before natural expiration.
- **Auth Required:** Yes (`user` or `admin`)
- **Implementation Note:** Because JWTs are stateless, `logout` extracts the token's unique `jti` (JWT ID) and remaining TTL (`exp - now`) and stores `revoked:<jti>` in Redis with an automatic expiry (`EX`). `authenticate.js` rejects any token whose `jti` exists in Redis.
- **Request Body:** None
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": null,
    "message": "Logged out successfully"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` (`UNAUTHORIZED`) — Missing, expired, or already-revoked JWT.

---

#### `GET /api/auth/me`

- **Purpose:** Return the currently authenticated user's profile and linked GitHub installation summary.
- **Auth Required:** Yes (`user` or `admin`)
- **Request Params / Query / Body:** None
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "665f1001a1b2c3d4e5f60001",
        "name": "Maya Lin",
        "email": "maya@example.com",
        "role": "user",
        "avatarUrl": "https://avatars.githubusercontent.com/u/1234567",
        "githubConnected": true,
        "githubUsername": "mayalin-dev",
        "githubInstallations": [
          {
            "installationId": 50918273,
            "accountLogin": "mayalin-dev",
            "accountType": "User"
          }
        ],
        "createdAt": "2026-11-26T14:30:00.000Z"
      }
    },
    "message": "User profile retrieved"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` (`UNAUTHORIZED`) — Invalid, missing, or revoked JWT.
  - `404 Not Found` (`USER_NOT_FOUND`) — User record no longer exists in MongoDB.

---

### 3.2 GitHub APIs

#### `GET /api/github/install`

- **Purpose:** Initiate the GitHub App installation and user-authorization flow by redirecting the browser to GitHub.
- **Auth Required:** Yes (`user` or `admin`)
- **Request Query:**
  - `redirectTo` (`string`, optional): Relative frontend path to return to after callback (defaults to `/app/repositories`). Must be validated against an allowlist to prevent open redirects.
- **Behavior:** Generates a cryptographically random `state` token stored in Redis (`github_oauth_state:<state>` -> `{ userId, redirectTo }`, TTL 10 minutes), then responds with `302 Found` redirecting to `https://github.com/apps/<app-slug>/installations/new?state=<state>`.
- **Success Response (`302 Found`):** Redirect to GitHub App installation URL.
- **Error Responses:**
  - `401 Unauthorized` (`UNAUTHORIZED`) — Caller is not authenticated.
  - `400 Bad Request` (`VALIDATION_ERROR`) — Invalid `redirectTo` path.

---

#### `GET /api/github/callback`

- **Purpose:** Handle GitHub's redirect callback after a user installs or authorizes the GitHub App, link the `installation_id` to the user, and persist OAuth metadata.
- **Auth Required:** No (Public callback validated via signed/Redis-backed `state` parameter)
- **Request Query:**
  - `code` (`string`, optional): GitHub OAuth temporary authorization code (present when user-to-server OAuth is requested on install).
  - `installation_id` (`number` / integer string, required): GitHub App installation ID created/updated by the user.
  - `setup_action` (`string`, optional): `'install' | 'update' | 'request'`.
  - `state` (`string`, required): CSRF protection token matching the stored Redis state.
- **Behavior:**
  1. Verifies `state` exists in Redis and retrieves `{ userId, redirectTo }`, deleting the single-use state key.
  2. If `code` is present, exchanges it with GitHub (`POST https://github.com/login/oauth/access_token`) to retrieve the GitHub user identity (`githubId`, `githubUsername`, `avatarUrl`).
  3. Verifies installation details via Octokit App JWT and appends/updates `installationId` on the `User` document.
  4. Redirects browser (`302 Found`) back to `${FRONTEND_URL}${redirectTo}?github=connected`.
- **Success Response (`302 Found`):** Redirects to the React frontend workspace.
- **Error Responses:**
  - `400 Bad Request` (`INVALID_OAUTH_STATE`) — Missing or expired `state` or `installation_id`.
  - `502 Bad Gateway` (`GITHUB_API_ERROR`) — Failed to exchange OAuth code or verify installation with GitHub.

---

#### `GET /api/github/repositories`

- **Purpose:** Fetch the live list of GitHub repositories accessible through the user's linked GitHub App installation(s), indicating which ones are already connected in `Git-Analyzer`.
- **Auth Required:** Yes (`user` or `admin`)
- **Request Query:**
  - `page` (`integer`, optional, default `1`, min `1`)
  - `limit` (`integer`, optional, default `20`, `1–100`)
  - `installationId` (`integer`, optional): Filter by a specific installation owned by the user.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "repositories": [
        {
          "githubId": 847291034,
          "name": "express-starter",
          "fullName": "mayalin-dev/express-starter",
          "owner": "mayalin-dev",
          "defaultBranch": "main",
          "language": "TypeScript",
          "isPrivate": false,
          "installationId": 50918273,
          "htmlUrl": "https://github.com/mayalin-dev/express-starter",
          "alreadyConnected": true,
          "connectedRepoId": "665f1a9c2e8b4d0012a4b710"
        }
      ]
    },
    "message": "GitHub repositories fetched successfully",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 14,
      "pages": 1
    }
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` (`UNAUTHORIZED`) — Missing or invalid JWT.
  - `400 Bad Request` (`GITHUB_NOT_CONNECTED`) — User has not installed/linked the GitHub App yet.
  - `502 Bad Gateway` (`GITHUB_API_ERROR`) — GitHub API returned an error or installation was revoked.

---

### 3.3 Repository APIs

#### `GET /api/repositories`

- **Purpose:** List repositories connected by the authenticated user, with pagination and filtering.
- **Auth Required:** Yes (`user` or `admin`)
- **Request Query:**
  - `page` (`integer`, optional, default `1`, min `1`)
  - `limit` (`integer`, optional, default `20`, `1–100`)
  - `status` (`string`, optional): `'pending' | 'indexing' | 'indexed' | 'failed'`
  - `language` (`string`, optional): Case-insensitive primary language filter (e.g., `TypeScript`, `Python`)
  - `search` (`string`, optional): Substring match on `fullName` (escaped regex)
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "repositories": [
        {
          "id": "665f1a9c2e8b4d0012a4b710",
          "githubId": 847291034,
          "fullName": "mayalin-dev/express-starter",
          "owner": "mayalin-dev",
          "name": "express-starter",
          "defaultBranch": "main",
          "language": "TypeScript",
          "isPrivate": false,
          "status": "indexed",
          "lastIndexedAt": "2026-11-26T15:02:10.000Z",
          "lastCommitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
          "stats": {
            "fileCount": 64,
            "chunkCount": 312
          }
        }
      ]
    },
    "message": "Repositories retrieved successfully",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "pages": 1
    }
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` (`UNAUTHORIZED`)
  - `400 Bad Request` (`VALIDATION_ERROR`) — Invalid `status` enum or negative `page`.

---

#### `POST /api/repositories/connect`

- **Purpose:** Register a GitHub repository in MongoDB so it can be indexed, queried via RAG, and monitored for PR reviews.
- **Auth Required:** Yes (`user` or `admin`)
- **Request Body:**
  ```json
  {
    "githubId": 847291034,
    "fullName": "mayalin-dev/express-starter",
    "installationId": 50918273,
    "defaultBranch": "main",
    "autoIndex": true
  }
  ```
  - **Validation Rules:**
    - `githubId`: `integer`, required, positive.
    - `fullName`: `string`, required, pattern `^[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+$`.
    - `installationId`: `integer`, required, must belong to `req.user.githubInstallations`.
    - `defaultBranch`: `string`, optional (fetched from GitHub if omitted).
    - `autoIndex`: `boolean`, optional, default `false` (if `true`, immediately enqueues an indexing job).
- **Success Response (`201 Created`):**
  ```json
  {
    "success": true,
    "data": {
      "repository": {
        "id": "665f1a9c2e8b4d0012a4b710",
        "githubId": 847291034,
        "fullName": "mayalin-dev/express-starter",
        "owner": "mayalin-dev",
        "name": "express-starter",
        "defaultBranch": "main",
        "installationId": 50918273,
        "status": "pending",
        "createdAt": "2026-11-26T14:55:00.000Z"
      },
      "indexingJobId": null
    },
    "message": "Repository connected successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`VALIDATION_ERROR`) — Invalid repository format or missing fields.
  - `403 Forbidden` (`FORBIDDEN`) — User does not own the supplied `installationId` or installation lacks access to the repo.
  - `409 Conflict` (`REPOSITORY_ALREADY_CONNECTED`) — Repository is already connected for this user.

---

#### `GET /api/repositories/:id`

- **Purpose:** Retrieve full metadata, indexing stats, and latest job summary for a single connected repository.
- **Auth Required:** Yes (`user` owning the repo, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Valid MongoDB `ObjectId`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "repository": {
        "id": "665f1a9c2e8b4d0012a4b710",
        "githubId": 847291034,
        "fullName": "mayalin-dev/express-starter",
        "owner": "mayalin-dev",
        "name": "express-starter",
        "defaultBranch": "main",
        "language": "TypeScript",
        "isPrivate": false,
        "status": "indexed",
        "lastIndexedAt": "2026-11-26T15:02:10.000Z",
        "lastCommitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
        "stats": {
          "fileCount": 64,
          "chunkCount": 312
        }
      }
    },
    "message": "Repository retrieved successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`INVALID_ID`) — Malformed MongoDB `ObjectId`.
  - `403 Forbidden` (`FORBIDDEN`) — Repository belongs to another user.
  - `404 Not Found` (`REPOSITORY_NOT_FOUND`) — No repository found with `:id`.

---

#### `POST /api/repositories/:id/index`

- **Purpose:** Start an asynchronous BullMQ job to fetch repository source files, chunk them by AST/symbols, generate embeddings, and store vectors in Qdrant.
- **Auth Required:** Yes (`user` owning the repo, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Valid MongoDB `ObjectId`.
- **Request Body (Optional):**
  ```json
  {
    "branch": "main",
    "forceReindex": false
  }
  ```
  - `branch`: `string`, optional (defaults to `repository.defaultBranch`).
  - `forceReindex`: `boolean`, optional, default `false`.
- **Success Response (`202 Accepted`):**
  ```json
  {
    "success": true,
    "data": {
      "jobId": "665f1d22c8a1000012b90111",
      "repositoryId": "665f1a9c2e8b4d0012a4b710",
      "status": "queued",
      "branch": "main"
    },
    "message": "Repository indexing job queued"
  }
  ```
- **Error Responses:**
  - `403 Forbidden` (`FORBIDDEN`) — User does not own this repository.
  - `404 Not Found` (`REPOSITORY_NOT_FOUND`)
  - `409 Conflict` (`INDEXING_IN_PROGRESS`) — An indexing job for this repository is already `queued` or `processing`.

---

#### `GET /api/repositories/:id/status`

- **Purpose:** Poll the current indexing state, progress percentage (`0–100`), processing stage, and error details (used by TanStack Query polling on the frontend).
- **Auth Required:** Yes (`user` owning the repo, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Valid MongoDB `ObjectId`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "repositoryId": "665f1a9c2e8b4d0012a4b710",
      "repositoryStatus": "indexing",
      "latestJob": {
        "jobId": "665f1d22c8a1000012b90111",
        "status": "processing",
        "progress": 65,
        "stage": "chunking_embedding",
        "filesProcessed": 42,
        "totalFiles": 64,
        "chunksCreated": 210,
        "errorMessage": null,
        "startedAt": "2026-11-26T15:00:05.000Z",
        "completedAt": null
      }
    },
    "message": "Indexing status retrieved"
  }
  ```
- **Error Responses:**
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`REPOSITORY_NOT_FOUND`)

---

#### `GET /api/repositories/:id/files`

- **Purpose:** Return the repository's file and directory tree (or a specific subdirectory when `?path=` is supplied) via GitHub's Git Trees / Contents API.
- **Auth Required:** Yes (`user` owning the repo, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Valid MongoDB `ObjectId`.
- **Request Query:**
  - `path` (`string`, optional, default `""`): Subtree path (e.g., `src/middleware`). Must not contain `..` path traversal segments.
  - `ref` (`string`, optional): Branch or commit SHA (defaults to `repository.defaultBranch`).
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "repositoryId": "665f1a9c2e8b4d0012a4b710",
      "ref": "main",
      "path": "src/middleware",
      "entries": [
        {
          "name": "authenticate.ts",
          "path": "src/middleware/authenticate.ts",
          "type": "file",
          "size": 1842,
          "sha": "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
        },
        {
          "name": "validators",
          "path": "src/middleware/validators",
          "type": "dir",
          "size": 0,
          "sha": "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
        }
      ]
    },
    "message": "Repository file tree retrieved"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`VALIDATION_ERROR`) — Invalid path traversal sequence.
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`REPOSITORY_NOT_FOUND` or `PATH_NOT_FOUND`)
  - `502 Bad Gateway` (`GITHUB_API_ERROR`)

---

### 3.4 AI Conversation APIs

#### `POST /api/ai/chat`

- **Purpose:** Ask a natural-language question about an indexed repository. Creates a new conversation if `conversationId` is omitted, persists both user and assistant messages in MongoDB, and returns the grounded RAG answer with file/line citations.
- **Auth Required:** Yes (`user` owning the repo, or `admin`)
- **Request Body:**
  ```json
  {
    "repositoryId": "665f1a9c2e8b4d0012a4b710",
    "message": "How does the authentication middleware verify JWTs?",
    "conversationId": "665f2001e8b4d0012a4b9001"
  }
  ```
  - **Validation Rules:**
    - `repositoryId`: `string` (`ObjectId`), required.
    - `message`: `string`, required, trimmed, `1–4000` characters.
    - `conversationId`: `string` (`ObjectId`), optional. If provided, must belong to `req.user.id` and match `repositoryId`.
- **Behavior:**
  1. Verifies the repository exists, belongs to `req.user.id`, and has `status === 'indexed'`.
  2. Finds existing `Conversation` or creates a new one (auto-titling from the first 60 characters of `message`).
  3. Saves the user's `Message` in MongoDB and loads the last `N` turns (e.g., 6 messages) as context history.
  4. Calls `aiService.queryCodebase()` (`POST http://ai-service:8000/api/v1/query`).
  5. Saves the assistant's `Message` with `citations`, `modelUsed`, and `latencyMs`, updates `Conversation.lastMessageAt`, and returns the response.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "conversationId": "665f2001e8b4d0012a4b9001",
      "messageId": "665f2005e8b4d0012a4b9008",
      "answer": "JWTs are verified in `authenticate.ts` by extracting the Bearer token from the `Authorization` header, verifying the signature with `JWT_SECRET`, and checking Redis for revoked token IDs (`jti`).",
      "citations": [
        {
          "filePath": "src/middleware/authenticate.ts",
          "symbolName": "authenticate",
          "startLine": 14,
          "endLine": 48,
          "score": 0.91
        }
      ],
      "modelUsed": "ollama/llama3.1:8b",
      "latencyMs": 1380
    },
    "message": "Answer generated successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`VALIDATION_ERROR` or `REPOSITORY_NOT_INDEXED`) — Empty message or repository has not been indexed yet.
  - `403 Forbidden` (`FORBIDDEN`) — User does not own the repository or conversation.
  - `404 Not Found` (`REPOSITORY_NOT_FOUND` or `CONVERSATION_NOT_FOUND`)
  - `502 Bad Gateway` / `504 Gateway Timeout` (`AI_SERVICE_ERROR`) — Python AI service unavailable or LLM timed out.

---

#### `GET /api/conversations`

- **Purpose:** List the authenticated user's codebase chat conversations, ordered by most recently active.
- **Auth Required:** Yes (`user` or `admin`)
- **Request Query:**
  - `page` (`integer`, optional, default `1`)
  - `limit` (`integer`, optional, default `20`, `1–100`)
  - `repositoryId` (`string`, optional): Filter conversations for a specific repository.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "conversations": [
        {
          "id": "665f2001e8b4d0012a4b9001",
          "repositoryId": "665f1a9c2e8b4d0012a4b710",
          "repositoryName": "mayalin-dev/express-starter",
          "title": "How does the authentication middleware verify JWTs?",
          "messageCount": 4,
          "lastMessageAt": "2026-11-26T15:10:22.000Z",
          "createdAt": "2026-11-26T15:08:00.000Z"
        }
      ]
    },
    "message": "Conversations retrieved successfully",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 5,
      "pages": 1
    }
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` (`UNAUTHORIZED`)
  - `400 Bad Request` (`VALIDATION_ERROR`) — Invalid `repositoryId` format.

---

#### `GET /api/conversations/:id`

- **Purpose:** Retrieve a single conversation along with its chronological message thread and code citations.
- **Auth Required:** Yes (`user` owning the conversation, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Valid MongoDB `ObjectId`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "conversation": {
        "id": "665f2001e8b4d0012a4b9001",
        "repositoryId": "665f1a9c2e8b4d0012a4b710",
        "title": "How does the authentication middleware verify JWTs?",
        "createdAt": "2026-11-26T15:08:00.000Z",
        "messages": [
          {
            "id": "665f2005e8b4d0012a4b9007",
            "role": "user",
            "content": "How does the authentication middleware verify JWTs?",
            "citations": [],
            "createdAt": "2026-11-26T15:08:00.000Z"
          },
          {
            "id": "665f2005e8b4d0012a4b9008",
            "role": "assistant",
            "content": "JWTs are verified in `authenticate.ts`...",
            "citations": [
              {
                "filePath": "src/middleware/authenticate.ts",
                "symbolName": "authenticate",
                "startLine": 14,
                "endLine": 48,
                "score": 0.91
              }
            ],
            "modelUsed": "ollama/llama3.1:8b",
            "createdAt": "2026-11-26T15:08:02.000Z"
          }
        ]
      }
    },
    "message": "Conversation retrieved successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`INVALID_ID`)
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`CONVERSATION_NOT_FOUND`)

---

#### `DELETE /api/conversations/:id`

- **Purpose:** Permanently delete a conversation and all associated `messages` documents.
- **Auth Required:** Yes (`user` owning the conversation, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Valid MongoDB `ObjectId`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "deletedConversationId": "665f2001e8b4d0012a4b9001",
      "deletedMessagesCount": 4
    },
    "message": "Conversation deleted successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`INVALID_ID`)
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`CONVERSATION_NOT_FOUND`)

---

### 3.5 Pull Request APIs

#### `GET /api/repositories/:id/pulls`

- **Purpose:** List pull requests synced from GitHub (via webhooks or on-demand sync) for a connected repository.
- **Auth Required:** Yes (`user` owning the repo, or `admin`)
- **Request Params:**
  - `id` (`string`, required): Repository `ObjectId`.
- **Request Query:**
  - `page` (`integer`, optional, default `1`)
  - `limit` (`integer`, optional, default `20`, `1–100`)
  - `state` (`string`, optional): `'open' | 'closed' | 'merged'`
  - `sync` (`boolean`, optional, default `false`): If `true`, refreshes open PR metadata from GitHub before returning.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "pullRequests": [
        {
          "id": "665f3001e8b4d0012a4bc101",
          "repositoryId": "665f1a9c2e8b4d0012a4b710",
          "prNumber": 42,
          "title": "feat: add Redis rate limiter to auth endpoints",
          "author": "mayalin-dev",
          "state": "open",
          "baseBranch": "main",
          "headBranch": "feat/rate-limiter",
          "headSha": "c4ca4238a0b923820dcc509a6f75849b",
          "changedFilesCount": 5,
          "additions": 148,
          "deletions": 19,
          "reviewStatus": "reviewed",
          "updatedAt": "2026-11-26T15:20:00.000Z"
        }
      ]
    },
    "message": "Pull requests retrieved successfully",
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "pages": 1
    }
  }
  ```
- **Error Responses:**
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`REPOSITORY_NOT_FOUND`)

---

#### `GET /api/pulls/:id`

- **Purpose:** Retrieve detailed metadata for a single pull request, including branch refs, diff stats, and latest review status.
- **Auth Required:** Yes (`user` owning the parent repository, or `admin`)
- **Request Params:**
  - `id` (`string`, required): PullRequest `ObjectId`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "pullRequest": {
        "id": "665f3001e8b4d0012a4bc101",
        "repositoryId": "665f1a9c2e8b4d0012a4b710",
        "prNumber": 42,
        "title": "feat: add Redis rate limiter to auth endpoints",
        "description": "Adds sliding-window rate limiting to /api/auth/login and /api/auth/register.",
        "author": "mayalin-dev",
        "state": "open",
        "baseBranch": "main",
        "headBranch": "feat/rate-limiter",
        "headSha": "c4ca4238a0b923820dcc509a6f75849b",
        "changedFilesCount": 5,
        "additions": 148,
        "deletions": 19,
        "reviewStatus": "reviewed",
        "htmlUrl": "https://github.com/mayalin-dev/express-starter/pull/42"
      }
    },
    "message": "Pull request retrieved successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`INVALID_ID`)
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`PULL_REQUEST_NOT_FOUND`)

---

#### `POST /api/pulls/:id/analyze`

- **Purpose:** Enqueue an asynchronous BullMQ job to fetch the PR's diff from GitHub, retrieve related codebase context from Qdrant, and generate an AI code review.
- **Auth Required:** Yes (`user` owning the parent repository, or `admin`)
- **Request Params:**
  - `id` (`string`, required): PullRequest `ObjectId`.
- **Request Body (Optional):**
  ```json
  {
    "postCommentToGithub": false
  }
  ```
  - `postCommentToGithub`: `boolean`, optional, default `false`.
- **Success Response (`202 Accepted`):**
  ```json
  {
    "success": true,
    "data": {
      "jobId": "pr-analysis:665f3001e8b4d0012a4bc101:1732634400",
      "pullRequestId": "665f3001e8b4d0012a4bc101",
      "status": "queued"
    },
    "message": "Pull request analysis job queued"
  }
  ```
- **Error Responses:**
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`PULL_REQUEST_NOT_FOUND`)
  - `409 Conflict` (`ANALYSIS_IN_PROGRESS`) — An analysis job is already running for this PR commit SHA.

---

#### `GET /api/pulls/:id/reviews`

- **Purpose:** Retrieve all AI-generated review reports for a pull request (ordered newest first so re-runs after new commits are preserved).
- **Auth Required:** Yes (`user` owning the parent repository, or `admin`)
- **Request Params:**
  - `id` (`string`, required): PullRequest `ObjectId`.
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "reviews": [
        {
          "id": "665f3501e8b4d0012a4bd202",
          "pullRequestId": "665f3001e8b4d0012a4bc101",
          "headSha": "c4ca4238a0b923820dcc509a6f75849b",
          "summary": "Implements Redis-backed rate limiting cleanly on auth routes, with one fail-open edge case when Redis disconnects.",
          "riskLevel": "medium",
          "findings": [
            {
              "severity": "warning",
              "category": "reliability",
              "filePath": "src/middleware/rateLimiter.ts",
              "line": 28,
              "title": "Unhandled Redis store timeout falls back silently",
              "description": "If Redis is temporarily unreachable, passOnStoreError is false by default and may return 500 on all login attempts.",
              "suggestion": "Set passOnStoreError: true or wrap store calls with a graceful in-memory fallback and structured warning log."
            }
          ],
          "modelUsed": "ollama/llama3.1:8b",
          "postedToGithub": false,
          "createdAt": "2026-11-26T15:22:14.000Z"
        }
      ]
    },
    "message": "Pull request reviews retrieved successfully"
  }
  ```
- **Error Responses:**
  - `400 Bad Request` (`INVALID_ID`)
  - `403 Forbidden` (`FORBIDDEN`)
  - `404 Not Found` (`PULL_REQUEST_NOT_FOUND`)

---

### 3.6 Webhook APIs

#### `POST /api/webhooks/github`

- **Purpose:** Receive real-time repository events (`pull_request`, `push`, `installation`) from GitHub, verify authenticity, and dispatch background jobs.
- **Auth Required:** No JWT (`verifyWebhook` middleware validates HMAC-SHA256 signature via `X-Hub-Signature-256`)
- **Required Headers:**
  - `X-Hub-Signature-256`: `sha256=<64-char-hex-digest>`
  - `X-GitHub-Event`: e.g., `pull_request`, `push`, `installation`, `ping`
  - `X-GitHub-Delivery`: UUID identifying the webhook delivery (used for idempotency logging)
- **Request Body (Example `pull_request` event):**
  ```json
  {
    "action": "opened",
    "number": 42,
    "installation": { "id": 50918273 },
    "repository": {
      "id": 847291034,
      "full_name": "mayalin-dev/express-starter",
      "default_branch": "main"
    },
    "pull_request": {
      "id": 199827361,
      "number": 42,
      "title": "feat: add Redis rate limiter to auth endpoints",
      "state": "open",
      "user": { "login": "mayalin-dev" },
      "base": { "ref": "main" },
      "head": { "ref": "feat/rate-limiter", "sha": "c4ca4238a0b923820dcc509a6f75849b" }
    }
  }
  ```
- **Event Handling:**
  - `ping`: Returns `200 OK` `{ received: true }`.
  - `pull_request` (`opened`, `synchronize`, `reopened`): Upserts `PullRequest` document in MongoDB and enqueues a `pr-analysis` BullMQ job.
  - `push` (matching `repository.defaultBranch`): Enqueues an incremental/refresh `repo-indexing` job if the repository is connected.
  - `installation` (`deleted`): Marks linked installation inactive on matching `User` documents.
- **Success Response (`202 Accepted`):**
  ```json
  {
    "success": true,
    "data": {
      "deliveryId": "72d3162e-cc78-11ee-8b4d-0242ac120002",
      "event": "pull_request",
      "action": "opened",
      "queued": true
    },
    "message": "Webhook accepted for processing"
  }
  ```
- **Error Responses:**
  - `401 Unauthorized` (`INVALID_WEBHOOK_SIGNATURE`) — Missing or invalid `X-Hub-Signature-256` signature.
  - `400 Bad Request` (`INVALID_WEBHOOK_PAYLOAD`) — Missing required GitHub event headers or malformed JSON.

---

## 4. Standard Response Format

Every endpoint in the Node.js backend returns a predictable JSON envelope so the frontend (`TanStack Query` + Axios interceptors) can parse data, pagination, and errors uniformly.

### Success Response Envelope

```json
{
  "success": true,
  "data": {
    "repository": {
      "id": "665f1a9c2e8b4d0012a4b710",
      "fullName": "mayalin-dev/express-starter"
    }
  },
  "message": "Operation successful",
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "pages": 3
  }
}
```

- `success`: Always `true` on `2xx` responses.
- `data`: Object containing the requested resource(s), or `null` when no payload is needed (e.g., `logout`).
- `message`: Human-readable status summary.
- `pagination`: Included **only** on paginated list endpoints (`GET /api/repositories`, `GET /api/github/repositories`, `GET /api/conversations`, `GET /api/repositories/:id/pulls`).

### Error Response Envelope

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "field": "email",
        "issue": "Must be a valid email address"
      },
      {
        "field": "password",
        "issue": "Password must be at least 8 characters long"
      }
    ]
  }
}
```

### Standard Application Error Codes

| HTTP Status | `error.code` | When Returned |
| :--- | :--- | :--- |
| `400` | `VALIDATION_ERROR` | Body, query, or param failed schema validation |
| `400` | `INVALID_ID` | Malformed MongoDB `ObjectId` in route parameter |
| `401` | `UNAUTHORIZED` | Missing, expired, malformed, or revoked JWT |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password during login |
| `401` | `INVALID_WEBHOOK_SIGNATURE` | Failed `X-Hub-Signature-256` verification |
| `403` | `FORBIDDEN` | Authenticated user lacks role or resource ownership |
| `404` | `NOT_FOUND` | Endpoint or requested resource (`*_NOT_FOUND`) does not exist |
| `409` | `CONFLICT` | Duplicate email/repo or concurrent indexing/analysis job |
| `429` | `RATE_LIMITED` | Too many requests from IP or user |
| `502` | `EXTERNAL_SERVICE_ERROR` | GitHub API or Python AI service returned an error |
| `504` | `AI_SERVICE_TIMEOUT` | Python AI service/LLM exceeded request timeout |
| `500` | `INTERNAL_ERROR` | Unhandled server exception (stack trace hidden in prod) |

---

## 5. Middleware Pipeline

Express processes middleware **strictly in the order registered** in `backend/src/app.js`. Notice the intentional ordering: rate limiting and CORS execute before heavy body parsing, and `POST /api/webhooks/github` captures the raw request buffer before JSON parsing so HMAC-SHA256 verification matches GitHub's exact byte payload.

```mermaid
flowchart LR
    Req["Incoming Request"] --> RL["1. rateLimiter"]
    RL --> CORS["2. cors"]
    CORS --> RouteCheck{"Webhook route?"}
    RouteCheck -->|"No"| JSON["3a. express.json()"]
    RouteCheck -->|"Yes (/api/webhooks/github)"| Raw["3b. express.json({ verify: saveRawBody })"]
    Raw --> Sig["verifyWebhook (HMAC-SHA256)"]
    Sig --> Ctrl
    JSON --> Auth["4. authenticate (JWT + Redis Denylist)"]
    Auth --> Authz["5. authorize (Role / Ownership)"]
    Authz --> Val["6. validate (Zod/Joi Schema)"]
    Val --> Ctrl["7. controller (asyncHandler)"]
    Ctrl -->|"next(err) on throw"| Err["8. errorHandler"]
    Ctrl -->|"Success"| Res["Standard JSON Response"]
```

### Stage-by-Stage Responsibilities

1. **`rateLimiter` (`middleware/rateLimiter.js`):**
   - Applies a baseline limit (e.g., `100 requests / 15 min` per IP) globally, plus tighter route-level limiters on `/api/auth/login`, `/api/auth/register` (`10 requests / 15 min`), and `/api/ai/chat` (`20 requests / min` per user).
2. **`cors` (`app.js`):**
   - Allows requests from `config.frontendUrl` (e.g., `http://localhost:5173` in dev, production domain in prod) with `credentials: true` and `Authorization` / `Content-Type` headers.
3. **`bodyParser` (`express.json` in `app.js`):**
   - Parses `application/json` payloads up to `2mb`. Uses the `verify` callback to retain `req.rawBody` on `/api/webhooks/github` so `verifyWebhook.js` can compute an exact HMAC-SHA256 digest.
4. **`authenticate` (`middleware/authenticate.js`):**
   - Verifies `Authorization: Bearer <token>` using `jsonwebtoken`, rejects tokens found in Redis `revoked:<jti>`, and populates `req.user = { id, email, role }`. Skipped on public routes (`/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/github/callback`, `/api/webhooks/github`).
5. **`authorize` (`middleware/authorize.js`):**
   - Verifies role permissions and checks MongoDB ownership (e.g., `Repository.findOne({ _id: req.params.id, userId: req.user.id })`) so users can never inspect or trigger jobs on another user's repository.
6. **`validate` (`middleware/validate.js`):**
   - Validates `req.params`, `req.query`, and `req.body` against route-specific schemas, coercing types (e.g., `?page=2` string to integer `2`) and returning `400 VALIDATION_ERROR` with field-level details on mismatch.
7. **`controller` (`controllers/*.js`):**
   - Wrapped in `asyncHandler(...)`, executes business logic via `services/`, and emits the standardized JSON envelope.
8. **`errorHandler` (`middleware/errorHandler.js`):**
   - Registered **last** in `app.js` with 4 arguments `(err, req, res, next)`. Catches any `next(err)` error, logs it via `logger.js`, and returns the standard error response.

---

## 6. Backend ↔ AI Service Communication

The Node.js backend (`:3001`) and BullMQ workers communicate with the Python FastAPI AI service (`:8000`) over the internal Docker network (`http://ai-service:8000` in Docker, `http://localhost:8000` when running locally).

### Key Integration Rules

- **No JWT Forwarding:** The AI service does not validate user JWTs. Authentication and repository ownership are enforced in Node.js **before** calling Python. As defense-in-depth, `ai.service.js` attaches an optional `X-Internal-Secret` header shared only between backend/workers and `ai-service`.
- **Timeout & Error Translation:** LLM inference and embedding batches take longer than typical database queries. `ai.service.js` configures dedicated timeouts (`60s` for Q&A, `180s` for indexing/PR analysis) and maps Axios errors into `ApiError(502, 'AI_SERVICE_ERROR')` or `ApiError(504, 'AI_SERVICE_TIMEOUT')`.

### Example `backend/src/services/ai.service.js` Client

```javascript
import axios from 'axios';
import { config } from '../config/config.js';
import { ApiError } from '../utils/apiError.js';

const aiClient = axios.create({
  baseURL: config.aiServiceUrl, // e.g., http://ai-service:8000
  timeout: config.aiRequestTimeoutMs, // default 60000
  headers: {
    'Content-Type': 'application/json',
    ...(config.aiInternalSecret && { 'X-Internal-Secret': config.aiInternalSecret })
  }
});

aiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.code === 'ECONNABORTED') {
      throw new ApiError(504, 'AI_SERVICE_TIMEOUT', 'AI service request timed out');
    }
    const status = error.response?.status || 502;
    const message = error.response?.data?.detail || 'AI service request failed';
    throw new ApiError(status >= 500 ? 502 : status, 'AI_SERVICE_ERROR', message);
  }
);
```

### Internal AI Service Endpoints Consumed by Backend

#### 1. `POST /api/v1/index`

- **Called by:** `workers/indexingWorker.js`
- **Purpose:** Receive extracted repository source files, run code-aware chunking, generate embeddings (`all-MiniLM-L6-v2`), replace stale vectors for `repository_id` in Qdrant (`code_embeddings`), and return indexing statistics.
- **Request Schema:**
  ```json
  {
    "repository_id": "665f1a9c2e8b4d0012a4b710",
    "commit_sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
    "files": [
      {
        "file_path": "src/middleware/authenticate.ts",
        "language": "typescript",
        "content": "import jwt from 'jsonwebtoken';\n..."
      }
    ]
  }
  ```
- **Response Schema (`200 OK`):**
  ```json
  {
    "repository_id": "665f1a9c2e8b4d0012a4b710",
    "files_processed": 64,
    "chunks_created": 312,
    "vectors_upserted": 312,
    "collection": "code_embeddings",
    "duration_ms": 4820
  }
  ```

#### 2. `POST /api/v1/query`

- **Called by:** `controllers/conversations.controller.js` (via `ai.service.js`)
- **Purpose:** Embed a natural-language question, search Qdrant (`code_embeddings`) filtered by `repository_id`, assemble the RAG prompt with conversation history, and generate a grounded answer via the configured LLM provider (Ollama or Groq).
- **Request Schema:**
  ```json
  {
    "repository_id": "665f1a9c2e8b4d0012a4b710",
    "question": "How does the authentication middleware verify JWTs?",
    "top_k": 8,
    "conversation_history": [
      { "role": "user", "content": "Where is Express configured?" },
      { "role": "assistant", "content": "Express middleware and routes are mounted in src/app.ts." }
    ]
  }
  ```
- **Response Schema (`200 OK`):**
  ```json
  {
    "answer": "JWTs are verified in `authenticate.ts` using `jwt.verify`...",
    "citations": [
      {
        "file_path": "src/middleware/authenticate.ts",
        "symbol_name": "authenticate",
        "start_line": 14,
        "end_line": 48,
        "score": 0.91
      }
    ],
    "provider": "ollama",
    "model": "llama3.1:8b",
    "latency_ms": 1380
  }
  ```

#### 3. `POST /api/v1/analyze-pr`

- **Called by:** `workers/prAnalysisWorker.js`
- **Purpose:** Analyze a pull request's unified diff alongside related codebase context retrieved from Qdrant and return a structured summary, overall risk level, and line-level findings.
- **Request Schema:**
  ```json
  {
    "repository_id": "665f1a9c2e8b4d0012a4b710",
    "pr_number": 42,
    "title": "feat: add Redis rate limiter to auth endpoints",
    "description": "Adds sliding-window rate limiting to login and register routes.",
    "base_branch": "main",
    "head_branch": "feat/rate-limiter",
    "files": [
      {
        "file_path": "src/middleware/rateLimiter.ts",
        "status": "added",
        "additions": 62,
        "deletions": 0,
        "patch": "@@ -0,0 +1,62 @@\n+import rateLimit from 'express-rate-limit';\n..."
      }
    ]
  }
  ```
- **Response Schema (`200 OK`):**
  ```json
  {
    "summary": "Implements Redis-backed rate limiting on auth routes with one fail-open gap.",
    "risk_level": "medium",
    "findings": [
      {
        "severity": "warning",
        "category": "reliability",
        "file_path": "src/middleware/rateLimiter.ts",
        "line": 28,
        "title": "Unhandled Redis store timeout",
        "description": "If Redis disconnects, auth routes may return HTTP 500 instead of failing gracefully.",
        "suggestion": "Configure passOnStoreError: true and log a structured warning."
      }
    ],
    "provider": "ollama",
    "model": "llama3.1:8b",
    "latency_ms": 5410
  }
  ```

#### 4. `GET /api/v1/health`

- **Called by:** Backend readiness check (`GET /api/health`) and Docker healthchecks
- **Purpose:** Verify that the Python FastAPI process is alive and can reach Qdrant and the active LLM provider.
- **Response Schema (`200 OK`):**
  ```json
  {
    "status": "ok",
    "qdrant": "connected",
    "llm_provider": "ollama",
    "embedding_model": "all-MiniLM-L6-v2"
  }
  ```

---

## 7. Error Handling Strategy

Rather than repeating `try/catch` blocks and inconsistent `res.status(500).json(...)` calls in every controller, the backend uses four coordinated building blocks:

### 7.1 Custom `ApiError` Class (`utils/apiError.js`)

Represents expected operational errors (validation failures, missing records, unauthorized access, upstream timeouts) with explicit HTTP status codes and machine-readable error codes.

```javascript
// backend/src/utils/apiError.js
export class ApiError extends Error {
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}
```

### 7.2 `asyncHandler` Wrapper (`utils/asyncHandler.js`)

Express v4 does not automatically catch rejected promises from `async` route handlers. Wrapping every controller function in `asyncHandler` guarantees thrown `ApiError`s or unexpected rejections always reach `errorHandler`.

```javascript
// backend/src/utils/asyncHandler.js
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
```

### 7.3 Global Error Middleware (`middleware/errorHandler.js`)

Normalizes operational `ApiError` instances, Mongoose database errors (`CastError`, `ValidationError`, duplicate key `11000`), and JWT errors (`JsonWebTokenError`, `TokenExpiredError`) into the standard error format:

```javascript
// backend/src/middleware/errorHandler.js
import { ApiError } from '../utils/apiError.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/config.js';

export function errorHandler(err, req, res, _next) {
  let error = err;

  // Normalize common Mongoose & JWT errors into ApiError
  if (err.name === 'CastError') {
    error = new ApiError(400, 'INVALID_ID', `Invalid ${err.path}: ${err.value}`);
  } else if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'resource';
    error = new ApiError(409, 'CONFLICT', `Duplicate value for ${field}`);
  } else if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      issue: e.message
    }));
    error = new ApiError(400, 'VALIDATION_ERROR', 'Database validation failed', details);
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    error = new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
  } else if (!(err instanceof ApiError)) {
    error = new ApiError(500, 'INTERNAL_ERROR', 'An unexpected internal error occurred');
  }

  logger.error({
    err: err.message,
    code: error.code,
    statusCode: error.statusCode,
    method: req.method,
    path: req.originalUrl,
    userId: req.user?.id || null,
    ...(config.nodeEnv !== 'production' && { stack: err.stack })
  });

  return res.status(error.statusCode).json({
    success: false,
    error: {
      code: error.code,
      message: error.message,
      ...(error.details?.length ? { details: error.details } : {})
    }
  });
}
```

### 7.4 Structured Error Logging (`utils/logger.js`)

- Emits machine-parseable JSON logs (`level`, `time`, `method`, `path`, `statusCode`, `code`, `userId`, `err`) in production and colorized human-readable logs in local development.
- Automatically redacts sensitive fields (`req.headers.authorization`, `req.body.password`, `token`, `privateKey`) so credentials never appear in log files or CI/Docker console output.

---

## 8. Configuration Management

All environment variables are loaded once at startup via `dotenv` inside `backend/src/config/config.js`. No other file in `backend/` should read `process.env` directly—every module imports from `config.js`.

### Fail-Fast Validation Pattern (`backend/src/config/config.js`)

Validating environment variables on boot prevents subtle runtime crashes minutes later (for example, failing when the first user logs in because `JWT_SECRET` was forgotten):

```javascript
// backend/src/config/config.js
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),

  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  REDIS_URL: z.string().min(1, 'REDIS_URL is required'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),

  AI_SERVICE_URL: z.string().url().default('http://ai-service:8000'),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
  AI_INTERNAL_SECRET: z.string().optional().default(''),

  GITHUB_APP_ID: z.string().min(1, 'GITHUB_APP_ID is required'),
  GITHUB_APP_SLUG: z.string().min(1, 'GITHUB_APP_SLUG is required'),
  GITHUB_CLIENT_ID: z.string().min(1, 'GITHUB_CLIENT_ID is required'),
  GITHUB_CLIENT_SECRET: z.string().min(1, 'GITHUB_CLIENT_SECRET is required'),
  GITHUB_WEBHOOK_SECRET: z.string().min(16, 'GITHUB_WEBHOOK_SECRET is required'),
  GITHUB_PRIVATE_KEY_PATH: z.string().optional(),
  GITHUB_PRIVATE_KEY: z.string().optional(),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug']).default('info')
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid backend environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const env = parsed.data;

export const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  frontendUrl: env.FRONTEND_URL,
  mongodbUri: env.MONGODB_URI,
  redisUrl: env.REDIS_URL,
  jwt: {
    secret: env.JWT_SECRET,
    expiresIn: env.JWT_EXPIRES_IN
  },
  aiServiceUrl: env.AI_SERVICE_URL,
  aiRequestTimeoutMs: env.AI_REQUEST_TIMEOUT_MS,
  aiInternalSecret: env.AI_INTERNAL_SECRET,
  github: {
    appId: env.GITHUB_APP_ID,
    appSlug: env.GITHUB_APP_SLUG,
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    webhookSecret: env.GITHUB_WEBHOOK_SECRET,
    privateKeyPath: env.GITHUB_PRIVATE_KEY_PATH,
    privateKey: env.GITHUB_PRIVATE_KEY
  },
  logLevel: env.LOG_LEVEL
});
```

### Environment Variables Reference

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | No | `development` | Runtime mode (`development`, `test`, `production`) |
| `PORT` | No | `3001` | Express HTTP server listening port |
| `FRONTEND_URL` | No | `http://localhost:5173` | Allowed CORS origin & post-OAuth redirect base URL |
| `MONGODB_URI` | Yes | — | MongoDB connection string (e.g., `mongodb://mongodb:27017/git_analyzer`) |
| `REDIS_URL` | Yes | — | Redis connection string for BullMQ & token denylist (`redis://redis:6379`) |
| `JWT_SECRET` | Yes | — | HMAC secret (`>= 32` chars) used to sign user session JWTs |
| `JWT_EXPIRES_IN` | No | `7d` | Lifetime of issued user JWTs |
| `AI_SERVICE_URL` | No | `http://ai-service:8000` | Internal base URL of the Python FastAPI AI service |
| `AI_REQUEST_TIMEOUT_MS` | No | `60000` | Timeout in ms for synchronous AI Q&A HTTP calls |
| `AI_INTERNAL_SECRET` | No | `""` | Optional shared header (`X-Internal-Secret`) for backend → AI service calls |
| `GITHUB_APP_ID` | Yes | — | Numeric GitHub App ID |
| `GITHUB_APP_SLUG` | Yes | — | URL slug of the GitHub App (used in `/installations/new`) |
| `GITHUB_CLIENT_ID` | Yes | — | GitHub App OAuth Client ID |
| `GITHUB_CLIENT_SECRET` | Yes | — | GitHub App OAuth Client Secret |
| `GITHUB_WEBHOOK_SECRET` | Yes | — | Secret used to validate `X-Hub-Signature-256` webhook headers |
| `GITHUB_PRIVATE_KEY_PATH` | Conditional | — | Path to `.pem` file (or provide `GITHUB_PRIVATE_KEY` inline) |
| `LOG_LEVEL` | No | `info` | Minimum log severity (`fatal`, `error`, `warn`, `info`, `debug`) |
