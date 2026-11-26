# 05 — Database Design

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, full-stack/AI engineers, and AI agents working on this repository  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `01-PRODUCT-REQUIREMENTS.md`, `02-SYSTEM-ARCHITECTURE.md`

---

## 1. Database Overview

The **AI Codebase & Pull Request Analyzer** uses a **polyglot persistence** architecture: instead of forcing one database engine to handle structured application state, high-dimensional semantic vectors, and high-throughput background job queues, each workload lives in the store built specifically for it.

```mermaid
flowchart LR
    BE["Node.js + Express API\n& BullMQ Workers"] -->|"Mongoose ODM\n(Structured App Data)"| MONGO[("MongoDB\n7 Collections")]
    BE -->|"BullMQ\n(Job Queues & State)"| REDIS[("Redis\nEphemeral Queue Broker")]
    AI["Python + FastAPI\nAI Service"] -->|"qdrant-client (gRPC/HTTP)\n(Vector Similarity Search)"| QDRANT[("Qdrant\ncode_embeddings")]
```

### Why Three Stores?

| Store | Engine & Client | Service Owner | Data Stored | Why It Fits |
| :--- | :--- | :--- | :--- | :--- |
| **Application Database** | **MongoDB** via **Mongoose ODM** | Node.js Backend (`backend/src/models/`) | Users, repositories, conversations, messages, indexing jobs, pull requests, and PR reviews (`7` collections) | Flexible JSON-like documents map naturally to nested structures such as PR review `findings[]`, chat `citations[]`, and indexing `progress` objects without complex SQL join tables. Mongoose provides schema validation, defaults, type casting, and index management. |
| **Vector Database** | **Qdrant** via **`qdrant-client`** | Python AI Service (`ai-service/app/services/retrieval.py`) | Code chunk embeddings (`code_embeddings` collection) paired with rich file/symbol metadata payloads | Optimized for Approximate Nearest Neighbor (ANN) search via HNSW graphs over dense `384`- or `768`-dimensional vectors, with fast metadata pre-filtering (e.g., restrict search to a single `repositoryId`). |
| **Queue Broker** | **Redis** via **BullMQ** | Node.js Backend & Workers (`backend/src/services/queue.service.js`, `backend/src/workers/`) | Serialized job payloads, delayed retry timers, locks, and worker progress for `repo-indexing` and `pr-analysis` queues | In-memory atomic operations (`LPUSH`, sorted sets, Lua scripts) make Redis ideal for transient background job orchestration. **No manual Redis schema is defined**—BullMQ creates and manages its own namespaced keys (e.g., `bull:repo-indexing:*`). Persistent job history for the UI is mirrored into MongoDB's `indexing_jobs` collection. |

### Ownership & Isolation Rules

1. **Single-writer boundaries:** Only the **Node.js backend** (API + BullMQ workers) connects to MongoDB and Redis. Only the **Python AI service** connects to Qdrant.
2. **Cross-store linkage:** Qdrant points store `repositoryId` and `userId` as stringified MongoDB `ObjectId` values (`keyword` payload fields). Because there are no cross-database foreign key constraints between MongoDB and Qdrant, the Node.js backend and Python AI service coordinate cleanup explicitly (for example, deleting Qdrant vectors when a repository is re-indexed or disconnected).
3. **Timestamps & IDs:** All MongoDB documents use standard 12-byte `ObjectId` primary keys (`_id`) and UTC `Date` timestamps (`createdAt`, `updatedAt`). All Qdrant points use `UUID` identifiers.

---

## 2. MongoDB Collections

All MongoDB collections live in a single database (e.g., `git_analyzer`) and are defined using Mongoose schemas in `backend/src/models/`.

> **Note on Security:** Sensitive fields such as `passwordHash` and `githubAccessToken` must be configured with `select: false` in Mongoose so they are excluded from query results unless explicitly requested, and `githubAccessToken` is always encrypted at rest using AES-256-GCM before persistence.

---

### 2.1 `users`

**Purpose:** Stores authenticated developer accounts, GitHub identity metadata, and encrypted GitHub OAuth/App user tokens needed to verify identity and manage connected repositories.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the user. |
| `name` | `String` | Yes | — | Display name of the user (trimmed, 2–100 chars). |
| `email` | `String` | Yes | — | Lowercased email address used for email/password login and notifications. |
| `passwordHash` | `String` | Conditional | `null` | Bcrypt/Argon2 password hash. Required for local email/password signups; `null` for GitHub-only signups. |
| `githubId` | `String` | No | `null` | GitHub numeric user ID stored as a string for OAuth/GitHub App account linking. |
| `githubAccessToken` | `String` | No | `null` | AES-256-GCM encrypted GitHub user access token (`iv:authTag:ciphertext` format). Never returned in API responses. |
| `githubUsername` | `String` | No | `null` | Public GitHub handle (e.g., `octocat`). |
| `avatarUrl` | `String` | No | `null` | HTTPS URL to the user's profile avatar image. |
| `connectedAt` | `Date` | No | `null` | Timestamp when the user linked their GitHub account. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Record creation timestamp (via Mongoose `timestamps: true`). |
| `updatedAt` | `Date` | Yes (auto) | `Date.now` | Last modification timestamp (via Mongoose `timestamps: true`). |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ email: 1 }` | `unique: true` | Enforces one account per email and accelerates login lookups. |
| `{ githubId: 1 }` | `unique: true, sparse: true` | Enforces one account per GitHub user while allowing multiple local-only users with `githubId: null` (or omitted). |

> **Important Mongoose Detail:** For a `sparse` unique index to allow multiple users without a GitHub account, omit `githubId` (set `default: undefined` instead of storing literal `null`) or use a `partialFilterExpression: { githubId: { $type: "string" } }`. Otherwise MongoDB indexes literal `null` values and rejects a second user with `githubId: null`.

#### Validation Rules

- `email`: Must be lowercased, trimmed, and match RFC-style email regex (`/^[^\s@]+@[^\s@]+\.[^\s@]+$/`).
- `name`: Trimmed, `minlength: 2`, `maxlength: 100`.
- `passwordHash`: Custom pre-validate check ensuring either `passwordHash` or `githubId` is present so an account always has a valid authentication method.
- `avatarUrl`: Optional, must start with `https://` or `http://` when provided.

