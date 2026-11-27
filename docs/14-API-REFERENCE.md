# 14 — API Reference

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, full-stack engineers, and AI agents working on this repository  
> **Related Docs:** [00-PROJECT-OVERVIEW.md](00-PROJECT-OVERVIEW.md), [01-PRODUCT-REQUIREMENTS.md](01-PRODUCT-REQUIREMENTS.md), [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md), [03-DATABASE-DESIGN.md](03-DATABASE-DESIGN.md), [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md), [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md), [07-BACKGROUND-JOBS-AND-QUEUES.md](07-BACKGROUND-JOBS-AND-QUEUES.md), [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md), [15-ERROR-HANDLING-AND-LOGGING.md](15-ERROR-HANDLING-AND-LOGGING.md)

---

## Table of Contents

1. [Overview](#1-overview)
2. [Authentication Endpoints](#2-authentication-endpoints)
3. [GitHub Endpoints](#3-github-endpoints)
4. [Repository Endpoints](#4-repository-endpoints)
5. [AI Conversation Endpoints](#5-ai-conversation-endpoints)
6. [Pull Request Endpoints](#6-pull-request-endpoints)
7. [Webhook Endpoints](#7-webhook-endpoints)
8. [Internal AI Service API](#8-internal-ai-service-api)

---

## 1. Overview

The **AI Codebase & Pull Request Analyzer** exposes two distinct HTTP API surfaces:

1. **Public Backend API (Node.js + Express, port `3001`)**: Serves the React SPA (`frontend/`) and receives GitHub webhooks. All user-initiated routes are protected by JWT authentication.
2. **Internal AI Service API (Python + FastAPI, port `8000`)**: Runs on the private internal network and is called exclusively by the Express backend and BullMQ workers for code indexing, RAG Q&A, and pull request analysis.

```mermaid
flowchart LR
    FE["React Frontend (:5173 / :80)"] -->|"REST + Bearer JWT (:3001/api/*)"| BE["Node.js Express API (:3001)"]
    GH["GitHub Webhooks"] -->|"POST /api/webhooks/github (HMAC-SHA256)"| BE
    BE -->|"Mongoose ODM"| MONGO[("MongoDB")]
    BE -->|"BullMQ Jobs"| REDIS[("Redis")]
    REDIS -->|"Worker Pull"| WK["BullMQ Workers"]
    BE -->|"Internal REST (No JWT)"| AI["FastAPI AI Service (:8000/api/v1/*)"]
    WK -->|"Internal REST (No JWT)"| AI
    AI -->|"gRPC / HTTP"| QDRANT[("Qdrant (code_embeddings)")]
    AI -->|"LLM Abstraction"| LLM["Ollama (Local) / Groq"]
```

### Base URL & Transport

| Surface | Development Base URL | Production Base URL | Protocol |
| :--- | :--- | :--- | :--- |
| **Backend REST API** | `http://localhost:3001/api` | `https://<your-domain>/api` (via Nginx proxy) | HTTP / HTTPS |
| **Internal AI Service** | `http://localhost:8000/api/v1` | `http://ai-service:8000/api/v1` (Docker internal net) | HTTP (internal only) |

### Request Headers

Every JSON API request to the Node.js backend should include:

```http
Content-Type: application/json
Accept: application/json
Authorization: Bearer <jwt_token>
```

> **Note:** `Authorization` is required on all protected endpoints and omitted on `/api/auth/register`, `/api/auth/login`, `/api/github/callback`, and `/api/webhooks/github`.

### Standard Response Envelopes

Every Node.js backend endpoint returns a consistent JSON envelope so the React frontend (`TanStack Query`) and API clients can handle responses uniformly.

#### Standard Success Response

```json
{
  "success": true,
  "data": {
    "id": "674a1d108e12ab0012c34001"
  },
  "message": "Operation completed successfully"
}
```

#### Standard Error Response

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "field": "email",
        "message": "Must be a valid email address"
      }
    ]
  }
}
```

### Pagination Convention

List endpoints accept `page` (1-indexed, default `1`) and `limit` (default `20`, max `100`) as query parameters:

```text
GET /api/repositories?page=1&limit=20
```

Paginated responses include a `pagination` object inside `data` (or alongside the resource list):

```json
{
  "success": true,
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 42,
      "pages": 3
    }
  }
}
```

### Common HTTP Status Codes & Error Codes

| HTTP Status | Error `code` | Meaning |
| :--- | :--- | :--- |
| `200 OK` | — | Request succeeded synchronously. |
| `201 Created` | — | New resource created (user, repository connection, conversation, message). |
| `202 Accepted` | — | Asynchronous background job queued in BullMQ (`repo-indexing` or `pr-analysis`). |
| `302 Found` | — | Browser redirect (GitHub App installation flow). |
| `400 Bad Request` | `VALIDATION_ERROR` | Missing/invalid request body, query params, or malformed ID. |
| `401 Unauthorized` | `UNAUTHORIZED` / `INVALID_CREDENTIALS` | Missing, expired, or invalid JWT (or invalid webhook signature). |
| `403 Forbidden` | `FORBIDDEN` | Authenticated user does not own or have access to the requested resource. |
| `404 Not Found` | `NOT_FOUND` | Requested repository, conversation, job, or PR does not exist. |
| `409 Conflict` | `CONFLICT` / `EMAIL_ALREADY_EXISTS` | Duplicate resource (email already registered, repo already connected, or indexing already active). |
| `422 Unprocessable Entity` | `REPOSITORY_NOT_INDEXED` | Valid request, but prerequisite state is unmet (e.g., querying a repo whose status is not `indexed`). |
| `502 Bad Gateway` | `GITHUB_API_ERROR` / `AI_SERVICE_ERROR` | Upstream GitHub API or Python AI service returned an error. |
| `503 Service Unavailable` | `AI_SERVICE_UNAVAILABLE` | Python AI service or LLM provider (Ollama/Groq) is unreachable. |

---

## 2. Authentication Endpoints

Authentication uses stateless JSON Web Tokens (`JWT`, `HS256`) signed by the Node.js backend. For token expiration, password hashing (`bcrypt`/`argon2`), and session invalidation details, see [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md).

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend
    participant BE as Express API (:3001)
    participant DB as MongoDB (users)

    User->>FE: Submits login or registration form
    FE->>BE: POST /api/auth/login (or /register)
    BE->>DB: Verify credentials / create user document
    DB-->>BE: User record
    BE->>BE: Sign JWT (sub: userId, exp: 7d)
    BE-->>FE: 200 OK { success: true, data: { user, token } }
    FE->>BE: GET /api/auth/me (Authorization: Bearer <token>)
    BE->>BE: Verify JWT in auth middleware
    BE-->>FE: 200 OK { success: true, data: { user } }
```

---

### `POST /api/auth/register`

Create a new user account and immediately receive a signed JWT.

- **Authentication:** None (Public)
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `name` | `string` | Yes | Trimmed, `2`–`50` characters |
| `email` | `string` | Yes | Valid email format, normalized to lowercase, unique in `users` |
| `password` | `string` | Yes | Minimum `8` characters; must contain at least `1` uppercase letter, `1` lowercase letter, and `1` number |

#### Example Request

```json
{
  "name": "Maya Lin",
  "email": "maya.lin@example.edu",
  "password": "DevPassword2026"
}
```

#### Success Response (`201 Created`)

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "674a1b108e12ab0012c33f01",
      "name": "Maya Lin",
      "email": "maya.lin@example.edu",
      "createdAt": "2026-11-26T14:20:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2NzRhMWIxMDhlMTJhYjAwMTJjMzNmMDEiLCJlbWFpbCI6Im1heWEubGluQGV4YW1wbGUuZWR1IiwiaWF0IjoxNzMyNjMxMDAwLCJleHAiOjE3MzMyMzU4MDB9.signature_here"
  },
  "message": "Account created successfully"
}
```

#### Error Responses

- **`400 Bad Request` (`VALIDATION_ERROR`)** — Invalid email, name length out of range, or weak password:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid registration input",
    "details": [
      {
        "field": "password",
        "message": "Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, and 1 number"
      }
    ]
  }
}
```

