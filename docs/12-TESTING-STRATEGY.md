# 12 — Testing Strategy

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, contributors, and AI coding agents  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `02-SYSTEM-ARCHITECTURE.md`, `04-API-SPECIFICATION.md`, `05-AI-RAG-PIPELINE.md`, `06-GITHUB-INTEGRATION.md`, `07-BACKGROUND-JOBS-AND-QUEUES.md`, `08-FRONTEND-ARCHITECTURE.md`, `10-SECURITY-AND-AUTHENTICATION.md`

---

## 1. Testing Philosophy

Building a three-service application with React, Node.js/Express, Python/FastAPI, MongoDB, Qdrant, Redis/BullMQ, and local or hosted LLMs introduces unique failure modes: authentication bypasses, broken service-to-service contracts, silent background job failures, stale vector indexes, and hallucinated file citations. Our testing strategy is designed to catch those real bugs quickly without burying contributors in brittle test maintenance.

### Core Principles

1. **Test at Multiple Levels (Unit, Integration, End-to-End)**
   - **Unit tests** verify pure logic in isolation (e.g., AST code chunking, webhook HMAC verification helpers, Zod/Pydantic validation, formatting utilities). They run in milliseconds.
   - **Integration tests** verify boundaries where bugs actually hide: React components wired to TanStack Query and mocked HTTP APIs (MSW), Express routes wired to Mongoose (`mongodb-memory-server`), and FastAPI RAG pipelines wired to test Qdrant collections and deterministic LLM adapters.
   - **End-to-End (E2E) tests** verify critical user journeys across the entire running stack (browser → React → Express → MongoDB/Redis → FastAPI/Qdrant).

```mermaid
flowchart TB
    E2E["End-to-End Tests (Playwright / Manual Smoke)<br/>Slowest • Fewest • Full 3-Service Flow"]
    INT["Integration Tests (RTL + MSW, Jest + Supertest + MongoMemoryServer, pytest + httpx)<br/>Medium Speed • Core Contracts & DB/RAG Boundaries"]
    UNIT["Unit Tests (Vitest, Jest, pytest)<br/>Fastest • Most Numerous • Pure Logic, Chunkers, Parsers, Validators"]

    UNIT --> INT --> E2E
```

2. **Prioritize Critical Paths Over Vanity Coverage Numbers**
   - Reaching 95% test coverage by testing trivial getters or Tailwind class strings wastes time and creates false confidence.
   - Instead, we demand high rigor on **high-risk paths**:
     - JWT authentication, route protection, and repository ownership checks.
     - GitHub webhook signature verification (`X-Hub-Signature-256`) and duplicate delivery idempotency.
     - BullMQ job enqueueing, retry handling, and status persistence in `indexing_jobs`.
     - Code-aware chunking accuracy (`start_line`, `end_line`, `symbol_name`) and RAG citation grounding.
     - PR diff parsing and structured JSON finding extraction.

3. **Test Real Behavior, Not Implementation Details**
   - **Frontend:** Query elements by accessible roles, labels, and visible text (`getByRole`, `getByLabelText`, `findByText`) rather than CSS class names or internal React state hooks.
   - **Backend:** Send real HTTP requests through Supertest against an actual Express app connected to `mongodb-memory-server`, rather than mocking Mongoose `Model.find()` chains.
   - **AI Service:** Assert that chunking produces valid functions/classes with accurate line ranges and that RAG answers cite real repository files—avoid asserting exact LLM prose wording, which is inherently non-deterministic.

---

## 2. Testing Tools

Each service uses the standard, modern testing stack for its runtime ecosystem.

| Layer | Tool | Purpose |
| :--- | :--- | :--- |
| **Frontend** | **Vitest** | Fast Vite-native test runner for unit and component tests |
| **Frontend** | **React Testing Library (RTL)** | DOM rendering and user-centric interaction testing (`userEvent`) |
| **Frontend** | **MSW (Mock Service Worker)** | Network-level REST API mocking for `fetch`/Axios & TanStack Query |
| **Frontend** | **Playwright** *(optional / release gate)* | Cross-browser E2E tests against the full running application |
| **Backend** | **Jest** | Test runner, assertions, and module/timer mocking for Node.js |
| **Backend** | **Supertest** | In-process HTTP assertions against the Express `app` instance |
| **Backend** | **mongodb-memory-server** | Ephemeral, real MongoDB binary in RAM for isolated DB & Mongoose tests |
| **AI Service** | **pytest** | Python test runner, fixtures, parametrization, and async support (`pytest-asyncio`) |
| **AI Service** | **httpx** | Async `AsyncClient` / `TestClient` requests against FastAPI `app` |

### Why These Choices?

