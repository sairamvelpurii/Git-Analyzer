# GitAnalyzer — REST API Flow & Reference

All endpoints live under `/api` on the Express backend (default `http://localhost:3001/api`).
Protected endpoints require `Authorization: Bearer <jwt>`.

Every response uses the consistent envelope:
- Success: `{ "success": true, "data": { ... }, "message": "...", "pagination"?: { ... } }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }`

---

## 1. Health Check
- **`GET /api/health`**
  - Returns MongoDB readiness (`database: "connected"`), vector store status (`mode`, `vectorStoreOk`), and configured `llmProvider` / `embeddingProvider`.

## 2. Authentication
- **`POST /api/auth/register`** — Body: `{ name, email, password }` -> `201` `{ user, token }`
- **`POST /api/auth/login`** — Body: `{ email, password }` -> `200` `{ user, token }`
- **`GET /api/auth/me`** — Returns current user profile
- **`PATCH /api/auth/me`** — Updates `name` / preferences
- **`POST /api/auth/logout`** — Revokes active JWT `jti`

## 3. Public GitHub Input
- **`POST /api/github/validate`**
  - Body: `{ "url": "https://github.com/expressjs/express" }`
  - Validates hostname (`github.com` only, preventing SSRF), fetches public repo metadata via Octokit, rejects private/missing repos cleanly, and returns `{ valid, githubId, owner, name, fullName, description, defaultBranch, primaryLanguage, stars, htmlUrl }`.
- **`GET /api/github/repository?url=<encoded-url>`**
  - Returns `{ repository: { ...metadata } }`.

## 4. Repositories & Indexing
- **`GET /api/repositories`** — Lists user's connected repositories (`page`, `limit`, `status`, `search`)
- **`POST /api/repositories`** — Body: `{ "repoUrl": "https://github.com/owner/repo", "branch"?: "main" }` -> `201` `{ repository }`
- **`GET /api/repositories/:id`** — Single repository + `latestIndexingJob`
- **`DELETE /api/repositories/:id`** — Deletes repository, indexing jobs, conversations, messages, and vector embeddings
- **`POST /api/repositories/:id/index`** — Body optional: `{ branch?, force? }` -> `202` `{ alreadyUpToDate, alreadyInProgress, job }`
- **`GET /api/repositories/:id/index-status`** (and `/index/status`) — Returns `indexingStatus`, `totalFiles`, `totalChunks`, and `latestJob`
- **`GET /api/repositories/:id/files`** — Lists indexable file tree on GitHub
- **`GET /api/indexing-jobs`** — Lists recent indexing jobs for the signed-in user

## 5. AI Chat & Chat History
Both intuitive `/api/chat/*` endpoints and thread-oriented `/api/conversations/*` endpoints are supported:

- **`POST /api/chat`**
  - Body: `{ repositoryId, question, conversationId? }`
  - Auto-creates a conversation if `conversationId` is omitted, checks `indexingStatus === 'completed'` (otherwise `422 REPOSITORY_NOT_INDEXED`), runs RAG, saves both messages, and returns `{ conversation, userMessage, assistantMessage, answer, sources, citations }`.
- **`GET /api/chat/:repositoryId`** — Lists saved conversations for a repository
- **`GET /api/chat/conversations/:conversationId`** — Returns `{ conversation, messages }`
- **`DELETE /api/chat/conversations/:conversationId`** — Deletes conversation + messages
- **`GET /api/conversations`** / **`POST /api/conversations`** / **`GET /api/conversations/:id`** / **`DELETE /api/conversations/:id`**
- **`POST /api/conversations/:id/messages`** — Synchronous RAG turn
- **`POST /api/conversations/:id/messages/stream`** — Server-Sent Events (`event: citations`, `event: chunk`, `event: done`, `event: error`)