#### Relationships

- **1 → N** with `repositories` (`repositories.userId` → `users._id`)
- **1 → N** with `conversations` (`conversations.userId` → `users._id`)
- **1 → N** with `indexing_jobs` (`indexing_jobs.userId` → `users._id`)
- **1 → N** with `pull_requests` (`pull_requests.userId` → `users._id`)
- **1 → N** with `reviews` (`reviews.userId` → `users._id`)

---

### 2.2 `repositories`

**Purpose:** Tracks GitHub repositories connected to the platform via the GitHub App, along with their Git metadata, current RAG indexing status, and aggregate vector chunk counts.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the connected repository. |
| `userId` | `ObjectId` | Yes | — | Reference to `users._id` (owner who connected this repository). |
| `githubId` | `Number` | Yes | — | GitHub's immutable numeric repository ID. |
| `fullName` | `String` | Yes | — | Full `owner/repo` slug (e.g., `acme-dev/payment-service`). |
| `name` | `String` | Yes | — | Short repository name (e.g., `payment-service`). |
| `owner` | `String` | Yes | — | GitHub user or organization login owning the repository. |
| `description` | `String` | No | `""` | Repository description synced from GitHub (max 1000 chars). |
| `defaultBranch` | `String` | Yes | `"main"` | Default branch name indexed by the RAG pipeline. |
| `language` | `String` | No | `null` | Primary programming language detected by GitHub (e.g., `"TypeScript"`). |
| `languages` | `[String]` | No | `[]` | List of languages detected in the repository (e.g., `["TypeScript", "Python"]`). |
| `isPrivate` | `Boolean` | Yes | `false` | Whether the GitHub repository is private. |
| `installationId` | `Number` | Yes | — | GitHub App installation ID used by Octokit to mint installation access tokens. |
| `indexingStatus` | `String` | Yes | `"pending"` | Enum: `pending` \| `indexing` \| `completed` \| `failed` \| `stale`. |
| `lastIndexedAt` | `Date` | No | `null` | Timestamp of the most recent successful indexing run. |
| `lastIndexedCommit` | `String` | No | `null` | 40-character Git commit SHA that is currently embedded in Qdrant. |
| `totalFiles` | `Number` | Yes | `0` | Total supported source files processed in the latest completed index. |
| `totalChunks` | `Number` | Yes | `0` | Total code chunks stored in Qdrant `code_embeddings` for this repository. |
| `connectedAt` | `Date` | Yes | `Date.now` | Timestamp when the user connected this repository to `Git-Analyzer`. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Record creation timestamp. |
| `updatedAt` | `Date` | Yes (auto) | `Date.now` | Last modification timestamp. |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ userId: 1, githubId: 1 }` | `unique: true` | Prevents the same user from connecting the same GitHub repository twice and supports idempotent upsert on reconnect. |
| `{ userId: 1 }` | — | Accelerates listing all repositories for the logged-in developer's dashboard. |
| `{ indexingStatus: 1 }` | — | Supports operational queries and background sweeps (e.g., finding `stale` or `pending` repos). |

#### Validation Rules

- `indexingStatus`: Enum restricted to `["pending", "indexing", "completed", "failed", "stale"]`.
- `fullName`: Must match `^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$`.
- `lastIndexedCommit`: When non-null, must match 40-char hex SHA (`/^[0-9a-f]{40}$/i`).
- `totalFiles`, `totalChunks`: `min: 0` integers.
- `installationId`, `githubId`: Positive integers (`min: 1`).

#### Relationships

- **N → 1** with `users` (`userId` → `users._id`)
- **1 → N** with `conversations` (`conversations.repositoryId` → `repositories._id`)
- **1 → N** with `indexing_jobs` (`indexing_jobs.repositoryId` → `repositories._id`)
- **1 → N** with `pull_requests` (`pull_requests.repositoryId` → `repositories._id`)
- **1 → N** with `reviews` (`reviews.repositoryId` → `repositories._id`)
- **Logical 1 → N** with Qdrant `code_embeddings` (`payload.repositoryId` == stringified `repositories._id`)

---

### 2.3 `conversations`

**Purpose:** Represents a multi-turn codebase Q&A chat thread scoped to a single user and a single connected repository.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the conversation thread. |
| `userId` | `ObjectId` | Yes | — | Reference to `users._id` who owns the conversation. |
| `repositoryId` | `ObjectId` | Yes | — | Reference to `repositories._id` being queried in this thread. |
| `title` | `String` | Yes | `"New Conversation"` | Short display title (auto-generated from first question or edited by user, max 160 chars). |
| `messageCount` | `Number` | Yes | `0` | Denormalized count of messages in the thread for fast sidebar display. |
| `lastMessageAt` | `Date` | Yes | `Date.now` | Timestamp of the most recent message, used for chronological sidebar sorting. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Record creation timestamp. |
| `updatedAt` | `Date` | Yes (auto) | `Date.now` | Last modification timestamp. |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ userId: 1 }` | — | Fetches all conversations belonging to a user across repositories. |
| `{ repositoryId: 1 }` | — | Fetches all conversations for a specific repository (and enables cascade delete when a repo is removed). |
| `{ lastMessageAt: -1 }` | — | Supports sorting recent conversations efficiently (often combined in queries filtered by `userId`/`repositoryId`). |

#### Validation Rules

- `title`: Trimmed, `minlength: 1`, `maxlength: 160`.
- `messageCount`: Integer, `min: 0`.
- `userId` and `repositoryId`: Valid MongoDB `ObjectId`s; application logic verifies the user owns the target repository before creating a conversation.

#### Relationships

- **N → 1** with `users` (`userId` → `users._id`)
- **N → 1** with `repositories` (`repositoryId` → `repositories._id`)
- **1 → N** with `messages` (`messages.conversationId` → `conversations._id`)

---

### 2.4 `messages`