- **MSW over mocking `axios`/`fetch` directly:** MSW intercepts requests at the network layer inside Vitest, meaning your actual API client (`frontend/src/services/`), headers, error parsing, and TanStack Query retry logic are all exercised faithfully.
- **`mongodb-memory-server` over mocking Mongoose:** Mocking Mongoose hides schema validation bugs, broken unique indexes, `ObjectId` casting errors, and subtle `.populate()` or pagination mistakes. An in-memory MongoDB instance catches all of them with zero external database setup.
- **`pytest` + `httpx` for FastAPI:** FastAPI is built on Starlette and ASGI. Using `httpx.AsyncClient` with `ASGITransport` lets tests execute real FastAPI dependency injection, Pydantic request/response validation, and async route handlers without binding a network port.

---

## 3. Frontend Testing

Frontend tests live alongside source files (`*.test.ts` / `*.test.tsx`) or under `frontend/tests/`, and run via `npm test` (Vitest with `jsdom` environment).

### 3.1 Component Tests

#### Design System Primitives (`frontend/src/components/ui/`)
Test shared UI primitives (`Button`, `Card`, `Input`, `Badge`, `Modal`, `Spinner`) for:
- **Rendering & Variants:** Primary, secondary, danger, and ghost variants render the expected visible content and attributes.
- **Interactive & Disabled States:** `disabled` or `isLoading` props prevent `onClick` callbacks from firing and expose `aria-busy` / `disabled`.
- **Accessibility:** Inputs associate `<label>` via `htmlFor`/`id`, modals trap or move focus and expose `role="dialog"`, and icon-only buttons define `aria-label`.

#### Feature Components (`frontend/src/components/features/`)
- **`RepoCard`:** Displays repository full name (`owner/repo`), default branch, indexing status badge (`indexed`, `indexing`, `failed`, `pending`), chunk count, and triggers "Index Now" or "Open Chat" actions.
- **`ChatMessage`:** Renders user vs. assistant styling, formats Markdown code blocks, and renders clickable source citation chips (`file_path:start_line-end_line`).
- **`PRFinding`:** Displays severity badge (`critical`, `high`, `medium`, `low`), category tag, file path + line range, explanation, and suggested fix snippet.
- **`FileTree`:** Renders nested directories/files from repository metadata, expands/collapses folders on click, and highlights the selected file.

#### Page Tests (`frontend/src/pages/`)
Render pages (`Dashboard`, `Repositories`, `Chat`, `PullRequests`, `Login`, `Register`) wrapped in `MemoryRouter` and a fresh `QueryClientProvider`:
- Verify loading skeletons appear while MSW delays responses.
- Verify empty states (e.g., *"No repositories connected yet"* with CTA button).
- Verify error banners appear with a working *"Retry"* button when the API returns `500`.
- Verify navigation transitions when clicking a repository or PR row.

### 3.2 Form Validation Tests

Authentication forms are a critical entry point and must enforce client-side validation before issuing network requests:

- **Login Form (`frontend/src/pages/public/LoginPage.tsx`):**
  - Submitting empty fields displays required-field messages without calling `POST /api/auth/login`.
  - Entering an invalid email (`not-an-email`) shows an email format error.
  - Entering valid credentials disables the submit button while pending, then stores the JWT / redirects on `200 OK`.
  - Receiving `401 Unauthorized` displays *"Invalid email or password"* visibly in an `alert` region.
- **Registration Form (`frontend/src/pages/public/RegisterPage.tsx`):**
  - Checks required `name`, `email`, `password`, and `confirmPassword` fields.
  - Enforces minimum password length (e.g., ≥ 8 characters) and displays a mismatch error if `password !== confirmPassword`.
  - Displays server-side `409 Conflict` errors (e.g., *"An account with this email already exists"*).

### 3.3 API Integration Tests (with MSW)

Rather than stubbing TanStack Query hooks directly, test the real hooks (`useRepositories`, `useTriggerIndexing`, `useAskQuestion`, `usePullRequestReview`) against an MSW mock server (`frontend/src/tests/mocks/handlers.ts`):

- **Loading → Success lifecycle:** Assert `isPending` transitions to `isSuccess` with parsed TypeScript data.
- **Error Handling & Retries:** Return `500` twice then `200` (or `400` without retry) to verify TanStack Query's retry policy and error surface.
- **Cache Invalidation:** Triggering `POST /api/repositories/:id/index` invalidates the `['repositories']` query key and triggers a background refetch.

### 3.4 Example Frontend Component + MSW Test