- **`409 Conflict` (`EMAIL_ALREADY_EXISTS`)** — An account with this email already exists:

```json
{
  "success": false,
  "error": {
    "code": "EMAIL_ALREADY_EXISTS",
    "message": "An account with this email already exists",
    "details": []
  }
}
```

#### `curl` Example

```bash
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Maya Lin",
    "email": "maya.lin@example.edu",
    "password": "DevPassword2026"
  }'
```

---

### `POST /api/auth/login`

Authenticate an existing user with email and password and receive a JWT token.

- **Authentication:** None (Public)
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `email` | `string` | Yes | Valid email address |
| `password` | `string` | Yes | Non-empty string |

#### Example Request

```json
{
  "email": "maya.lin@example.edu",
  "password": "DevPassword2026"
}
```

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "674a1b108e12ab0012c33f01",
      "name": "Maya Lin",
      "email": "maya.lin@example.edu",
      "githubUsername": "maya-lin",
      "avatarUrl": "https://avatars.githubusercontent.com/u/10482910?v=4",
      "createdAt": "2026-11-26T14:20:00.000Z"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2NzRhMWIxMDhlMTJhYjAwMTJjMzNmMDEiLCJpYXQiOjE3MzI2MzEyMDB9.signature_here"
  },
  "message": "Login successful"
}
```

#### Error Responses

- **`401 Unauthorized` (`INVALID_CREDENTIALS`)** — Email not found or password mismatch (intentionally identical message to prevent account enumeration):

```json
{
  "success": false,
  "error": {
    "code": "INVALID_CREDENTIALS",
    "message": "Invalid email or password",
    "details": []
  }
}
```

#### `curl` Example

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "maya.lin@example.edu",
    "password": "DevPassword2026"
  }'
```

---

### `POST /api/auth/logout`

Invalidate the current session. If token blocklisting is enabled in Redis, the current JWT `jti` is revoked until its natural expiration; otherwise the client discards the stored token.

- **Authentication:** Required (`Bearer <token>`)
- **Request Body:** None

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "message": "Logged out"
}
```

#### Error Responses

- **`401 Unauthorized` (`UNAUTHORIZED`)** — Missing or invalid JWT:

```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Authentication token is missing or invalid",
    "details": []
  }
}
```

---

### `GET /api/auth/me`

Return the profile of the currently authenticated user. Used by the React SPA on startup to hydrate user state and verify whether a GitHub App account is linked.

- **Authentication:** Required (`Bearer <token>`)

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "674a1b108e12ab0012c33f01",
      "name": "Maya Lin",
      "email": "maya.lin@example.edu",
      "githubUsername": "maya-lin",
      "avatarUrl": "https://avatars.githubusercontent.com/u/10482910?v=4",
      "createdAt": "2026-11-26T14:20:00.000Z"
    }
  }
}
```

> **Note:** `githubUsername` and `avatarUrl` are `null` until the user completes the GitHub App installation flow (`GET /api/github/install` → `GET /api/github/callback`).

#### Error Responses

- **`401 Unauthorized` (`UNAUTHORIZED`)** — Missing, expired, or revoked JWT:

```json
{
  "success": false,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Token expired or invalid. Please log in again.",
    "details": []
  }
}
```

---

## 3. GitHub Endpoints

The project uses a **GitHub App** (via `@octokit/app` and `@octokit/rest`) rather than a legacy OAuth App so users can grant access to specific repositories and the backend can mint short-lived (1-hour) installation access tokens. See [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md) for app registration and permission scopes.

---

### `GET /api/github/install`

Initiates the GitHub App installation flow by redirecting the authenticated user to GitHub's hosted installation page.

- **Authentication:** Required (`Bearer <token>`)
- **Behavior:** Generates a short-lived signed `state` token tying the OAuth/installation flow to `req.user.id` (preventing CSRF) and responds with HTTP `302` redirecting to GitHub.

#### Response (`302 Found`)

```http
HTTP/1.1 302 Found
Location: https://github.com/apps/git-analyzer-dev/installations/new?state=eyJ1c2VySWQiOiI2NzRhMWIxMDhlMTJhYjAwMTJjMzNmMDEiLCJub25jZSI6ImE5ZjNjMiJ9
```

#### Error Responses

- **`401 Unauthorized` (`UNAUTHORIZED`)** — User is not authenticated.

---

### `GET /api/github/callback`

Handles the browser redirect back from GitHub after the user installs or updates the GitHub App and authorizes access.

- **Authentication:** None (validated via the signed `state` parameter created in `GET /api/github/install`)

#### Query Parameters

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `code` | `string` | Yes | Temporary GitHub OAuth code exchanged for user identity (`githubUsername`, `avatarUrl`) |
| `installation_id` | `string` | Yes | Numeric GitHub App installation ID granted by the user |
| `setup_action` | `string` | No | Action performed on GitHub (`install` or `update`) |
| `state` | `string` | Conditional | Signed anti-CSRF state mapping back to the user in MongoDB |

#### Example Request

```http
GET /api/github/callback?code=4a8c91e0b7f2d1123456&installation_id=58291044&setup_action=install
```

#### Response (`302 Found`)

Exchanges `code` via Octokit, verifies `installation_id`, saves the installation ID and GitHub profile fields (`githubUsername`, `avatarUrl`) onto the MongoDB `users` document, and redirects to the React dashboard:

```http
HTTP/1.1 302 Found
Location: http://localhost:5173/app/dashboard?github=connected&installation_id=58291044
```

#### Error Responses