**Purpose:** Stores individual turns (`user` questions and `assistant` RAG responses) inside a conversation, including grounded source code citations and LLM telemetry.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the message. |
| `conversationId` | `ObjectId` | Yes | — | Reference to `conversations._id`. |
| `role` | `String` | Yes | — | Enum: `user` \| `assistant`. |
| `content` | `String` | Yes | — | Markdown-formatted question or AI-generated answer text. |
| `citations` | `[Object]` | No | `[]` | Array of retrieved source snippets grounding an `assistant` reply (empty for `user` messages). |
| `citations[].filePath` | `String` | Yes (per item) | — | Repository-relative file path (e.g., `backend/src/middleware/verifyWebhook.js`). |
| `citations[].startLine` | `Number` | Yes (per item) | — | 1-based starting line number of the cited chunk. |
| `citations[].endLine` | `Number` | Yes (per item) | — | 1-based ending line number of the cited chunk. |
| `citations[].snippet` | `String` | Yes (per item) | — | Excerpt of the source code chunk shown in the UI citation drawer. |
| `metadata` | `Object` | No | `{}` | Execution telemetry captured on `assistant` responses. |
| `metadata.tokenCount` | `Number` | No | `null` | Total prompt + completion tokens consumed by the LLM call (if reported by provider). |
| `metadata.model` | `String` | No | `null` | Model identifier used (e.g., `ollama/llama3.1:8b` or `groq/llama-3.1-70b-versatile`). |
| `metadata.latencyMs` | `Number` | No | `null` | End-to-end RAG retrieval + generation latency in milliseconds. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Message creation timestamp (immutable append-only log; `updatedAt` omitted). |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ conversationId: 1, createdAt: 1 }` | — | Compound index powering chronological message loading and pagination (`skip`/`limit` or cursor on `createdAt`) within a thread. |

#### Validation Rules

- `role`: Enum restricted to `["user", "assistant"]`.
- `content`: Non-empty string (`minlength: 1`, `maxlength: 32000`).
- `citations[].startLine`: Integer `min: 1`.
- `citations[].endLine`: Integer `min: 1`, must satisfy `endLine >= startLine`.
- `metadata.tokenCount`, `metadata.latencyMs`: Non-negative numbers (`min: 0`).
- Subdocuments in `citations` use `{ _id: false }` in Mongoose to avoid unnecessary per-citation ObjectIds.

#### Relationships

- **N → 1** with `conversations` (`conversationId` → `conversations._id`)

---

### 2.5 `indexing_jobs`

**Purpose:** Provides durable UI-facing audit history and live progress tracking for asynchronous BullMQ repository indexing runs.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the indexing job record. |
| `repositoryId` | `ObjectId` | Yes | — | Reference to `repositories._id` being indexed. |
| `userId` | `ObjectId` | Yes | — | Reference to `users._id` who triggered the job (or repository owner on webhook-triggered re-index). |
| `status` | `String` | Yes | `"queued"` | Enum: `queued` \| `processing` \| `completed` \| `failed`. |
| `progress` | `Object` | Yes | `{ totalFiles: 0, processedFiles: 0, totalChunks: 0 }` | Live progress counters updated periodically by the BullMQ worker. |
| `progress.totalFiles` | `Number` | Yes | `0` | Total indexable source files discovered in the target commit tree. |
| `progress.processedFiles` | `Number` | Yes | `0` | Number of files chunked, embedded, and upserted into Qdrant so far. |
| `progress.totalChunks` | `Number` | Yes | `0` | Cumulative number of vector chunks generated so far. |
| `startedAt` | `Date` | No | `null` | Timestamp when a BullMQ worker picked up the job. |
| `completedAt` | `Date` | No | `null` | Timestamp when the job reached `completed` or `failed`. |
| `error` | `String` | No | `null` | Sanitized error message/stack summary when `status === "failed"`. |
| `commitSha` | `String` | Yes | — | 40-character Git commit SHA targeted by this indexing run. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Timestamp when the job was enqueued. |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ repositoryId: 1 }` | — | Retrieves indexing job history for a repository (e.g., latest run status on the repo detail page). |
| `{ status: 1 }` | — | Finds active (`queued`, `processing`) or failed jobs for monitoring and recovery checks. |

#### Validation Rules

- `status`: Enum restricted to `["queued", "processing", "completed", "failed"]`.
- `commitSha`: Required, 40-character hex SHA (`/^[0-9a-f]{40}$/i`).
- `progress.totalFiles`, `progress.processedFiles`, `progress.totalChunks`: Integers `min: 0`.
- `completedAt`: Must be `>= startedAt` when both are non-null.

#### Relationships

- **N → 1** with `repositories` (`repositoryId` → `repositories._id`)
- **N → 1** with `users` (`userId` → `users._id`)

---

### 2.6 `pull_requests`