```tsx
// frontend/src/components/features/RepoCard.test.tsx
import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { RepoCard } from './RepoCard';
import type { Repository } from '@/types/repository';

const mockRepo: Repository = {
  _id: '665f1a9c2e8b4d0012a4b710',
  fullName: 'acme/api-gateway',
  defaultBranch: 'main',
  indexingStatus: 'indexed',
  indexedChunksCount: 412,
  lastIndexedAt: '2026-05-10T12:00:00.000Z',
};

const server = setupServer(
  http.post('/api/repositories/:repoId/index', ({ params }) => {
    return HttpResponse.json(
      {
        jobId: 'job-991',
        repositoryId: params.repoId,
        status: 'queued',
      },
      { status: 202 }
    );
  })
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('RepoCard', () => {
  it('renders repository metadata and indexed status badge', () => {
    renderWithProviders(<RepoCard repository={mockRepo} onIndexed={vi.fn()} />);

    expect(screen.getByText('acme/api-gateway')).toBeInTheDocument();
    expect(screen.getByText(/main/i)).toBeInTheDocument();
    expect(screen.getByText(/indexed/i)).toBeInTheDocument();
    expect(screen.getByText(/412 chunks/i)).toBeInTheDocument();
  });

  it('triggers re-indexing via API and notifies parent on success', async () => {
    const user = userEvent.setup();
    const onIndexed = vi.fn();

    renderWithProviders(<RepoCard repository={mockRepo} onIndexed={onIndexed} />);

    const reindexBtn = screen.getByRole('button', { name: /re-index/i });
    await user.click(reindexBtn);

    await waitFor(() => {
      expect(onIndexed).toHaveBeenCalledWith('job-991');
    });
  });

  it('displays an error alert when the indexing endpoint fails', async () => {
    server.use(
      http.post('/api/repositories/:repoId/index', () => {
        return HttpResponse.json(
          { error: { code: 'QUEUE_UNAVAILABLE', message: 'Redis connection failed' } },
          { status: 503 }
        );
      })
    );

    const user = userEvent.setup();
    renderWithProviders(<RepoCard repository={mockRepo} onIndexed={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: /re-index/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /redis connection failed/i
    );
  });
});
```

---

## 4. Backend Testing

Backend tests live under `backend/tests/` split into `unit/` and `integration/`, executed with Jest (`npm test`). See `04-API-SPECIFICATION.md` and `10-SECURITY-AND-AUTHENTICATION.md` for route contracts and JWT rules.

### 4.1 Unit Tests (`backend/tests/unit/`)

Unit tests isolate pure domain logic and service adapters from Express HTTP sockets and live databases:
- **Services (`backend/src/services/`):**
  - `ai.service.js`: Verifies request payload formatting when calling FastAPI (`/api/v1/rag/query`, `/api/v1/pr/analyze`), timeout handling, and mapping AI service `5xx` errors into clean backend service errors.
  - `github.service.js`: Verifies filtering out binary/ignored files (`node_modules`, `dist`, `.lock` files) before sending trees for indexing, and parsing PR metadata from Octokit responses.
  - `queue.service.js`: Verifies BullMQ job names, exponential backoff options, and job deduplication IDs (mocking the BullMQ `Queue` constructor).
- **Utilities & Middleware (`backend/src/utils/`, `backend/src/middleware/`):**
  - Pagination parameter sanitizers (`page >= 1`, `limit` clamped to `[1, 100]`).
  - Standardized error formatter mapping Mongoose `ValidationError` and `CastError` into HTTP `400`/`404` JSON responses.

### 4.2 API Integration Tests (`backend/tests/integration/`)

Integration tests mount `backend/src/app.js` with Supertest against `mongodb-memory-server` (with external dependencies like BullMQ/Redis, Octokit, and FastAPI mocked at the service boundary):

- **Every Endpoint Covered:** Assert both happy paths and failure paths (`400`, `401`, `403`, `404`, `409`).
- **Authentication Flows (`/api/auth/*`):**
  - `POST /api/auth/register`: Creates user, hashes password with bcrypt (never returns `passwordHash`), returns JWT; rejects duplicate email with `409`.
  - `POST /api/auth/login`: Returns valid JWT for correct credentials; returns `401` for wrong password or unknown email.
- **Protected Route Enforcement:**
  - Request without `Authorization` header → `401 Unauthorized`.
  - Request with malformed or expired JWT (`expiresIn: '-1s'`) → `401 Unauthorized`.
  - Request by User A for a repository owned by User B → `403 Forbidden` (or `404` per access-control policy).
- **Repository CRUD & Pagination (`/api/repositories`):**
  - `POST /api/repositories`: Connects a repository with valid metadata → `201 Created`.
  - `GET /api/repositories?page=2&limit=5`: Returns exact slice, `total`, `page`, and `totalPages`.
  - Validation failures: Missing `fullName`, invalid `githubRepoId` type, or invalid `:id` ObjectId format → `400 Bad Request`.

### 4.3 Database Tests