- **`400 Bad Request` (`VALIDATION_ERROR`)** — Missing `code` or `installation_id`:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Missing required GitHub callback parameters (code or installation_id)",
    "details": []
  }
}
```

- **`502 Bad Gateway` (`GITHUB_API_ERROR`)** — GitHub rejected the `code` exchange or installation verification.

---

### `GET /api/github/repositories`

Lists GitHub repositories accessible to the authenticated user through their linked GitHub App installation(s). This endpoint queries GitHub in real time via Octokit so the user can choose which repositories to connect to `Git-Analyzer`.

- **Authentication:** Required (`Bearer <token>`)

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `page` | `integer` | `1` | GitHub API result page (1-indexed) |
| `per_page` | `integer` | `30` | Repositories per page (`1`–`100`) |

#### Example Request

```http
GET /api/github/repositories?page=1&per_page=30
Authorization: Bearer <jwt_token>
```

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "repositories": [
      {
        "githubId": 84920112,
        "fullName": "maya-lin/taskflow-api",
        "name": "taskflow-api",
        "owner": "maya-lin",
        "description": "Task management REST API built with Express, MongoDB, and BullMQ",
        "language": "TypeScript",
        "isPrivate": true,
        "defaultBranch": "main"
      },
      {
        "githubId": 84920455,
        "fullName": "maya-lin/rag-study-notes",
        "name": "rag-study-notes",
        "owner": "maya-lin",
        "description": "FastAPI and Qdrant vector search experiments",
        "language": "Python",
        "isPrivate": false,
        "defaultBranch": "main"
      }
    ],
    "totalCount": 42
  }
}
```

#### Error Responses

- **`400 Bad Request` (`GITHUB_NOT_CONNECTED`)** — User has not installed/linked the GitHub App yet:

```json
{
  "success": false,
  "error": {
    "code": "GITHUB_NOT_CONNECTED",
    "message": "No GitHub App installation found for this account. Visit /api/github/install first.",
    "details": []
  }
}
```

- **`401 Unauthorized` (`UNAUTHORIZED`)** — Missing or invalid JWT.
- **`502 Bad Gateway` (`GITHUB_API_ERROR`)** — Failed to mint installation token or reach GitHub API.

#### `curl` Example

```bash
curl -X GET "http://localhost:3001/api/github/repositories?page=1&per_page=30" \
  -H "Authorization: Bearer $TOKEN"
```

---

## 4. Repository Endpoints

Connected repositories live in the MongoDB `repositories` collection and act as the root resource for indexing jobs (`indexing_jobs`), Qdrant vector namespaces (`code_embeddings`), codebase Q&A (`conversations`), and pull requests (`pull_requests`).

```mermaid
stateDiagram-v2
    [*] --> pending: POST /api/repositories
    pending --> queued: POST /api/repositories/:id/index
    queued --> processing: BullMQ worker picks up job
    processing --> indexed: AI service upserts vectors to Qdrant
    processing --> failed: GitHub / AI service error
    indexed --> queued: Re-index triggered
    failed --> queued: Retry index triggered
```

---

### `GET /api/repositories`

List all repositories connected by the authenticated user in `Git-Analyzer`.

- **Authentication:** Required (`Bearer <token>`)

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `page` | `integer` | `1` | Page number |
| `limit` | `integer` | `20` | Items per page (`1`–`100`) |
| `status` | `string` | — | Optional filter: `pending`, `queued`, `processing`, `indexed`, `failed` |
| `search` | `string` | — | Optional case-insensitive substring match against `fullName` |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "repositories": [
      {
        "id": "674a1d108e12ab0012c34001",
        "githubId": 84920112,
        "fullName": "maya-lin/taskflow-api",
        "name": "taskflow-api",
        "owner": "maya-lin",
        "description": "Task management REST API built with Express, MongoDB, and BullMQ",
        "language": "TypeScript",
        "isPrivate": true,
        "defaultBranch": "main",
        "indexingStatus": "indexed",
        "lastCommitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
        "lastIndexedAt": "2026-11-26T14:32:10.000Z",
        "stats": {
          "fileCount": 68,
          "chunkCount": 412
        },
        "createdAt": "2026-11-26T14:25:00.000Z",
        "updatedAt": "2026-11-26T14:32:10.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "pages": 1
    }
  }
}
```

#### Error Responses

- **`401 Unauthorized` (`UNAUTHORIZED`)** — Missing or invalid JWT.

---

### `POST /api/repositories`

Connect a GitHub repository to `Git-Analyzer`. Verifies that the user's GitHub App installation has access to `githubId` / `fullName`, saves the repository document in MongoDB, and optionally triggers an initial indexing job.

- **Authentication:** Required (`Bearer <token>`)
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `githubId` | `number` | Yes | Numeric GitHub repository ID (from `GET /api/github/repositories`) |
| `fullName` | `string` | Yes | `owner/repo` slug (e.g., `"maya-lin/taskflow-api"`) |
| `defaultBranch` | `string` | No | Branch to index; defaults to the repo's GitHub `default_branch` |
| `autoIndex` | `boolean` | No | If `true` (default), immediately enqueues an indexing job in BullMQ |

#### Example Request

```json
{
  "githubId": 84920112,
  "fullName": "maya-lin/taskflow-api",
  "defaultBranch": "main",
  "autoIndex": true
}
```

#### Success Response (`201 Created`)

```json
{
  "success": true,
  "data": {
    "repository": {
      "id": "674a1d108e12ab0012c34001",
      "githubId": 84920112,
      "fullName": "maya-lin/taskflow-api",
      "name": "taskflow-api",
      "owner": "maya-lin",
      "description": "Task management REST API built with Express, MongoDB, and BullMQ",
      "language": "TypeScript",
      "isPrivate": true,
      "defaultBranch": "main",
      "indexingStatus": "queued",
      "lastCommitSha": null,
      "lastIndexedAt": null,
      "stats": {
        "fileCount": 0,
        "chunkCount": 0
      },
      "createdAt": "2026-11-26T14:25:00.000Z"
    },
    "indexingJob": {
      "id": "674a1d228e12ab0012c34010",
      "status": "queued",
      "progress": 0
    }
  },
  "message": "Repository connected and queued for indexing"
}
```

#### Error Responses

- **`400 Bad Request` (`VALIDATION_ERROR`)** — Missing `githubId` or invalid `fullName`.
- **`403 Forbidden` (`FORBIDDEN`)** — GitHub App installation does not grant access to this repository.
- **`409 Conflict` (`CONFLICT`)** — Repository is already connected for this user:

```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "Repository maya-lin/taskflow-api is already connected",
    "details": []
  }
}
```

#### `curl` Example

```bash
curl -X POST http://localhost:3001/api/repositories \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "githubId": 84920112,
    "fullName": "maya-lin/taskflow-api",
    "autoIndex": true
  }'
```

---

### `GET /api/repositories/:id`

Retrieve full metadata, indexing statistics, and latest job state for a specific connected repository.

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the repository |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "repository": {
      "id": "674a1d108e12ab0012c34001",
      "githubId": 84920112,
      "fullName": "maya-lin/taskflow-api",
      "name": "taskflow-api",
      "owner": "maya-lin",
      "description": "Task management REST API built with Express, MongoDB, and BullMQ",
      "language": "TypeScript",
      "isPrivate": true,
      "defaultBranch": "main",
      "indexingStatus": "indexed",
      "lastCommitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
      "lastIndexedAt": "2026-11-26T14:32:10.000Z",
      "stats": {
        "fileCount": 68,
        "chunkCount": 412,
        "pullRequestCount": 5,
        "conversationCount": 3
      },
      "createdAt": "2026-11-26T14:25:00.000Z",
      "updatedAt": "2026-11-26T14:32:10.000Z"
    }
  }
}
```

#### Error Responses

- **`400 Bad Request` (`VALIDATION_ERROR`)** — Invalid MongoDB ObjectId format.
- **`403 Forbidden` (`FORBIDDEN`)** — Repository belongs to another user.
- **`404 Not Found` (`NOT_FOUND`)** — Repository does not exist.