**Purpose:** Stores synchronized GitHub Pull Request metadata and tracks whether an AI code review has been queued, is running, or has completed.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the PR record. |
| `repositoryId` | `ObjectId` | Yes | — | Reference to `repositories._id`. |
| `userId` | `ObjectId` | Yes | — | Reference to `users._id` (repository owner). |
| `githubPrNumber` | `Number` | Yes | — | Repository-scoped PR number on GitHub (e.g., `42`). |
| `title` | `String` | Yes | — | Pull request title. |
| `description` | `String` | No | `""` | Pull request body/description markdown from GitHub. |
| `author` | `String` | Yes | — | GitHub username of the PR author. |
| `baseBranch` | `String` | Yes | — | Target branch (e.g., `main`). |
| `headBranch` | `String` | Yes | — | Source feature branch (e.g., `feat/webhook-validation`). |
| `state` | `String` | Yes | `"open"` | GitHub PR lifecycle state (`open` \| `closed` \| `merged`). |
| `changedFiles` | `Number` | Yes | `0` | Number of files modified in the PR. |
| `additions` | `Number` | Yes | `0` | Total lines added across the PR diff. |
| `deletions` | `Number` | Yes | `0` | Total lines deleted across the PR diff. |
| `url` | `String` | Yes | — | Direct HTTPS GitHub URL to the pull request (e.g., `https://github.com/owner/repo/pull/42`). |
| `analysisStatus` | `String` | Yes | `"pending"` | Enum: `pending` \| `analyzing` \| `completed` \| `failed`. |
| `lastAnalyzedAt` | `Date` | No | `null` | Timestamp of the most recent completed AI review. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Record creation timestamp. |
| `updatedAt` | `Date` | Yes (auto) | `Date.now` | Last modification timestamp. |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ repositoryId: 1, githubPrNumber: 1 }` | `unique: true` | Uniquely identifies a GitHub PR within a repository; enables atomic `findOneAndUpdate(..., { upsert: true })` on webhook delivery. |

#### Validation Rules

- `githubPrNumber`: Positive integer (`min: 1`).
- `state`: Enum restricted to `["open", "closed", "merged"]`.
- `analysisStatus`: Enum restricted to `["pending", "analyzing", "completed", "failed"]`.
- `changedFiles`, `additions`, `deletions`: Non-negative integers (`min: 0`).
- `url`: Valid HTTP/HTTPS URL (`/^https?:\/\/.+/`).

#### Relationships

- **N → 1** with `repositories` (`repositoryId` → `repositories._id`)
- **N → 1** with `users` (`userId` → `users._id`)
- **1 → N** with `reviews` (`reviews.pullRequestId` → `pull_requests._id`) — preserves historical reviews across new commits pushed to the same PR.

---

### 2.7 `reviews`

**Purpose:** Stores immutable AI-generated pull request review reports, including an executive summary, structured severity-classified findings, aggregate counts, and LLM execution metrics.

#### Field Definitions

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Yes (auto) | Auto-generated | Unique primary key for the review snapshot. |
| `pullRequestId` | `ObjectId` | Yes | — | Reference to `pull_requests._id`. |
| `repositoryId` | `ObjectId` | Yes | — | Denormalized reference to `repositories._id` for fast repo-wide review queries. |
| `userId` | `ObjectId` | Yes | — | Denormalized reference to `users._id` for authorization scoping. |
| `summary` | `String` | Yes | — | High-level natural-language summary of the PR's purpose, impact, and overall risk. |
| `findings` | `[Object]` | No | `[]` | Ordered list of specific issues or improvements detected by the PR analyzer. |
| `findings[].severity` | `String` | Yes (per item) | — | Enum: `critical` \| `high` \| `medium` \| `low`. |
| `findings[].category` | `String` | Yes (per item) | — | Issue classification (e.g., `security`, `bug`, `performance`, `maintainability`, `testing`, `style`). |
| `findings[].file` | `String` | Yes (per item) | — | Repository-relative file path where the issue occurs. |
| `findings[].line` | `Number` | Yes (per item) | — | 1-based start line number in the PR head file. |
| `findings[].endLine` | `Number` | No | `null` | Optional 1-based end line number for multi-line findings. |
| `findings[].title` | `String` | Yes (per item) | — | Short one-line headline for the finding. |
| `findings[].description` | `String` | Yes (per item) | — | Detailed explanation of why the code is risky or problematic. |
| `findings[].suggestion` | `String` | No | `""` | Actionable fix recommendation or replacement code snippet. |
| `findings[].confidence` | `Number` | Yes (per item) | — | Model confidence score between `0.0` and `1.0`. |
| `stats` | `Object` | Yes | `{ total: 0, critical: 0, high: 0, medium: 0, low: 0 }` | Pre-aggregated finding counts by severity for instant badge rendering in the UI. |
| `stats.total` | `Number` | Yes | `0` | Total findings (`critical + high + medium + low`). |
| `stats.critical` | `Number` | Yes | `0` | Count of `critical` findings. |
| `stats.high` | `Number` | Yes | `0` | Count of `high` findings. |
| `stats.medium` | `Number` | Yes | `0` | Count of `medium` findings. |
| `stats.low` | `Number` | Yes | `0` | Count of `low` findings. |
| `model` | `String` | Yes | — | LLM provider/model identifier that generated this review (e.g., `ollama/llama3.1:8b`). |
| `latencyMs` | `Number` | Yes | — | Total analysis duration in milliseconds. |
| `createdAt` | `Date` | Yes (auto) | `Date.now` | Review creation timestamp (immutable historical record). |

#### Indexes

| Index Definition | Options | Purpose |
| :--- | :--- | :--- |
| `{ pullRequestId: 1 }` | — | Fetches all review runs (or the latest review via `.sort({ createdAt: -1 })`) for a given pull request. |
| `{ repositoryId: 1 }` | — | Fetches recent PR reviews across an entire repository for the analytics/dashboard view. |

#### Validation Rules

- `findings[].severity`: Enum restricted to `["critical", "high", "medium", "low"]`.
- `findings[].category`: Enum restricted to `["security", "bug", "performance", "maintainability", "testing", "style"]`.
- `findings[].line`: Integer `min: 1`.
- `findings[].endLine`: When present, must satisfy `endLine >= line`.
- `findings[].confidence`: Float in range `[0, 1]`.
- `stats.*`: Non-negative integers; a Mongoose `pre("validate")` hook automatically computes `stats` from `findings` so counts never drift out of sync.
- `latencyMs`: Non-negative integer (`min: 0`).

#### Relationships

- **N → 1** with `pull_requests` (`pullRequestId` → `pull_requests._id`)
- **N → 1** with `repositories` (`repositoryId` → `repositories._id`)
- **N → 1** with `users` (`userId` → `users._id`)

---

## 3. Entity Relationship Diagram

The diagram below shows all seven MongoDB collections and the logical cross-database relationship to Qdrant's `code_embeddings` collection.

```mermaid
erDiagram
    USERS ||--o{ REPOSITORIES : "owns / connects"
    USERS ||--o{ CONVERSATIONS : "starts"
    USERS ||--o{ INDEXING_JOBS : "triggers"
    USERS ||--o{ PULL_REQUESTS : "owns repo of"
    USERS ||--o{ REVIEWS : "receives"

    REPOSITORIES ||--o{ CONVERSATIONS : "scoped to"
    REPOSITORIES ||--o{ INDEXING_JOBS : "indexed by"
    REPOSITORIES ||--o{ PULL_REQUESTS : "contains"
    REPOSITORIES ||--o{ REVIEWS : "reviewed for"
    REPOSITORIES ||--o{ CODE_EMBEDDINGS : "vectorized in (Qdrant)"

    CONVERSATIONS ||--o{ MESSAGES : "contains"
    PULL_REQUESTS ||--o{ REVIEWS : "analyzed by"

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash
        string githubId UK
        string githubAccessToken
        string githubUsername
        string avatarUrl
        datetime connectedAt
        datetime createdAt
        datetime updatedAt
    }

    REPOSITORIES {
        ObjectId _id PK
        ObjectId userId FK
        int githubId
        string fullName
        string name
        string owner
        string description
        string defaultBranch
        string language
        array languages
        boolean isPrivate
        int installationId
        string indexingStatus
        datetime lastIndexedAt
        string lastIndexedCommit
        int totalFiles
        int totalChunks
        datetime connectedAt
        datetime createdAt
        datetime updatedAt
    }

    CONVERSATIONS {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId repositoryId FK
        string title
        int messageCount
        datetime lastMessageAt
        datetime createdAt
        datetime updatedAt
    }

    MESSAGES {
        ObjectId _id PK
        ObjectId conversationId FK
        string role
        string content
        array citations
        object metadata
        datetime createdAt
    }

    INDEXING_JOBS {
        ObjectId _id PK
        ObjectId repositoryId FK
        ObjectId userId FK
        string status
        object progress
        datetime startedAt
        datetime completedAt
        string error
        string commitSha
        datetime createdAt
    }

    PULL_REQUESTS {
        ObjectId _id PK
        ObjectId repositoryId FK
        ObjectId userId FK
        int githubPrNumber
        string title
        string description
        string author
        string baseBranch
        string headBranch
        string state
        int changedFiles
        int additions
        int deletions
        string url
        string analysisStatus
        datetime lastAnalyzedAt
        datetime createdAt
        datetime updatedAt
    }

    REVIEWS {
        ObjectId _id PK
        ObjectId pullRequestId FK
        ObjectId repositoryId FK
        ObjectId userId FK
        string summary
        array findings
        object stats
        string model
        int latencyMs
        datetime createdAt
    }

    CODE_EMBEDDINGS {
        uuid id PK
        float_array vector
        string repositoryId FK
        string userId FK
        string filePath
        string fileName
        string language
        string chunkType
        string content
        int startLine
        int endLine
        string commitSha
        string branch
        datetime lastUpdated
    }
```

---

## 4. Qdrant Vector Collection Design

All semantic code chunks live in a single Qdrant collection named **`code_embeddings`**, managed exclusively by the Python AI service (`ai-service/app/services/retrieval.py`).

### 4.1 Vector & Collection Configuration

| Setting | Value | Notes |
| :--- | :--- | :--- |
| **Collection Name** | `code_embeddings` | Configurable via `QDRANT_COLLECTION_NAME` env var. |
| **Vector Size** | `384` (default) or `768` | Depends on embedding model: `384` for `sentence-transformers/all-MiniLM-L6-v2` (default, fast CPU inference), `768` for `microsoft/codebert-base` (configurable via `EMBEDDING_DIMENSION`). |
| **Distance Metric** | `Cosine` | Measures angular similarity between normalized code and query embeddings regardless of chunk length. |
| **Point ID Type** | `UUID` | Every chunk point uses a UUID string (e.g., deterministic `uuid5(NAMESPACE_URL, f"{repositoryId}:{filePath}:{startLine}:{endLine}:{commitSha}")` or `uuid4()`). |
| **HNSW Config** | Default (`m=16`, `ef_construct=100`) | Balances recall and memory footprint for repositories up to millions of chunks. |

> **Why Code-Aware Chunking Matters:** Rather than slicing source files every 500 characters, the AI service splits files along syntactic boundaries (`function`, `class`, `block`, `module`). Each Qdrant point therefore represents a self-contained unit of code with accurate `startLine` and `endLine` metadata for clickable UI citations.

### 4.2 Payload Schema & Payload Indexes

| Payload Field | Qdrant Type | Indexed? | Allowed Values / Format | Description |
| :--- | :--- | :--- | :--- | :--- |
| `repositoryId` | `keyword` | **Yes** | Stringified MongoDB `ObjectId` | Primary tenant/repo isolation filter for all RAG searches and deletions. |
| `userId` | `keyword` | **Yes** | Stringified MongoDB `ObjectId` | Owner user ID for defense-in-depth multi-tenant isolation. |
| `filePath` | `keyword` | **Yes** | Relative POSIX path | Exact file path inside the repo (e.g., `backend/src/middleware/verifyWebhook.js`). |
| `fileName` | `keyword` | No | Basename with extension | File name only (e.g., `verifyWebhook.js`). |
| `language` | `keyword` | **Yes** | Lowercase language slug | Programming language (e.g., `javascript`, `typescript`, `python`). |
| `chunkType` | `keyword` | No | `function` \| `class` \| `block` \| `module` | Syntactic classification of the code chunk. |
| `content` | `text` | No | Raw UTF-8 source text | Actual source code snippet injected into the LLM prompt context. |
| `startLine` | `integer` | No | `>= 1` | 1-based starting line number in `filePath`. |
| `endLine` | `integer` | No | `>= startLine` | 1-based ending line number in `filePath`. |
| `commitSha` | `keyword` | No | 40-char hex Git SHA | Commit hash from which this chunk was extracted. |
| `branch` | `keyword` | No | Branch name (e.g., `main`) | Branch indexed during this run. |
| `lastUpdated` | `keyword` / `datetime` | No | ISO-8601 UTC timestamp | Timestamp when the point was upserted (stored as ISO-8601 string, e.g., `2026-11-26T14:20:00Z`). |

#### Collection & Index Initialization (`qdrant-client`)

```python
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PayloadSchemaType, VectorParams

def ensure_code_embeddings_collection(client: QdrantClient, vector_dim: int = 384) -> None:
    if not client.collection_exists("code_embeddings"):
        client.create_collection(
            collection_name="code_embeddings",
            vectors_config=VectorParams(size=vector_dim, distance=Distance.COSINE),
        )

    # Create payload indexes for fast pre-filtering during ANN search and deletion
    for field in ("repositoryId", "userId", "filePath", "language"):
        client.create_payload_index(
            collection_name="code_embeddings",
            field_name=field,
            field_schema=PayloadSchemaType.KEYWORD,
        )
```

### 4.3 Filtering by Repository During Search

Every vector similarity search **must** include a `must` filter on `repositoryId` (and optionally `userId` or `language`) so Qdrant never leaks code chunks from another repository into an LLM prompt. Qdrant evaluates the indexed `keyword` filter first (or traverses the HNSW graph with filter awareness), guaranteeing high recall within the target repository.

```python
from qdrant_client.models import FieldCondition, Filter, MatchValue

def search_repository_chunks(
    client: QdrantClient,
    query_vector: list[float],
    repository_id: str,
    user_id: str,
    language: str | None = None,
    top_k: int = 8,
):
    conditions = [
        FieldCondition(key="repositoryId", match=MatchValue(value=repository_id)),
        FieldCondition(key="userId", match=MatchValue(value=user_id)),
    ]
    if language:
        conditions.append(
            FieldCondition(key="language", match=MatchValue(value=language))
        )

    return client.query_points(
        collection_name="code_embeddings",
        query=query_vector,
        query_filter=Filter(must=conditions),
        limit=top_k,
        with_payload=True,
    ).points
```

### 4.4 Deleting All Vectors During Re-Indexing

When a repository is re-indexed (either manually from the UI or after a `push` webhook on `defaultBranch`) or disconnected by the user, stale code chunks from deleted or refactored files must be purged so the AI never cites outdated code.

Using `FilterSelector` with the indexed `repositoryId` field removes all points for that repository in a single server-side operation without needing to track individual point UUIDs in MongoDB:

```python
from qdrant_client.models import FieldCondition, Filter, FilterSelector, MatchValue

def delete_repository_vectors(client: QdrantClient, repository_id: str) -> None:
    client.delete(
        collection_name="code_embeddings",
        points_selector=FilterSelector(
            filter=Filter(
                must=[
                    FieldCondition(
                        key="repositoryId",
                        match=MatchValue(value=repository_id),
                    )
                ]
            )
        ),
        wait=True,  # Wait for segment update before upserting new chunks
    )
```

> **Re-Indexing Consistency Tip:** For large repositories, if you want zero search downtime during a full re-index, upsert the new commit's chunks first (with the new `commitSha` in the payload), and once upsert succeeds, delete points where `repositoryId == <id>` AND `commitSha != <newCommitSha>`. For MVP simplicity, deleting all points for `repositoryId` immediately before upserting the fresh index is straightforward and deterministic.

---

## 5. Data Access Patterns

Below are the primary read/write paths across the application, paired with the exact database indexes that keep them fast (`IXSCAN` instead of `COLLSCAN` in MongoDB, and payload-indexed HNSW in Qdrant).

| # | Use Case / Trigger | Store | Query Pattern | Supporting Index | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | **Email/Password Login** | MongoDB (`users`) | `User.findOne({ email }).select("+passwordHash")` | `{ email: 1 }` (unique) | Single-document point lookup. |
| **2** | **GitHub OAuth Sign-In** | MongoDB (`users`) | `User.findOne({ githubId })` | `{ githubId: 1 }` (unique, sparse) | Links returning GitHub users cleanly. |
| **3** | **Dashboard Repository List** | MongoDB (`repositories`) | `Repository.find({ userId }).sort({ connectedAt: -1 }).lean()` | `{ userId: 1 }` | Scopes repositories strictly to the authenticated user. |
| **4** | **Connect / Reconnect Repo** | MongoDB (`repositories`) | `Repository.findOneAndUpdate({ userId, githubId }, ..., { upsert: true, new: true })` | `{ userId: 1, githubId: 1 }` (unique) | Prevents duplicate repository entries per user. |
| **5** | **Webhook Repo Lookup & Stale Check** | MongoDB (`repositories`) | `Repository.find({ indexingStatus: "stale" })` or lookup by `userId` / `githubId` | `{ indexingStatus: 1 }`, `{ userId: 1, githubId: 1 }` | Quickly locates repositories needing background re-indexing. |
| **6** | **Chat Sidebar Thread List** | MongoDB (`conversations`) | `Conversation.find({ userId, repositoryId }).sort({ lastMessageAt: -1 }).limit(20)` | `{ userId: 1 }`, `{ repositoryId: 1 }`, `{ lastMessageAt: -1 }` | Uses `userId`/`repositoryId` filters and sorts by most recent activity. |
| **7** | **Load Chat History** | MongoDB (`messages`) | `Message.find({ conversationId }).sort({ createdAt: 1 }).skip(offset).limit(50)` | `{ conversationId: 1, createdAt: 1 }` (compound) | Compound index both filters by thread and returns messages in pre-sorted chronological order without an in-memory sort. |
| **8** | **Latest Indexing Job Status (Polling)** | MongoDB (`indexing_jobs`) | `IndexingJob.findOne({ repositoryId }).sort({ createdAt: -1 })` and `IndexingJob.find({ status: { $in: ["queued", "processing"] } })` | `{ repositoryId: 1 }`, `{ status: 1 }` | Supports TanStack Query polling from the repository status badge. |
| **9** | **Webhook PR Upsert** | MongoDB (`pull_requests`) | `PullRequest.findOneAndUpdate({ repositoryId, githubPrNumber }, { $set: prData }, { upsert: true, new: true })` | `{ repositoryId: 1, githubPrNumber: 1 }` (unique) | Makes GitHub `pull_request` webhook delivery idempotent even if GitHub retries. |
| **10** | **PR Review History & Repo Summary** | MongoDB (`reviews`) | `Review.find({ pullRequestId }).sort({ createdAt: -1 })` or `Review.find({ repositoryId }).sort({ createdAt: -1 }).limit(10)` | `{ pullRequestId: 1 }`, `{ repositoryId: 1 }` | Retrieves the latest AI review for a PR or recent reviews across a repo. |
| **11** | **RAG Semantic Code Retrieval** | Qdrant (`code_embeddings`) | `query_points` with `Filter(must=[repositoryId, userId, ...])` | Qdrant payload indexes on `repositoryId`, `userId`, `filePath`, `language` | Isolates search to one repository and optional language/file subset. |
| **12** | **Re-Index / Disconnect Cleanup** | Qdrant (`code_embeddings`) | `delete` with `FilterSelector(repositoryId)` | Qdrant payload index on `repositoryId` | Removes all vectors for a repository without scanning other tenants. |

---

## 6. Data Migration Strategy

Because MongoDB is schema-flexible at the storage engine level while Mongoose enforces schemas at the application layer—and Qdrant requires fixed vector dimensions per collection—schema evolution must be handled intentionally.

### 6.1 MongoDB Schema Evolution

1. **Additive, Backward-Compatible Changes (Preferred):**
   - Adding a new optional field (e.g., `repositories.branchFilter` or `reviews.modelVersion`) with a safe `default` in Mongoose requires **no downtime**. Existing documents return the default value when hydrated by Mongoose, and new writes populate the field automatically.
2. **Versioned Migration Scripts (`migrate-mongo`):**
   - For structural changes (renaming fields, backfilling computed stats, changing enum values, or adding a new unique index), place timestamped, **idempotent** migration scripts in `backend/migrations/` using `migrate-mongo`.
   - Every migration defines `up(db)` and `down(db)` functions and records execution state in a `migrations` metadata collection so each script runs exactly once in CI/CD before the updated backend container starts.
3. **Expand-and-Contract Pattern (Zero-Downtime Breaking Changes):**
   - **Expand:** Deploy code that writes both the old field and new field, while reading from new-with-fallback-to-old.
   - **Backfill:** Run a batched migration script (`bulkWrite` in chunks of 500–1,000 docs) to populate the new field on legacy documents.
   - **Contract:** Deploy code reading exclusively from the new field, then drop the legacy field and old index.
4. **Encrypted Token Key Rotation:**
   - Prefix `users.githubAccessToken` with a key version identifier (e.g., `v1:iv:authTag:ciphertext`) so a background migration can decrypt with `v1` and re-encrypt with `v2` cleanly without breaking active sessions.

### 6.2 Qdrant Collection & Embedding Model Migrations

1. **Adding Payload Fields or Indexes:**
   - Payload fields in Qdrant are schemaless JSON. Adding a new payload attribute (e.g., `symbolName`) only requires calling `client.create_payload_index(...)` for the new field if it will be filtered on, then gradually populating it during normal repository re-indexing.
2. **Changing Embedding Models / Vector Dimensions (Breaking Change):**
   - Qdrant **cannot** resize vectors inside an existing collection (e.g., switching from `all-MiniLM-L6-v2` at `384` dimensions to `CodeBERT` at `768` dimensions).
   - Use **Collection Aliasing** for zero-downtime model upgrades:
     1. Create a new physical collection (e.g., `code_embeddings_v2_768`) with the new `VectorParams(size=768, distance=Distance.COSINE)` and payload indexes.
     2. Enqueue BullMQ re-indexing jobs for all active `repositories` (marking them `stale` -> `indexing` -> `completed`) writing into the new collection.
     3. Atomically switch the Qdrant alias `code_embeddings` from `code_embeddings_v1_384` to `code_embeddings_v2_768`.
     4. Delete `code_embeddings_v1_384` once verification passes.

---

## 7. Realistic Example Documents

The following documents trace a single end-to-end scenario for user **Maya Lin** connecting repository **`mayalin/taskflow-api`**, indexing commit `a94a8fe...`, asking a codebase question, and receiving an automated PR review.

### 7.1 `users`

```json
{
  "_id": { "$oid": "674a1a008e12ab0012c31001" },
  "name": "Maya Lin",
  "email": "maya.lin@example.edu",
  "passwordHash": "$2b$12$KIXxPz8Qw4y5q7r9s0t1uO5z1x2y3z4a5b6c7d8e9f0g1h2i3j4k",
  "githubId": "48291044",
  "githubAccessToken": "v1:9f86d081884c7d659a2feaa0:3c4d5e6f7a8b9c0d1e2f3a4b:a1b2c3d4e5f60718293a4b5c6d7e8f90",
  "githubUsername": "mayalin-dev",
  "avatarUrl": "https://avatars.githubusercontent.com/u/48291044?v=4",
  "connectedAt": { "$date": "2026-11-20T09:15:00.000Z" },
  "createdAt": { "$date": "2026-11-20T09:14:12.000Z" },
  "updatedAt": { "$date": "2026-11-20T09:15:00.000Z" }
}
```

### 7.2 `repositories`

```json
{
  "_id": { "$oid": "674a1d108e12ab0012c34001" },
  "userId": { "$oid": "674a1a008e12ab0012c31001" },
  "githubId": 812945302,
  "fullName": "mayalin-dev/taskflow-api",
  "name": "taskflow-api",
  "owner": "mayalin-dev",
  "description": "Event-driven task orchestration REST API built with Express and Redis.",
  "defaultBranch": "main",
  "language": "TypeScript",
  "languages": ["TypeScript", "JavaScript", "Dockerfile"],
  "isPrivate": true,
  "installationId": 55901234,
  "indexingStatus": "completed",
  "lastIndexedAt": { "$date": "2026-11-26T10:04:41.000Z" },
  "lastIndexedCommit": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "totalFiles": 42,
  "totalChunks": 218,
  "connectedAt": { "$date": "2026-11-20T09:18:30.000Z" },
  "createdAt": { "$date": "2026-11-20T09:18:30.000Z" },
  "updatedAt": { "$date": "2026-11-26T10:04:41.000Z" }
}
```

### 7.3 `indexing_jobs`

```json
{
  "_id": { "$oid": "674a2b508e12ab0012c35009" },
  "repositoryId": { "$oid": "674a1d108e12ab0012c34001" },
  "userId": { "$oid": "674a1a008e12ab0012c31001" },
  "status": "completed",
  "progress": {
    "totalFiles": 42,
    "processedFiles": 42,
    "totalChunks": 218
  },
  "startedAt": { "$date": "2026-11-26T10:04:12.000Z" },
  "completedAt": { "$date": "2026-11-26T10:04:41.000Z" },
  "error": null,
  "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "createdAt": { "$date": "2026-11-26T10:04:10.000Z" }
}
```

### 7.4 `conversations`

```json
{
  "_id": { "$oid": "674a31008e12ab0012c36012" },
  "userId": { "$oid": "674a1a008e12ab0012c31001" },
  "repositoryId": { "$oid": "674a1d108e12ab0012c34001" },
  "title": "How are GitHub webhook signatures verified?",
  "messageCount": 2,
  "lastMessageAt": { "$date": "2026-11-26T10:12:08.000Z" },
  "createdAt": { "$date": "2026-11-26T10:12:03.000Z" },
  "updatedAt": { "$date": "2026-11-26T10:12:08.000Z" }
}
```

### 7.5 `messages`

User prompt message:

```json
{
  "_id": { "$oid": "674a31038e12ab0012c37001" },
  "conversationId": { "$oid": "674a31008e12ab0012c36012" },
  "role": "user",
  "content": "How are incoming webhook signatures verified before a job is queued?",
  "citations": [],
  "metadata": {},
  "createdAt": { "$date": "2026-11-26T10:12:03.000Z" }
}
```

Assistant grounded RAG response:

```json
{
  "_id": { "$oid": "674a31088e12ab0012c37002" },
  "conversationId": { "$oid": "674a31008e12ab0012c36012" },
  "role": "assistant",
  "content": "Incoming webhook requests pass through `verifyWebhookSignature` in `src/middleware/verifyWebhook.ts` before reaching the controller. It computes an HMAC-SHA256 digest of `req.rawBody` using `GITHUB_WEBHOOK_SECRET` and compares it against the `x-hub-signature-256` header with `crypto.timingSafeEqual`.",
  "citations": [
    {
      "filePath": "src/middleware/verifyWebhook.ts",
      "startLine": 14,
      "endLine": 36,
      "snippet": "export function verifyWebhookSignature(req: Request, res: Response, next: NextFunction) {\n  const signature = req.get('x-hub-signature-256');\n  if (!signature || !req.rawBody) {\n    return res.status(401).json({ error: 'Missing webhook signature' });\n  }\n  const expected = 'sha256=' + crypto.createHmac('sha256', env.WEBHOOK_SECRET).update(req.rawBody).digest('hex');\n  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {\n    return res.status(401).json({ error: 'Invalid signature' });\n  }\n  return next();\n}"
    }
  ],
  "metadata": {
    "tokenCount": 642,
    "model": "ollama/llama3.1:8b",
    "latencyMs": 1840
  },
  "createdAt": { "$date": "2026-11-26T10:12:08.000Z" }
}
```

### 7.6 `pull_requests`

```json
{
  "_id": { "$oid": "674a40108e12ab0012c38042" },
  "repositoryId": { "$oid": "674a1d108e12ab0012c34001" },
  "userId": { "$oid": "674a1a008e12ab0012c31001" },
  "githubPrNumber": 42,
  "title": "feat: add BullMQ retry backoff and dead-letter logging for task workers",
  "description": "Adds exponential backoff (3 attempts) and structured failure logging when downstream webhooks time out.",
  "author": "alex-chen",
  "baseBranch": "main",
  "headBranch": "feat/worker-retry-backoff",
  "state": "open",
  "changedFiles": 4,
  "additions": 96,
  "deletions": 18,
  "url": "https://github.com/mayalin-dev/taskflow-api/pull/42",
  "analysisStatus": "completed",
  "lastAnalyzedAt": { "$date": "2026-11-26T11:02:19.000Z" },
  "createdAt": { "$date": "2026-11-26T11:01:45.000Z" },
  "updatedAt": { "$date": "2026-11-26T11:02:19.000Z" }
}
```

### 7.7 `reviews`

```json
{
  "_id": { "$oid": "674a40338e12ab0012c39042" },
  "pullRequestId": { "$oid": "674a40108e12ab0012c38042" },
  "repositoryId": { "$oid": "674a1d108e12ab0012c34001" },
  "userId": { "$oid": "674a1a008e12ab0012c31001" },
  "summary": "This PR introduces exponential backoff for BullMQ task workers and improves failure observability. The retry configuration is clean, though two edge cases around buffer length mismatch in signature checks and unguarded JSON parsing in the dead-letter logger should be addressed before merging.",
  "findings": [
    {
      "severity": "high",
      "category": "bug",
      "file": "src/workers/taskWorker.ts",
      "line": 48,
      "endLine": 55,
      "title": "JSON.parse on job.data.payload can throw an uncaught error in failed handler",
      "description": "Inside the worker 'failed' listener, JSON.parse is called without a try/catch block. If a malformed string payload enters the queue, the error handler itself throws and crashes the worker process.",
      "suggestion": "Wrap JSON.parse in a try/catch block and fall back to logging the raw truncated string.",
      "confidence": 0.92
    },
    {
      "severity": "medium",
      "category": "maintainability",
      "file": "src/config/queue.ts",
      "line": 19,
      "endLine": 24,
      "title": "Hardcoded backoff delay prevents environment-specific tuning in tests",
      "description": "The 5000ms base backoff delay is hardcoded inside defaultJobOptions, which can slow down integration tests that assert retry behavior.",
      "suggestion": "Read the base delay from env.QUEUE_BACKOFF_MS with a default of 5000.",
      "confidence": 0.84
    }
  ],
  "stats": {
    "total": 2,
    "critical": 0,
    "high": 1,
    "medium": 1,
    "low": 0
  },
  "model": "ollama/llama3.1:8b",
  "latencyMs": 4320,
  "createdAt": { "$date": "2026-11-26T11:02:19.000Z" }
}
```

### 7.8 Qdrant `code_embeddings` Point

```json
{
  "id": "b7e2f8c4-9d1a-5b3e-8f4c-2a1d9e7b6c04",
  "vector": [
    0.0318, -0.0542, 0.0197, -0.0084, 0.0621, -0.0149,
    "... (384 floats total for all-MiniLM-L6-v2)"
  ],
  "payload": {
    "repositoryId": "674a1d108e12ab0012c34001",
    "userId": "674a1a008e12ab0012c31001",
    "filePath": "src/middleware/verifyWebhook.ts",
    "fileName": "verifyWebhook.ts",
    "language": "typescript",
    "chunkType": "function",
    "content": "export function verifyWebhookSignature(req: Request, res: Response, next: NextFunction) {\n  const signature = req.get('x-hub-signature-256');\n  if (!signature || !req.rawBody) {\n    return res.status(401).json({ error: 'Missing webhook signature' });\n  }\n  const expected = 'sha256=' + crypto.createHmac('sha256', env.WEBHOOK_SECRET).update(req.rawBody).digest('hex');\n  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {\n    return res.status(401).json({ error: 'Invalid signature' });\n  }\n  return next();\n}",
    "startLine": 14,
    "endLine": 36,
    "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
    "branch": "main",
    "lastUpdated": "2026-11-26T10:04:28.000Z"
  }
}
```