Using `mongodb-memory-server`, explicitly verify Mongoose schemas across the 7 collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`):

- **Schema Validation:** Rejects missing required fields (e.g., `Message` without `role` or `content`), rejects invalid enum values (e.g., `indexing_jobs.status = 'unknown'`).
- **Unique Index Constraints:** Ensure `User.init()` / `Repository.init()` builds indexes before testing that duplicate `email` or duplicate `(userId, githubRepoId)` throws Mongo error code `11000`.
- **Query & Relationship Correctness:** Verify `conversations` queries filter strictly by `repositoryId` and `userId`, and `messages` sort chronologically by `createdAt`.

### 4.4 Webhook Tests (`POST /api/webhooks/github`)

GitHub webhook ingestion is security-sensitive and asynchronous (see `06-GITHUB-INTEGRATION.md` and `07-BACKGROUND-JOBS-AND-QUEUES.md`). Test all three outcomes:

| Scenario | Input Condition | Expected HTTP Status | Expected Side Effect |
| :--- | :--- | :--- | :--- |
| **Valid Signature** | Valid `X-Hub-Signature-256` computed with `GITHUB_WEBHOOK_SECRET` on raw body + `pull_request` event | `202 Accepted` | Enqueues `pr-analysis` BullMQ job; creates/updates `pull_requests` record |
| **Invalid / Missing Signature** | Tampered body, wrong secret, or missing `X-Hub-Signature-256` header | `401 Unauthorized` | Rejects immediately; **zero** DB writes and **zero** BullMQ jobs enqueued |
| **Duplicate Delivery** | Same `X-GitHub-Delivery` UUID sent twice with valid signature | `200 OK` | Returns `{ status: "ignored", reason: "duplicate_delivery" }`; does **not** enqueue a second job |

> [!IMPORTANT]
> Webhook HMAC verification **must** run against the **raw request body bytes** (`express.raw({ type: 'application/json' })`), not `JSON.stringify(req.body)`. Integration tests must send raw JSON strings via Supertest to prove the middleware preserves byte-exact signature checks.

### 4.5 Example Backend API Integration Test

```javascript
// backend/tests/integration/repositories.test.js
const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Mock BullMQ queue service so integration tests do not require live Redis
jest.mock('../../src/services/queue.service', () => ({
  enqueueRepoIndexing: jest.fn().mockResolvedValue({ id: 'mock-bullmq-job-1' }),
}));

const app = require('../../src/app');
const User = require('../../src/models/User');
const Repository = require('../../src/models/Repository');
const queueService = require('../../src/services/queue.service');

let mongoServer;
let authToken;
let testUser;

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-jwt-secret-key';
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await User.init();
  await Repository.init();
});