---

### `DELETE /api/repositories/:id`

Disconnect a repository from `Git-Analyzer`. Performs a cascade cleanup across MongoDB (`repositories`, `indexing_jobs`, `conversations`, `messages`, `pull_requests`, `reviews`) and instructs the Python AI service to delete all vectors matching `repository_id` in Qdrant (`code_embeddings`).

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the repository |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "deletedRepositoryId": "674a1d108e12ab0012c34001",
    "vectorsRemoved": true
  },
  "message": "Repository disconnected and all indexed data removed"
}
```

#### Error Responses

- **`403 Forbidden` (`FORBIDDEN`)** — Repository belongs to another user.
- **`404 Not Found` (`NOT_FOUND`)** — Repository not found.
- **`502 Bad Gateway` (`AI_SERVICE_ERROR`)** — Failed to purge vectors from Qdrant.

---

### `POST /api/repositories/:id/index`

Trigger an asynchronous full index or re-index of the repository. Immediately creates an `indexing_jobs` document and pushes a job onto the BullMQ `repo-indexing` queue so the HTTP request never blocks.

- **Authentication:** Required (`Bearer <token>`)
- **Content-Type:** `application/json` (optional body)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the repository |

#### Request Body Schema (Optional)

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `branch` | `string` | No | `repository.defaultBranch` | Specific branch to fetch and index |
| `force` | `boolean` | No | `false` | If `true`, re-indexes even if `lastCommitSha` matches GitHub HEAD |

#### Example Request

```json
{
  "branch": "main",
  "force": true
}
```

#### Success Response (`202 Accepted`)

```json
{
  "success": true,
  "data": {
    "job": {
      "id": "674a1e048e12ab0012c34055",
      "repositoryId": "674a1d108e12ab0012c34001",
      "bullJobId": "repo-index-674a1d108e12ab0012c34001-1732631524",
      "branch": "main",
      "status": "queued",
      "progress": 0,
      "createdAt": "2026-11-26T14:35:00.000Z"
    }
  },
  "message": "Repository indexing job queued"
}
```

#### Error Responses

- **`404 Not Found` (`NOT_FOUND`)** — Repository not found.
- **`409 Conflict` (`CONFLICT`)** — An indexing job for this repository is already `queued` or `processing`:

```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "An indexing job is already in progress for this repository",
    "details": [
      {
        "activeJobId": "674a1e048e12ab0012c34055",
        "status": "processing"
      }
    ]
  }
}
```

#### `curl` Example

```bash
curl -X POST http://localhost:3001/api/repositories/674a1d108e12ab0012c34001/index \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "force": true }'
```

---

### `GET /api/repositories/:id/index/status`

Retrieve the latest indexing job status and progress metrics for a repository. The React frontend polls this endpoint with TanStack Query (`refetchInterval`) while indexing is in progress.

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the repository |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "repositoryId": "674a1d108e12ab0012c34001",
    "indexingStatus": "processing",
    "job": {
      "id": "674a1e048e12ab0012c34055",
      "status": "processing",
      "stage": "chunking_and_embedding",
      "progress": 65,
      "totalFiles": 68,
      "processedFiles": 44,
      "totalChunks": 270,
      "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
      "errorMessage": null,
      "startedAt": "2026-11-26T14:35:02.000Z",
      "completedAt": null
    }
  }
}
```

> **Job `status` values:** `queued` | `processing` | `completed` | `failed`  
> **Job `stage` values:** `queued` | `fetching_files` | `chunking_and_embedding` | `completed` | `failed`

#### Error Responses

- **`404 Not Found` (`NOT_FOUND`)** — Repository not found or has no indexing jobs yet.

---

## 5. AI Conversation Endpoints

Conversations persist multi-turn Q&A sessions against an indexed repository using the MongoDB `conversations` and `messages` collections. Each assistant message stores verifiable source citations returned by the Python RAG pipeline. See [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md) for chunk retrieval and prompt assembly details.

---

### `GET /api/conversations`

List codebase Q&A conversations owned by the authenticated user, optionally filtered by repository.

- **Authentication:** Required (`Bearer <token>`)

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `repositoryId` | `string` | — | Optional MongoDB ObjectId to filter conversations for a single repo |
| `page` | `integer` | `1` | Page number |
| `limit` | `integer` | `20` | Items per page (`1`–`100`) |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "conversations": [
      {
        "id": "674a1f9c8e12ab0012c34567",
        "repositoryId": "674a1d108e12ab0012c34001",
        "repositoryFullName": "maya-lin/taskflow-api",
        "title": "JWT Auth Middleware & Queue Workers",
        "messageCount": 4,
        "lastMessageAt": "2026-11-26T14:48:12.000Z",
        "createdAt": "2026-11-26T14:45:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "pages": 1
    }
  }
}
```

#### Error Responses

- **`401 Unauthorized` (`UNAUTHORIZED`)** — Missing or invalid JWT.

---

### `POST /api/conversations`

Create a new conversation thread for an indexed repository.

- **Authentication:** Required (`Bearer <token>`)
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `repositoryId` | `string` | Yes | Valid MongoDB ObjectId of a connected repository owned by the user |
| `title` | `string` | No | Optional title (`1`–`120` chars); defaults to `"New Codebase Chat"` until first message |

#### Example Request

```json
{
  "repositoryId": "674a1d108e12ab0012c34001",
  "title": "Authentication & Rate Limiting Flow"
}
```

#### Success Response (`201 Created`)

```json
{
  "success": true,
  "data": {
    "conversation": {
      "id": "674a1f9c8e12ab0012c34567",
      "repositoryId": "674a1d108e12ab0012c34001",
      "userId": "674a1b108e12ab0012c33f01",
      "title": "Authentication & Rate Limiting Flow",
      "messageCount": 0,
      "createdAt": "2026-11-26T14:45:00.000Z",
      "updatedAt": "2026-11-26T14:45:00.000Z"
    }
  },
  "message": "Conversation created"
}
```

#### Error Responses

- **`400 Bad Request` (`VALIDATION_ERROR`)** — Missing or invalid `repositoryId`.
- **`404 Not Found` (`NOT_FOUND`)** — Repository not found.
- **`422 Unprocessable Entity` (`REPOSITORY_NOT_INDEXED`)** — Repository has not finished indexing yet.

---

### `GET /api/conversations/:id`

Retrieve a conversation along with its chronological message history and code citations.

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the conversation |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "conversation": {
      "id": "674a1f9c8e12ab0012c34567",
      "repositoryId": "674a1d108e12ab0012c34001",
      "title": "Authentication & Rate Limiting Flow",
      "createdAt": "2026-11-26T14:45:00.000Z",
      "updatedAt": "2026-11-26T14:48:12.000Z"
    },
    "messages": [
      {
        "id": "674a1fa88e12ab0012c34570",
        "role": "user",
        "content": "How does the JWT authentication middleware validate incoming tokens?",
        "citations": [],
        "createdAt": "2026-11-26T14:48:09.000Z"
      },
      {
        "id": "674a1fab8e12ab0012c34571",
        "role": "assistant",
        "content": "Incoming requests are validated by `authenticateJwt` in `src/middleware/auth.middleware.ts`. It extracts the `Authorization: Bearer <token>` header, verifies the signature with `JWT_SECRET` using `jsonwebtoken.verify()`, and attaches `req.user` before calling `next()`.",
        "citations": [
          {
            "filePath": "src/middleware/auth.middleware.ts",
            "symbolName": "authenticateJwt",
            "startLine": 14,
            "endLine": 41,
            "score": 0.91,
            "snippet": "export function authenticateJwt(req: Request, res: Response, next: NextFunction) {"
          }
        ],
        "provider": "ollama",
        "model": "llama3.1:8b",
        "latencyMs": 1340,
        "createdAt": "2026-11-26T14:48:12.000Z"
      }
    ]
  }
}
```