beforeEach(async () => {
  await mongoose.connection.db.dropDatabase();
  jest.clearAllMocks();

  testUser = await User.create({
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    passwordHash: '$2b$10$hashedpasswordplaceholder',
    githubInstallationId: 123456,
  });

  authToken = jwt.sign(
    { userId: testUser._id.toString(), email: testUser.email },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongoServer.stop();
});

describe('POST /api/repositories & GET /api/repositories', () => {
  it('returns 401 when Authorization header is missing', async () => {
    const res = await request(app).get('/api/repositories');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('returns 401 when JWT is expired', async () => {
    const expiredToken = jwt.sign(
      { userId: testUser._id.toString() },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );

    const res = await request(app)
      .get('/api/repositories')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
  });

  it('creates a repository and returns 201 for valid payload', async () => {
    const res = await request(app)
      .post('/api/repositories')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        githubRepoId: 987654,
        fullName: 'acme/git-analyzer',
        defaultBranch: 'main',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.fullName).toBe('acme/git-analyzer');
    expect(res.body.data.indexingStatus).toBe('pending');

    const saved = await Repository.findById(res.body.data._id);
    expect(saved).not.toBeNull();
    expect(saved.userId.toString()).toBe(testUser._id.toString());
  });

  it('returns 400 when required fields are missing', async () => {
    const res = await request(app)
      .post('/api/repositories')
      .set('Authorization', `Bearer ${authToken}`)
      .send({ defaultBranch: 'main' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('paginates repositories belonging only to the authenticated user', async () => {
    const otherUser = await User.create({
      name: 'Other Dev',
      email: 'other@example.com',
      passwordHash: '$2b$10$hashedpasswordplaceholder',
    });

    await Repository.create([
      { userId: testUser._id, githubRepoId: 1, fullName: 'acme/repo-1', defaultBranch: 'main' },
      { userId: testUser._id, githubRepoId: 2, fullName: 'acme/repo-2', defaultBranch: 'main' },
      { userId: testUser._id, githubRepoId: 3, fullName: 'acme/repo-3', defaultBranch: 'main' },
      { userId: otherUser._id, githubRepoId: 4, fullName: 'other/secret-repo', defaultBranch: 'main' },
    ]);

    const res = await request(app)
      .get('/api/repositories?page=2&limit=2')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
  });

  it('triggers indexing and enqueues a BullMQ job', async () => {
    const repo = await Repository.create({
      userId: testUser._id,
      githubRepoId: 55,
      fullName: 'acme/worker-test',
      defaultBranch: 'main',
    });

    const res = await request(app)
      .post(`/api/repositories/${repo._id}/index`)
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(202);
    expect(queueService.enqueueRepoIndexing).toHaveBeenCalledWith(
      expect.objectContaining({
        repositoryId: repo._id.toString(),
        fullName: 'acme/worker-test',
      })
    );
  });
});
```

---

## 5. AI Service Testing

AI Service tests live under `ai-service/tests/` and run with `pytest` and `httpx`. Because LLM calls and model downloads are slow or non-deterministic, we separate **deterministic pipeline/retrieval tests** (run in every CI build) from **live LLM smoke tests** (run locally against Ollama or on manual dispatch). See `05-AI-RAG-PIPELINE.md` for chunking and prompt details.

### 5.1 Unit Tests (`ai-service/tests/unit/`)

- **Code-Aware Chunking:**
  - Given sample Python and TypeScript files, assert functions, methods, and classes are extracted as discrete chunks—not split mid-function by a naive character counter.
  - Assert `start_line` and `end_line` match the exact 1-indexed lines in the source file (`source_lines[start_line - 1 : end_line]` contains the expected `def` / `class` / `function`).
  - Assert oversized functions fall back cleanly with preserved `file_path` and `symbol_name`.
- **Embedding Service (`app/services/embeddings.py`):**
  - Verify embedding output vector length equals `384` (for default `all-MiniLM-L6-v2`).
  - Verify consistency: embedding the identical snippet twice yields cosine similarity `> 0.999`.
  - Verify batch embedding handles empty lists gracefully and preserves input order.
- **Prompt Construction (`app/prompts/`):**
  - Verify retrieved chunks are formatted with `[file_path:start_line-end_line]` headers so the LLM can cite exact locations.
  - Verify conversation history truncation respects configured token/message limits.
- **Finding Parsing (`app/services/pr_analyzer.py`):**
  - Verify valid LLM JSON responses parse into Pydantic `PRReviewResponse` models (`summary`, `findings[]` with `severity`, `file_path`, `line`, `title`, `description`, `suggestion`).
  - Verify fenced Markdown JSON (e.g., ```` ```json ... ``` ````) is stripped and parsed cleanly.
  - Verify malformed LLM output triggers a controlled validation fallback rather than an unhandled `500` crash.

### 5.2 Integration Tests (`ai-service/tests/integration/`)

Using `pytest` and `httpx.AsyncClient` against FastAPI `app`:
- **RAG Pipeline:** Index a small fixture codebase into an ephemeral in-memory Qdrant client (`QdrantClient(":memory:")`), send `POST /api/v1/rag/query`, and assert:
  - Retrieval filters strictly by `repository_id` (no cross-repo data leakage).
  - Retrieved context is passed into the configured `LLMProvider`.
  - Response matches the Pydantic contract (`answer`, `sources`, `provider`, `model`).
- **PR Analysis Endpoint:** Send `POST /api/v1/pr/analyze` with a realistic unified `git diff` (e.g., a SQL/NoSQL injection risk or missing null check), index surrounding repository context, and verify structured `findings` output.
- **LLM Provider Abstraction (`app/services/llm_provider.py`):**
  - Parametrize tests across `OllamaProvider` and `GroqProvider` using `respx` or `httpx.MockTransport` to verify request URLs, headers (Bearer key for Groq, no auth header for Ollama), and timeout error mapping.

### 5.3 Retrieval Quality Tests (`ai-service/tests/evals/`)

Even before an LLM generates a single token, RAG fails if retrieval pulls irrelevant code. Maintain a small golden evaluation dataset (`ai-service/tests/fixtures/rag_eval_cases.json`) against the fixture repository:

1. **Precision@K (Retrieval Relevance):**
   - For each benchmark question (e.g., *"How are webhook signatures verified?"*), assert that the expected `file_path` and `symbol_name` appear within the top `k = 5` chunks returned by Qdrant.
   - Track Mean Reciprocal Rank (MRR) or `Hit@5 >= 0.85` on the test fixture repo.
2. **Citation Grounding Accuracy:**
   - Assert every source returned in `response.sources` references a `file_path` that actually exists on disk in the fixture repo.
   - Assert `1 <= start_line <= end_line <= total_lines_in_file`.

### 5.4 Example AI Service RAG Integration & Retrieval Test

```python
# ai-service/tests/integration/test_rag_pipeline.py
from pathlib import Path
import pytest
from httpx import ASGITransport, AsyncClient
from qdrant_client import QdrantClient

from app.main import app
from app.core.dependencies import get_qdrant_client, get_llm_provider
from app.services.llm_provider import BaseLLMProvider


class FakeLLMProvider(BaseLLMProvider):
    """Deterministic LLM stub that captures prompts and returns grounded JSON/text."""

    provider_name = "mock"
    model_name = "mock-llama3"

    def __init__(self) -> None:
        self.last_prompt: str = ""

    async def generate(self, system_prompt: str, user_prompt: str) -> str:
        self.last_prompt = user_prompt
        return (
            "Webhook signatures are verified using HMAC-SHA256 in "
            "`backend/src/middleware/verifyWebhook.js` inside `verifyGitHubSignature` (lines 10-28)."
        )


@pytest.fixture
def fixture_repo_path() -> Path:
    return Path(__file__).resolve().parents[1] / "fixtures" / "sample-repo"


@pytest.fixture
def in_memory_qdrant() -> QdrantClient:
    return QdrantClient(":memory:")


@pytest.mark.asyncio
async def test_rag_index_and_query_retrieves_grounded_citations(
    fixture_repo_path: Path,
    in_memory_qdrant: QdrantClient,
) -> None:
    fake_llm = FakeLLMProvider()

    app.dependency_overrides[get_qdrant_client] = lambda: in_memory_qdrant
    app.dependency_overrides[get_llm_provider] = lambda: fake_llm

    sample_file = fixture_repo_path / "backend" / "src" / "middleware" / "verifyWebhook.js"
    source_code = sample_file.read_text(encoding="utf-8")
    total_lines = len(source_code.splitlines())

    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            # 1. Index fixture file into in-memory Qdrant
            index_res = await client.post(
                "/api/v1/index/files",
                json={
                    "repository_id": "repo-test-001",
                    "commit_sha": "abc123def",
                    "files": [
                        {
                            "file_path": "backend/src/middleware/verifyWebhook.js",
                            "language": "javascript",
                            "content": source_code,
                        }
                    ],
                },
            )
            assert index_res.status_code == 200
            assert index_res.json()["chunks_indexed"] >= 1

            # 2. Query the indexed repository
            query_res = await client.post(
                "/api/v1/rag/query",
                json={
                    "repository_id": "repo-test-001",
                    "question": "How are GitHub webhook signatures verified?",
                    "top_k": 3,
                    "conversation_history": [],
                },
            )

        assert query_res.status_code == 200
        body = query_res.json()

        # 3. Verify response structure & retrieval quality
        assert body["provider"] == "mock"
        assert len(body["sources"]) >= 1

        top_source = body["sources"][0]
        assert top_source["file_path"] == "backend/src/middleware/verifyWebhook.js"
        assert "verifyGitHubSignature" in top_source["symbol_name"]

        # 4. Verify citation line numbers are valid against the actual source file
        assert 1 <= top_source["start_line"] <= top_source["end_line"] <= total_lines

        # 5. Verify retrieved code context was actually injected into the LLM prompt
        assert "verifyGitHubSignature" in fake_llm.last_prompt
        assert "X-Hub-Signature-256" in fake_llm.last_prompt
    finally:
        app.dependency_overrides.clear()
```

---

## 6. End-to-End Test Plan

End-to-End tests validate that all three services (`frontend`, `backend`, `ai-service`) plus `mongodb`, `qdrant`, and `redis` work together as a unified product. They can be executed manually before milestone releases or automated with **Playwright** (`frontend/e2e/`).

```mermaid
sequenceDiagram
    actor Dev as Developer / Playwright
    participant FE as React Frontend (:5173)
    participant BE as Express Backend (:3001)
    participant Q as Redis + BullMQ
    participant AI as FastAPI AI Service (:8000)

    Dev->>FE: 1-2. Register & Login
    FE->>BE: POST /api/auth/register & /login
    Dev->>FE: 3-5. Connect GitHub & Select Repo
    FE->>BE: POST /api/repositories
    Dev->>FE: 6. Click "Index Repository"
    FE->>BE: POST /api/repositories/:id/index
    BE->>Q: Enqueue repo-indexing job
    Q->>AI: POST /api/v1/index/files
    FE-->>BE: Poll GET /api/repositories/:id (status: indexed)
    Dev->>FE: 7-8. Ask codebase question
    FE->>BE: POST /api/conversations/:id/messages
    BE->>AI: POST /api/v1/rag/query
    AI-->>FE: Answer + verified file citations
    Dev->>FE: 9-11. Open PR list & trigger analysis
    FE->>BE: POST /api/pull-requests/:id/analyze
    Q->>AI: POST /api/v1/pr/analyze
    FE-->>Dev: Display structured PR findings
```

### Complete 11-Step E2E Verification Checklist

| Step | Action | Expected Verification |
| :--- | :--- | :--- |
| **1. Register New User** | Navigate to `/register`, enter name, unique email, matching password, and submit. | `201` response; redirected to app dashboard or login with valid session; user persisted in MongoDB `users`. |
| **2. Login** | Log out, visit `/login`, enter registered credentials, and submit. | `200` response; JWT stored; authenticated navigation links visible. |
| **3. Connect GitHub** | Click **Connect GitHub** (uses a dedicated test GitHub App installation or local OAuth/installation stub in test mode). | User record updated with `githubInstallationId`; connection badge shows *"Connected"*. |
| **4. See Repositories** | Navigate to `/app/repositories`. | List of accessible repositories from the GitHub App installation renders cleanly. |
| **5. Connect a Repository** | Select the known test repository (e.g., `acme/sample-repo`) and click **Connect**. | Repository document created in `repositories` with `indexingStatus: "pending"`. |
| **6. Start Indexing & Wait** | Click **Start Indexing** on the repository card. | Status transitions `pending` → `indexing` → `indexed` via BullMQ worker; `indexedChunksCount > 0` matches points in Qdrant `code_embeddings`. |
| **7. Ask a Question** | Open `/app/chat`, select the indexed repo, and ask: *"How does authentication middleware validate JWT tokens?"* | User message appears immediately; assistant typing/loading indicator renders while awaiting response. |
| **8. Verify Real File Citations** | Inspect the returned assistant answer and citation badges. | Answer explains the JWT flow and cites the real file path (e.g., `src/middleware/auth.js`) and accurate line range. |
| **9. Navigate to PR List** | Open `/app/pull-requests` for the connected repository. | Synced open/sample pull requests render with PR number, title, author, and branch info. |
| **10. Trigger PR Analysis** | Click **Analyze PR** on a pull request. | BullMQ enqueues `pr-analysis` job; UI shows analysis progress until review status becomes `completed`. |
| **11. Verify Findings Display** | Open the PR review detail view. | High-level PR summary renders alongside categorized findings (`severity`, `file_path`, `line`, `description`, `suggestion`) persisted in `reviews`. |

---

## 7. Test Data Strategy

Reproducible tests require deterministic fixtures so tests behave identically on a student's laptop and inside GitHub Actions CI.

### 7.1 Deterministic Fixture Repository

Maintain a compact, self-contained sample repository at `tests/fixtures/sample-repo/` inside the monorepo containing:
- ~6–8 small, realistic source files across Python and JavaScript/TypeScript (e.g., `auth.js`, `verifyWebhook.js`, `chunker.py`, `routes.ts`).
- Clearly named functions and classes with known line numbers so chunking, Qdrant vector count, and RAG citation tests can assert exact file paths and line bounds.
- Sample `.patch` / unified diff fixtures (`tests/fixtures/diffs/sql_injection_pr.diff`, `tests/fixtures/diffs/clean_refactor_pr.diff`) for PR analyzer tests.

### 7.2 MongoDB Seed Scripts

Provide an idempotent seed script (`backend/scripts/seedTestData.js`) runnable locally (`npm run seed:test`) that populates:
- 2 test users (standard developer + secondary user for cross-user authorization tests).
- 2 connected repositories (`indexed` and `pending`).
- Sample `conversations`, `messages` (with source citations), `indexing_jobs`, `pull_requests`, and `reviews`.

### 7.3 Zero Live External API Calls in CI

CI runners must **never** call live GitHub APIs, live Groq endpoints, or require a GPU to run Ollama:
- **GitHub API:** Mock Octokit HTTP calls using recorded JSON fixtures (`tests/fixtures/github/installation_repos.json`, `pr_files.json`, `pr_diff.patch`) via Jest mocks or `nock`.
- **GitHub Webhooks:** Use a small test helper (`createSignedWebhookPayload(event, payload, secret)`) that computes the real `sha256=<hmac>` header so signature validation is genuinely tested without GitHub sending traffic.
- **LLM Inference:** Inject a `MockLLMProvider` in CI that returns schema-valid responses and records the exact prompt sent by the RAG/PR pipeline.

---

## 8. CI Testing Pipeline

All pull requests and pushes to `main` execute an automated GitHub Actions pipeline (`.github/workflows/ci.yml`) running linting and tests for all three services in parallel after dependency setup.

```mermaid
flowchart LR
    PUSH["Push / Pull Request"] --> LINT["Lint & Format<br/>ESLint, Prettier, Ruff"]
    PUSH --> FE["Frontend Tests<br/>Vitest + RTL + MSW"]
    PUSH --> BE["Backend Tests<br/>Jest + Supertest + MongoMemoryServer"]
    PUSH --> AI["AI Service Tests<br/>pytest + httpx + Qdrant :memory:"]

    LINT --> GATE{"All Checks Pass?"}
    FE --> GATE
    BE --> GATE
    AI --> GATE
    GATE -->|Yes| MERGE["Ready for Review & Merge"]
    GATE -->|No| BLOCK["Block Merge"]
```

### Example GitHub Actions Workflow (`.github/workflows/ci.yml`)

```yaml
name: CI Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

jobs:
  lint:
    name: Lint & Format
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: |
            frontend/package-lock.json
            backend/package-lock.json

      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
          cache: 'pip'
          cache-dependency-path: ai-service/requirements.txt

      - name: Lint Frontend (ESLint + Prettier)
        working-directory: frontend
        run: |
          npm ci
          npm run lint
          npx prettier --check "src/**/*.{ts,tsx,css}"

      - name: Lint Backend (ESLint + Prettier)
        working-directory: backend
        run: |
          npm ci
          npm run lint
          npx prettier --check "src/**/*.js"

      - name: Lint AI Service (Ruff)
        working-directory: ai-service
        run: |
          pip install ruff
          ruff check app tests
          ruff format --check app tests

  frontend-tests:
    name: Frontend Tests (Vitest)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: frontend/package-lock.json
      - name: Install & Test Frontend
        working-directory: frontend
        run: |
          npm ci
          npm run test -- --run --coverage
      - name: Upload Frontend Coverage
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: frontend-coverage
          path: frontend/coverage

  backend-tests:
    name: Backend Tests (Jest + MongoMemoryServer)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: backend/package-lock.json
      - name: Install & Test Backend
        working-directory: backend
        env:
          NODE_ENV: test
          JWT_SECRET: ci-test-jwt-secret
          GITHUB_WEBHOOK_SECRET: ci-test-webhook-secret
        run: |
          npm ci
          npm test -- --coverage --runInBand
      - name: Upload Backend Coverage
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: backend-coverage
          path: backend/coverage

  ai-service-tests:
    name: AI Service Tests (pytest + httpx)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
          cache: 'pip'
          cache-dependency-path: ai-service/requirements.txt
      - name: Install & Test AI Service
        working-directory: ai-service
        env:
          LLM_PROVIDER: mock
          EMBEDDING_MODEL: sentence-transformers/all-MiniLM-L6-v2
        run: |
          pip install -r requirements.txt pytest pytest-asyncio pytest-cov httpx
          pytest --cov=app --cov-report=xml --cov-report=term-missing
      - name: Upload AI Service Coverage
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: ai-service-coverage
          path: ai-service/coverage.xml
```

---

## 9. Quality Metrics

We enforce pragmatic, enforceable quality gates so regressions are caught automatically before code reaches `main`.

### 9.1 Code Coverage Targets

| Service | Minimum Line/Statement Coverage | Rationale |
| :--- | :---: | :--- |
| **Backend (`backend/`)** | **70%** | Owns authentication, JWT guards, webhook HMAC security, Mongoose models, and BullMQ job orchestration—bugs here cause data leaks or silent job drops. |
| **Frontend (`frontend/`)** | **60%** | Covers forms, TanStack Query hooks, state transitions, and core feature components (`RepoCard`, `ChatMessage`, `PRFinding`) without forcing brittle tests on static marketing pages. |
| **AI Service (`ai-service/`)** | **50%** | Prioritizes chunking accuracy, prompt formatting, Qdrant filtering, JSON schema parsing, and retrieval evals over mocking thin Ollama/Groq HTTP client boilerplate. |

Configure these thresholds directly in `vitest.config.ts`, `jest.config.js`, and `pyproject.toml` (`--cov-fail-under=50`) so CI fails automatically if coverage drops below the floor.

### 9.2 Mandatory Merge Gates

1. **Zero Skipped Tests in CI:**
   - Commits containing `.skip(` (`it.skip`, `describe.skip`, `test.skip`) or `@pytest.mark.skip` without an approved tracking issue are blocked in code review and checked in CI.
   - Temporary debugging markers (`.only(`) must cause CI failure (`vitest --run` / Jest CI flags fail on `.only`).
2. **All Linters & Tests Must Pass Before Merge:**
   - `lint`, `frontend-tests`, `backend-tests`, and `ai-service-tests` are required GitHub branch-protection status checks on `main`.
3. **Bug Fixes Require a Regression Test:**
   - Every bug fix PR must include a test that reproduces the original bug (fails before the fix, passes after the fix).
4. **Fast Feedback Loop:**
   - Keep the full unit + integration suite under **3 minutes** in CI by running jobs in parallel and mocking slow external network calls (GitHub API, Groq, Ollama).