#### Error Responses

- **`403 Forbidden` (`FORBIDDEN`)** — Conversation belongs to another user.
- **`404 Not Found` (`NOT_FOUND`)** — Conversation not found.

---

### `POST /api/conversations/:id/messages`

Submit a natural-language question inside a conversation. The backend verifies that the repository is indexed, saves the user message, sends the query + recent conversation history to the Python AI service (`POST /api/v1/query`), saves the assistant response with citations in `messages`, and returns both messages.

- **Authentication:** Required (`Bearer <token>`)
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Constraints |
| :--- | :--- | :--- | :--- |
| `content` | `string` | Yes | Question text (`1`–`2000` characters) |
| `topK` | `integer` | No | Number of Qdrant chunks to retrieve (`1`–`15`, default `6`) |

#### Example Request

```json
{
  "content": "Where are BullMQ background jobs defined and retried?",
  "topK": 6
}
```

#### Success Response (`201 Created`)

```json
{
  "success": true,
  "data": {
    "userMessage": {
      "id": "674a20108e12ab0012c34580",
      "conversationId": "674a1f9c8e12ab0012c34567",
      "role": "user",
      "content": "Where are BullMQ background jobs defined and retried?",
      "createdAt": "2026-11-26T14:52:00.000Z"
    },
    "assistantMessage": {
      "id": "674a20148e12ab0012c34581",
      "conversationId": "674a1f9c8e12ab0012c34567",
      "role": "assistant",
      "content": "Queues are initialized in `src/services/queue.service.ts` with `attempts: 3` and exponential backoff (`delay: 5000` ms). Workers consuming those queues are registered in `src/workers/task.worker.ts`.",
      "citations": [
        {
          "filePath": "src/services/queue.service.ts",
          "symbolName": "createTaskQueue",
          "startLine": 8,
          "endLine": 29,
          "score": 0.89,
          "snippet": "export const taskQueue = new Queue('tasks', { defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 5000 } } });"
        },
        {
          "filePath": "src/workers/task.worker.ts",
          "symbolName": "processTaskJob",
          "startLine": 19,
          "endLine": 54,
          "score": 0.84,
          "snippet": "export async function processTaskJob(job: Job) {"
        }
      ],
      "provider": "ollama",
      "model": "llama3.1:8b",
      "latencyMs": 1480,
      "createdAt": "2026-11-26T14:52:02.000Z"
    }
  },
  "message": "Answer generated"
}
```

#### Error Responses

- **`400 Bad Request` (`VALIDATION_ERROR`)** — Empty `content` or `topK` out of bounds.
- **`422 Unprocessable Entity` (`REPOSITORY_NOT_INDEXED`)** — Repository is not in `indexed` state.
- **`503 Service Unavailable` (`AI_SERVICE_UNAVAILABLE`)** — FastAPI AI service or Ollama/Groq could not be reached.

#### `curl` Example

```bash
curl -X POST http://localhost:3001/api/conversations/674a1f9c8e12ab0012c34567/messages \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "content": "Where are BullMQ background jobs defined and retried?",
    "topK": 6
  }'
```

---

## 6. Pull Request Endpoints

Pull request endpoints let users browse pull requests synced from GitHub (`pull_requests` collection), trigger on-demand AI reviews via BullMQ (`pr-analysis` queue), and inspect structured findings (`reviews` collection).

---

### `GET /api/repositories/:repoId/pull-requests`

List pull requests for a connected repository. Syncs metadata from GitHub via Octokit (when `sync=true` or cache is stale) and returns paginated pull request records.

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `repoId` | `string` | MongoDB ObjectId of the repository |

#### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `state` | `string` | `all` | Filter by PR state: `open`, `closed`, `merged`, `all` |
| `sync` | `boolean` | `false` | If `true`, force-refresh PR list from GitHub API before returning |
| `page` | `integer` | `1` | Page number |
| `limit` | `integer` | `20` | Items per page (`1`–`100`) |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "pullRequests": [
      {
        "id": "674a21008e12ab0012c34700",
        "repositoryId": "674a1d108e12ab0012c34001",
        "githubPrId": 2194081123,
        "number": 14,
        "title": "feat: add rate limiting to auth endpoints",
        "author": "maya-lin",
        "state": "open",
        "headBranch": "feat/auth-rate-limit",
        "baseBranch": "main",
        "headSha": "c3d91a04f1e28b7a5d0192837465abcd1234ef56",
        "changedFilesCount": 4,
        "additions": 118,
        "deletions": 12,
        "reviewStatus": "reviewed",
        "latestRiskLevel": "medium",
        "createdAt": "2026-11-26T12:10:00.000Z",
        "updatedAt": "2026-11-26T15:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 1,
      "pages": 1
    }
  }
}
```

#### Error Responses

- **`403 Forbidden` (`FORBIDDEN`)** — User does not own the repository.
- **`404 Not Found` (`NOT_FOUND`)** — Repository not found.

---

### `GET /api/pull-requests/:id`

Retrieve detailed metadata, diff statistics, and the latest AI review summary for a single pull request.

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the pull request document |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "pullRequest": {
      "id": "674a21008e12ab0012c34700",
      "repositoryId": "674a1d108e12ab0012c34001",
      "number": 14,
      "title": "feat: add rate limiting to auth endpoints",
      "description": "Adds Redis-backed rate limiting middleware on /api/auth/login and /api/auth/register.",
      "author": "maya-lin",
      "state": "open",
      "headBranch": "feat/auth-rate-limit",
      "baseBranch": "main",
      "headSha": "c3d91a04f1e28b7a5d0192837465abcd1234ef56",
      "htmlUrl": "https://github.com/maya-lin/taskflow-api/pull/14",
      "changedFiles": [
        {
          "filename": "src/middleware/rateLimit.ts",
          "status": "added",
          "additions": 64,
          "deletions": 0
        },
        {
          "filename": "src/routes/auth.routes.ts",
          "status": "modified",
          "additions": 12,
          "deletions": 2
        }
      ],
      "reviewStatus": "reviewed",
      "latestReview": {
        "id": "674a21508e12ab0012c34750",
        "riskLevel": "medium",
        "findingsCount": 2,
        "createdAt": "2026-11-26T15:00:00.000Z"
      }
    }
  }
}
```

#### Error Responses

- **`403 Forbidden` (`FORBIDDEN`)** — User does not own the parent repository.
- **`404 Not Found` (`NOT_FOUND`)** — Pull request not found.

---

### `POST /api/pull-requests/:id/analyze`

Enqueue an asynchronous AI pull request analysis job on the BullMQ `pr-analysis` queue. The worker fetches the PR diff via Octokit, retrieves surrounding symbol context from Qdrant via the Python AI service (`POST /api/v1/analyze-pr`), and stores the resulting review in MongoDB `reviews`.

- **Authentication:** Required (`Bearer <token>`)
- **Content-Type:** `application/json` (optional body)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the pull request document |

#### Request Body Schema (Optional)

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `postToGitHub` | `boolean` | No | `false` | If `true`, posts the AI review summary as a PR comment on GitHub via Octokit |

#### Example Request

```json
{
  "postToGitHub": false
}
```

#### Success Response (`202 Accepted`)

```json
{
  "success": true,
  "data": {
    "review": {
      "id": "674a21508e12ab0012c34750",
      "pullRequestId": "674a21008e12ab0012c34700",
      "status": "queued",
      "commitSha": "c3d91a04f1e28b7a5d0192837465abcd1234ef56",
      "createdAt": "2026-11-26T14:58:00.000Z"
    }
  },
  "message": "Pull request analysis queued"
}
```

#### Error Responses

- **`404 Not Found` (`NOT_FOUND`)** — Pull request not found.
- **`409 Conflict` (`CONFLICT`)** — Analysis is already `queued` or `processing` for this PR commit SHA.

#### `curl` Example

```bash
curl -X POST http://localhost:3001/api/pull-requests/674a21008e12ab0012c34700/analyze \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "postToGitHub": false }'
```

---

### `GET /api/pull-requests/:id/reviews`

Retrieve all AI-generated reviews and detailed line-level findings for a pull request (ordered newest first).

- **Authentication:** Required (`Bearer <token>`)

#### Path Parameters

| Parameter | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | MongoDB ObjectId of the pull request document |

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "reviews": [
      {
        "id": "674a21508e12ab0012c34750",
        "pullRequestId": "674a21008e12ab0012c34700",
        "commitSha": "c3d91a04f1e28b7a5d0192837465abcd1234ef56",
        "status": "completed",
        "summary": "This PR introduces Redis-backed sliding-window rate limiting on login and registration routes. Core logic is clean, but error fallback behavior when Redis is unavailable should fail open or return 503 explicitly, and proxy IP forwarding needs configuration.",
        "riskLevel": "medium",
        "findings": [
          {
            "severity": "high",
            "category": "security",
            "filePath": "src/middleware/rateLimit.ts",
            "line": 27,
            "title": "Unconfigured trust proxy may cause shared rate-limit buckets",
            "message": "req.ip is used as the rate-limit key without configuring Express 'trust proxy'. Behind Nginx, all users will share the proxy IP and exhaust the login limit globally.",
            "suggestion": "Set app.set('trust proxy', 1) in src/app.ts or key authenticated requests by normalized email + IP."
          },
          {
            "severity": "medium",
            "category": "reliability",
            "filePath": "src/middleware/rateLimit.ts",
            "line": 44,
            "title": "Unhandled Redis connection error in middleware",
            "message": "If Redis disconnects temporarily, await redis.incr() rejects and triggers a 500 Internal Server Error on login.",
            "suggestion": "Wrap the Redis call in a try/catch block and log a warning while allowing requests through or returning a clear 503."
          }
        ],
        "provider": "ollama",
        "model": "llama3.1:8b",
        "createdAt": "2026-11-26T14:58:00.000Z",
        "completedAt": "2026-11-26T15:00:00.000Z"
      }
    ]
  }
}
```

#### Error Responses

- **`403 Forbidden` (`FORBIDDEN`)** — User does not own the parent repository.
- **`404 Not Found` (`NOT_FOUND`)** — Pull request not found.

---

## 7. Webhook Endpoints

GitHub delivers real-time events to the Node.js backend whenever code is pushed, pull requests are opened/updated, or GitHub App installations change. See [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md) and [07-BACKGROUND-JOBS-AND-QUEUES.md](07-BACKGROUND-JOBS-AND-QUEUES.md) for event processing details.

```mermaid
flowchart TD
    GH["GitHub Webhook Delivery"] -->|"POST /api/webhooks/github"| RAW["Capture Raw Body Buffer (express.raw)"]
    RAW --> SIG{"Verify X-Hub-Signature-256 (HMAC-SHA256 + timingSafeEqual)"}
    SIG -->|"Invalid / Missing"| R401["Return 401 Unauthorized"]
    SIG -->|"Valid"| EVT{"Check X-GitHub-Event"}
    EVT -->|"pull_request (opened/synchronize/reopened)"| QPR["Upsert pull_requests + Enqueue pr-analysis"]
    EVT -->|"push (default branch)"| QIDX["Enqueue repo-indexing"]
    EVT -->|"installation / installation_repositories"| SYNC["Update user installation records"]
    EVT -->|"Other events"| R200["Return 200 OK (ignored)"]
    QPR --> R202["Return 202 Accepted (<100ms)"]
    QIDX --> R202
    SYNC --> R200
```

---

### `POST /api/webhooks/github`

Receives and verifies webhook events from GitHub.

- **Authentication:** None (JWT is **not** used). Authenticated exclusively via GitHub's `X-Hub-Signature-256` HMAC-SHA256 signature header.
- **Timeout Budget:** GitHub requires a response within **10 seconds**. This endpoint validates the signature, enqueues background work in BullMQ, and immediately responds `202 Accepted`.

#### Required Headers

| Header | Required | Description |
| :--- | :--- | :--- |
| `X-GitHub-Event` | Yes | Event type: `pull_request`, `push`, `installation`, `installation_repositories`, `ping` |
| `X-GitHub-Delivery` | Yes | Unique UUID identifying the delivery (useful for idempotency & logs) |
| `X-Hub-Signature-256` | Yes | HMAC-SHA256 signature formatted as `sha256=<hex_digest>` |
| `Content-Type` | Yes | `application/json` |

#### Signature Verification Requirements

Express must preserve the **exact raw request bytes** (`req.rawBody`) before JSON parsing; re-serializing `JSON.stringify(req.body)` can change whitespace/key order and break signature verification:

```javascript
// backend/src/middleware/verifyWebhook.js
import crypto from 'crypto';

export function verifyGitHubSignature(req, res, next) {
  const signature = req.get('X-Hub-Signature-256');
  const secret = process.env.GITHUB_WEBHOOK_SECRET;

  if (!signature || !secret || !req.rawBody) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Missing webhook signature or raw payload',
        details: []
      }
    });
  }

  const expected =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');

  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid GitHub webhook signature',
        details: []
      }
    });
  }

  return next();
}
```

#### Supported Events & Actions

| `X-GitHub-Event` | Handled Actions | Backend Action |
| :--- | :--- | :--- |
| `pull_request` | `opened`, `synchronize`, `reopened` | Upserts `pull_requests` doc in MongoDB and enqueues `pr-analysis` BullMQ job. |
| `pull_request` | `closed` | Updates `pull_requests.state` (`closed` or `merged`) in MongoDB. |
| `push` | Default branch push | Enqueues `repo-indexing` BullMQ job if repo is connected. |
| `installation` | `created`, `deleted` | Links or removes installation access in MongoDB `users`. |
| `installation_repositories` | `added`, `removed` | Syncs accessible repository list for the installation. |
| `ping` | — | Returns `200 OK` verifying webhook configuration. |

#### Example Request (`pull_request` event)

```json
{
  "action": "opened",
  "number": 14,
  "pull_request": {
    "id": 2194081123,
    "number": 14,
    "title": "feat: add rate limiting to auth endpoints",
    "body": "Adds Redis-backed rate limiting middleware on auth routes.",
    "state": "open",
    "user": { "login": "maya-lin" },
    "head": {
      "ref": "feat/auth-rate-limit",
      "sha": "c3d91a04f1e28b7a5d0192837465abcd1234ef56"
    },
    "base": {
      "ref": "main"
    },
    "html_url": "https://github.com/maya-lin/taskflow-api/pull/14"
  },
  "repository": {
    "id": 84920112,
    "full_name": "maya-lin/taskflow-api"
  },
  "installation": {
    "id": 58291044
  }
}
```

#### Success Response (`202 Accepted`)

```json
{
  "success": true,
  "data": {
    "deliveryId": "72d3162e-cc78-11ef-8a12-90b11c2d3e4f",
    "event": "pull_request",
    "queued": true,
    "jobId": "pr-analysis-674a21008e12ab0012c34700-1732631880"
  },
  "message": "Webhook accepted for processing"
}
```

#### Error Responses

- **`401 Unauthorized` (`UNAUTHORIZED`)** — Missing or mismatched `X-Hub-Signature-256`.
- **`400 Bad Request` (`VALIDATION_ERROR`)** — Missing `X-GitHub-Event` header or invalid JSON body.

#### `curl` Example (Local Signature Testing)

```bash
PAYLOAD='{"action":"opened","number":14,"repository":{"id":84920112,"full_name":"maya-lin/taskflow-api"}}'
SIG="sha256=$(printf '%s' "$PAYLOAD" | openssl dgst -sha256 -hmac "$GITHUB_WEBHOOK_SECRET" | sed 's/^.* //')"

curl -X POST http://localhost:3001/api/webhooks/github \
  -H "Content-Type: application/json" \
  -H "X-GitHub-Event: pull_request" \
  -H "X-GitHub-Delivery: 72d3162e-cc78-11ef-8a12-90b11c2d3e4f" \
  -H "X-Hub-Signature-256: $SIG" \
  -d "$PAYLOAD"
```

---

## 8. Internal AI Service API

The Python FastAPI service (`ai-service/`, port `8000`) runs on the internal Docker network (`http://ai-service:8000`) and is **never exposed to end users in production**. It does not validate user JWTs and does not connect to MongoDB; instead, it focuses purely on code-aware chunking, Qdrant vector operations (`code_embeddings`), RAG retrieval, and LLM inference via the provider abstraction (`ollama` or `groq`). Interactive Swagger docs are available locally at `http://localhost:8000/docs`.

---

### `POST /api/v1/index`

Chunks repository source files using code-aware AST/language splitters (functions, classes, methods), generates vector embeddings (default `384` dims via `all-MiniLM-L6-v2`), deletes any stale vectors for `repository_id`, and upserts the new points into Qdrant's `code_embeddings` collection.

- **Caller:** BullMQ `repo-indexing` worker (`backend/src/workers/`)
- **Authentication:** Internal network trust (optional `X-Internal-Secret` header)
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `repository_id` | `string` | Yes | MongoDB repository ID used as the tenant filter in Qdrant |
| `commit_sha` | `string` | Yes | Git commit SHA being indexed |
| `replace_existing` | `boolean` | No | Default `true`; deletes previous vectors for `repository_id` before upserting |
| `files` | `array<object>` | Yes | Source files (`path`, `content`, `language`) filtered of binaries/`node_modules` |

#### Example Request

```json
{
  "repository_id": "674a1d108e12ab0012c34001",
  "commit_sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "replace_existing": true,
  "files": [
    {
      "path": "src/middleware/auth.middleware.ts",
      "language": "typescript",
      "content": "import jwt from 'jsonwebtoken';\n\nexport function authenticateJwt(req, res, next) {\n  const header = req.headers.authorization;\n  if (!header?.startsWith('Bearer ')) {\n    return res.status(401).json({ error: 'Unauthorized' });\n  }\n  req.user = jwt.verify(header.slice(7), process.env.JWT_SECRET!);\n  return next();\n}\n"
    }
  ]
}
```

#### Success Response (`200 OK`)

```json
{
  "repository_id": "674a1d108e12ab0012c34001",
  "commit_sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "files_processed": 1,
  "chunks_indexed": 2,
  "embedding_model": "all-MiniLM-L6-v2",
  "vector_dimension": 384,
  "collection": "code_embeddings",
  "duration_ms": 215
}
```

#### Error Responses

- **`422 Unprocessable Entity`** — FastAPI Pydantic validation failure (e.g., empty `repository_id` or malformed `files` entry).
- **`503 Service Unavailable`** — Qdrant connection error.

---

### `POST /api/v1/query`

Executes the Retrieval-Augmented Generation (RAG) pipeline: embeds the user's question, searches Qdrant `code_embeddings` filtered by `repository_id`, builds a grounded prompt with retrieved code chunks and conversation history, and invokes the configured LLM (`ollama` or `groq`).

- **Caller:** Express backend (`backend/src/services/ai.service.js`)
- **Authentication:** Internal network trust
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `repository_id` | `string` | Yes | — | Target repository ID for Qdrant payload filtering |
| `question` | `string` | Yes | — | Natural-language question from the developer |
| `top_k` | `integer` | No | `6` | Maximum code chunks to retrieve (`1`–`15`) |
| `conversation_history` | `array<object>` | No | `[]` | Recent `{ "role": "user" \| "assistant", "content": "..." }` turns |

#### Example Request

```json
{
  "repository_id": "674a1d108e12ab0012c34001",
  "question": "How does authenticateJwt reject requests without a Bearer token?",
  "top_k": 6,
  "conversation_history": [
    {
      "role": "user",
      "content": "Which files handle authentication?"
    },
    {
      "role": "assistant",
      "content": "Authentication middleware is located in src/middleware/auth.middleware.ts."
    }
  ]
}
```

#### Success Response (`200 OK`)

```json
{
  "answer": "In `src/middleware/auth.middleware.ts`, `authenticateJwt` checks `req.headers.authorization`. If the header is missing or does not start with `'Bearer '`, it immediately returns HTTP `401` with `{ \"error\": \"Unauthorized\" }` without calling `next()`.",
  "sources": [
    {
      "file_path": "src/middleware/auth.middleware.ts",
      "symbol_name": "authenticateJwt",
      "symbol_type": "function",
      "start_line": 3,
      "end_line": 10,
      "score": 0.92,
      "snippet": "if (!header?.startsWith('Bearer ')) { return res.status(401).json({ error: 'Unauthorized' }); }"
    }
  ],
  "provider": "ollama",
  "model": "llama3.1:8b",
  "latency_ms": 1185
}
```

#### Error Responses

- **`422 Unprocessable Entity`** — Invalid request payload.
- **`502 Bad Gateway`** — LLM provider returned an invalid or failed completion.
- **`503 Service Unavailable`** — Qdrant or configured LLM provider (Ollama/Groq) unreachable.

#### `curl` Example

```bash
curl -X POST http://localhost:8000/api/v1/query \
  -H "Content-Type: application/json" \
  -d '{
    "repository_id": "674a1d108e12ab0012c34001",
    "question": "How does authenticateJwt reject requests without a Bearer token?",
    "top_k": 6,
    "conversation_history": []
  }'
```

---

### `POST /api/v1/analyze-pr`

Analyzes a pull request diff alongside relevant codebase context retrieved from Qdrant (`code_embeddings`) and returns a structured code review containing an executive summary, overall risk level, and categorized findings.

- **Caller:** BullMQ `pr-analysis` worker (`backend/src/workers/`)
- **Authentication:** Internal network trust
- **Content-Type:** `application/json`

#### Request Body Schema

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `repository_id` | `string` | Yes | MongoDB repository ID for Qdrant context lookup |
| `pr_number` | `integer` | Yes | GitHub pull request number |
| `title` | `string` | Yes | Pull request title |
| `description` | `string` | No | Pull request body/description |
| `diff` | `string` | Yes | Unified git diff string |
| `changed_files` | `array<object>` | Yes | List of `{ "filename", "status", "additions", "deletions", "patch" }` |

#### Example Request

```json
{
  "repository_id": "674a1d108e12ab0012c34001",
  "pr_number": 14,
  "title": "feat: add rate limiting to auth endpoints",
  "description": "Adds Redis-backed rate limiting middleware on login and register routes.",
  "diff": "diff --git a/src/middleware/rateLimit.ts b/src/middleware/rateLimit.ts\nnew file mode 100644\n--- /dev/null\n+++ b/src/middleware/rateLimit.ts\n@@ -0,0 +1,12 @@\n+export async function authRateLimiter(req, res, next) {\n+  const key = `rl:${req.ip}`;\n+  const count = await redis.incr(key);\n+  if (count > 10) return res.status(429).json({ error: 'Too many requests' });\n+  return next();\n+}",
  "changed_files": [
    {
      "filename": "src/middleware/rateLimit.ts",
      "status": "added",
      "additions": 12,
      "deletions": 0
    }
  ]
}
```

#### Success Response (`200 OK`)

```json
{
  "pr_number": 14,
  "summary": "Adds a Redis counter rate limiter for auth endpoints. While simple and fast, the key has no TTL expiration set on first increment and relies on req.ip without trust proxy configuration.",
  "risk_level": "high",
  "findings": [
    {
      "severity": "high",
      "category": "bug",
      "file_path": "src/middleware/rateLimit.ts",
      "line": 3,
      "title": "Redis key never expires (permanent lockout)",
      "message": "redis.incr(key) creates a counter without calling redis.expire(key, windowSeconds), so users exceeding 10 requests will be permanently blocked.",
      "suggestion": "Set an expiration TTL when count === 1 (or use an atomic Lua script / MULTI-EXEC block)."
    },
    {
      "severity": "medium",
      "category": "security",
      "file_path": "src/middleware/rateLimit.ts",
      "line": 2,
      "title": "Missing trust proxy configuration",
      "message": "Using req.ip behind Nginx without Express 'trust proxy' enabled groups all clients under the reverse proxy IP.",
      "suggestion": "Enable app.set('trust proxy', 1) and verify X-Forwarded-For handling."
    }
  ],
  "context_chunks_used": 4,
  "provider": "ollama",
  "model": "llama3.1:8b",
  "latency_ms": 2640
}
```

> **Enum values:**  
> - `risk_level`: `low` | `medium` | `high` | `critical`  
> - `severity`: `info` | `low` | `medium` | `high` | `critical`  
> - `category`: `bug` | `security` | `performance` | `reliability` | `style` | `testing`

#### Error Responses

- **`422 Unprocessable Entity`** — Missing `diff` or invalid `pr_number`.
- **`502 Bad Gateway`** — LLM returned malformed review output after retry.
- **`503 Service Unavailable`** — Qdrant or LLM provider unreachable.

---

### `GET /api/v1/health`

Health and readiness endpoint used by Docker Compose healthchecks and the Node.js backend to verify that the AI service, embedding model, Qdrant vector database, and configured LLM provider are operational.

- **Authentication:** None (Internal network)

#### Success Response (`200 OK`)

```json
{
  "status": "healthy",
  "service": "ai-service",
  "version": "1.0.0",
  "dependencies": {
    "qdrant": {
      "status": "connected",
      "collection": "code_embeddings",
      "vector_size": 384
    },
    "embeddings": {
      "status": "loaded",
      "model": "all-MiniLM-L6-v2"
    },
    "llm": {
      "provider": "ollama",
      "model": "llama3.1:8b",
      "status": "reachable"
    }
  }
}
```

#### Degraded / Unhealthy Response (`503 Service Unavailable`)

```json
{
  "status": "unhealthy",
  "service": "ai-service",
  "version": "1.0.0",
  "dependencies": {
    "qdrant": {
      "status": "unreachable",
      "error": "Connection refused at http://qdrant:6333"
    },
    "embeddings": {
      "status": "loaded",
      "model": "all-MiniLM-L6-v2"
    },
    "llm": {
      "provider": "ollama",
      "model": "llama3.1:8b",
      "status": "reachable"
    }
  }
}
```

#### `curl` Example

```bash
curl -X GET http://localhost:8000/api/v1/health
```

---

## 9. Phase 9 Post-MVP Endpoints (Multi-Branch, Symbols & PR Publishing)

| Surface | Endpoint | Description |
| :--- | :--- | :--- |
| **Backend** | `GET /api/repositories/:id/branches` | Lists GitHub branches merged with indexed branch status (`indexedBranches`). |
| **Backend** | `GET /api/repositories/:id/symbols?q=&branch=` | Searches AST-extracted symbols (`function`, `class`, `method`) in Qdrant scoped by `userId`. |
| **Backend** | `GET /api/repositories/:id/insights?branch=` | Returns directory module distribution, language breakdown, and AST symbol counts. |
| **Backend** | `PATCH /api/repositories/:id/settings` | Updates per-repository settings (`autoPublishPrReviews`, `defaultBranch`). |
| **Backend** | `POST /api/pull-requests/:id/publish` | Publishes a completed AI PR review summary & findings comment onto GitHub via Octokit. |
| **Backend** | `POST /api/conversations/:id/messages/stream` | Proxies live SSE (`text/event-stream`) token responses (supports optional `branch` filter). |
| **AI Service** | `POST /api/v1/index/incremental` | Incrementally clears deleted/modified file vectors and re-embeds changed files on a branch. |
| **AI Service** | `GET /api/v1/index/:repositoryId/branches` | Returns unique indexed branches persisted in Qdrant for a repository. |
| **AI Service** | `GET /api/v1/index/:repositoryId/insights` | Computes language, directory, and symbol distribution telemetry from Qdrant payloads. |
| **AI Service** | `GET /api/v1/symbols` | Direct symbol lookup in Qdrant payload metadata with match-relevance sorting. |
