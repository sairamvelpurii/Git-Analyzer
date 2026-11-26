# 15 — Architecture Decision Records (ADRs)

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, contributors, and AI coding agents  
> **Related Docs:** [00-PROJECT-OVERVIEW.md](00-PROJECT-OVERVIEW.md), [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md), [03-DATABASE-DESIGN.md](03-DATABASE-DESIGN.md), [04-API-SPECIFICATION.md](04-API-SPECIFICATION.md), [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md), [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md), [07-BACKGROUND-JOBS-AND-QUEUES.md](07-BACKGROUND-JOBS-AND-QUEUES.md), [08-FRONTEND-ARCHITECTURE.md](08-FRONTEND-ARCHITECTURE.md), [09-UI-UX-DESIGN-SYSTEM.md](09-UI-UX-DESIGN-SYSTEM.md), [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md), [12-DEPLOYMENT-AND-DEVOPS.md](12-DEPLOYMENT-AND-DEVOPS.md), [13-LOCAL-DEVELOPMENT-GUIDE.md](13-LOCAL-DEVELOPMENT-GUIDE.md)

---

## 1. Purpose of This Document

When building a multi-service full-stack AI system, every technology choice solves one problem while introducing new trade-offs. Without written context, future contributors (and AI assistants) often wonder:

- *"Why does this project use both Node.js and Python instead of doing everything in FastAPI?"*
- *"Why are we using a GitHub App instead of a simpler GitHub OAuth login?"*
- *"Why split code by functions and classes instead of using LangChain's default character splitter?"*

**Architecture Decision Records (ADRs)** capture the **context**, **chosen solution**, **rejected alternatives**, and **consequences** behind every major technical decision in `Git-Analyzer`. Each record is written so a student developer learning full-stack and AI engineering can understand not just *what* we built, but *why* this architecture works cleanly together—especially under a zero-cost, local-first constraint.

---

## 2. Decision Index

| ID | Title | Layer | Status | Primary Trade-off |
| :--- | :--- | :--- | :--- | :--- |
| [ADR-001](#adr-001-three-service-architecture) | Three-Service Architecture | System | Accepted | Cross-service HTTP boundary vs. single-process simplicity |
| [ADR-002](#adr-002-github-app-over-oauth-app) | GitHub App over OAuth App | Integration | Accepted | Private key/JWT setup complexity vs. scoped repo permissions |
| [ADR-003](#adr-003-mongodb-for-application-data) | MongoDB for Application Data | Persistence | Accepted | Application-level schema discipline vs. strict SQL joins |
| [ADR-004](#adr-004-qdrant-for-vector-storage) | Qdrant for Vector Storage | AI / Storage | Accepted | Extra container in Compose vs. native filtered vector search |
| [ADR-005](#adr-005-bullmq-for-job-queues) | BullMQ for Job Queues | Backend / Async | Accepted | Requires Redis instance vs. durable retries and progress tracking |
| [ADR-006](#adr-006-ollama-as-primary-llm-provider) | Ollama as Primary LLM Provider | AI / Inference | Accepted | Local RAM/CPU/GPU requirements vs. \$0 cost and data privacy |
| [ADR-007](#adr-007-sentence-transformers-for-embeddings) | `sentence-transformers` for Embeddings | AI / Retrieval | Accepted | General-purpose 384-dim accuracy vs. heavy code-specific models |
| [ADR-008](#adr-008-code-aware-chunking-strategy) | Code-Aware Chunking Strategy | AI / Indexing | Accepted | Language-specific parser complexity vs. clean semantic chunks |
| [ADR-009](#adr-009-jwt-authentication) | JWT Authentication | Security | Accepted | Harder immediate token revocation vs. stateless API scaling |
| [ADR-010](#adr-010-rest-apis-over-graphql) | REST APIs over GraphQL | API Design | Accepted | Occasional over-fetching vs. simple caching and debugging |
| [ADR-011](#adr-011-monorepo-structure) | Monorepo Structure | Repository | Accepted | Shared repo discipline vs. unified Compose, docs, and CI |
| [ADR-012](#adr-012-fastapi-for-ai-service) | FastAPI for AI Service | AI Service | Accepted | Learning async Python nuances vs. Pydantic validation and `/docs` |
| [ADR-013](#adr-013-tanstack-query-for-data-fetching) | TanStack Query for Data Fetching | Frontend | Accepted | Learning cache keys vs. eliminating manual loading/polling boilerplate |
| [ADR-014](#adr-014-tailwind-css-for-styling) | Tailwind CSS for Styling | Frontend | Accepted | Verbose JSX class lists vs. rapid design-token consistency |
| [ADR-015](#adr-015-free-tier-first-strategy) | Free-Tier First Strategy | Operations | Accepted | Local hardware & rate-limit caps vs. zero mandatory cloud spend |

### How These Decisions Reinforce Each Other

```mermaid
flowchart TB
    ADR15["ADR-015: Free-Tier First"] --> ADR06["ADR-006: Local Ollama + Groq"]
    ADR15 --> ADR07["ADR-007: all-MiniLM-L6-v2 (Local)"]
    ADR15 --> ADR04["ADR-004: Qdrant (Docker)"]
    ADR15 --> ADR03["ADR-003: MongoDB (Local / Atlas Free)"]

    ADR01["ADR-001: 3-Service Architecture"] --> ADR11["ADR-011: Monorepo (/frontend, /backend, /ai-service)"]
    ADR01 --> ADR10["ADR-010: REST APIs"]
    ADR01 --> ADR12["ADR-012: FastAPI for AI Service"]

    ADR02["ADR-002: GitHub App + Webhooks"] --> ADR05["ADR-005: BullMQ + Redis Queues"]
    ADR05 --> ADR12
    ADR08["ADR-008: Code-Aware Chunking"] --> ADR07
    ADR07 --> ADR04

    ADR09["ADR-009: JWT Auth"] --> ADR10
    ADR10 --> ADR13["ADR-013: TanStack Query"]
    ADR13 --> ADR14["ADR-014: Tailwind CSS"]
```

---

## 3. Detailed Architecture Decision Records

---

### ADR-001: Three-Service Architecture

- **Status:** Accepted
- **Scope:** Overall system topology (`frontend/`, `backend/`, `ai-service/`)
- **See Also:** [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md)

#### Context

The **AI Codebase & Pull Request Analyzer** has three fundamentally different workloads:

1. **Interactive browser UI** for browsing repositories, tracking indexing jobs, chatting about code, and inspecting PR reviews.
2. **Web API & integration orchestration** handling user auth, MongoDB persistence, GitHub App authentication, webhook ingestion, and background job queues.
3. **CPU/GPU-intensive AI & parsing workloads** handling source-code AST chunking, `sentence-transformers` embeddings, Qdrant vector queries, LangChain/LangGraph orchestration, and LLM calls.

We needed a service boundary design that lets each layer use its strongest ecosystem without forcing developers to manage a sprawling fleet of microservices.

#### Decision

Adopt a **three-service architecture** where each service has a single, clear runtime responsibility:

1. **Frontend (`frontend/`)**: React + TypeScript SPA (Vite dev server on port `5173`, Nginx static server on port `80` in production).
2. **Backend (`backend/`)**: Node.js + Express.js REST API and BullMQ worker host on port `3001`.
3. **AI Service (`ai-service/`)**: Python + FastAPI internal service on port `8000`.

```mermaid
flowchart LR
    Browser["User Browser"] -->|"HTTP :5173 / :80"| FE["Frontend (React SPA)"]
    FE -->|"REST + JWT (:3001)"| BE["Backend (Node.js + Express)"]
    GH["GitHub"] <-->|"Webhooks + Octokit"| BE
    BE -->|"Mongoose ODM"| Mongo[("MongoDB")]
    BE <-->|"BullMQ"| Redis[("Redis")]
    BE -->|"Internal REST (:8000, no JWT)"| AI["AI Service (Python + FastAPI)"]
    AI -->|"gRPC / HTTP (:6333)"| Qdrant[("Qdrant")]
    AI -->|"Provider Abstraction"| LLM["Ollama / Groq"]
```

#### Rationale

- **Best tool per domain:** Node.js excels at non-blocking I/O, GitHub's official `@octokit/*` SDKs, and BullMQ job queues. Python is the undisputed leader for ML embeddings (`sentence-transformers`), AST/code parsing, LangChain, LangGraph, and Qdrant clients.
- **Clean security perimeter:** Only the Node.js backend handles external client JWTs and GitHub webhook signatures. The Python AI service sits on an internal Docker network (`http://ai-service:8000`) and trusts verified requests from `backend/src/services/ai.service.js`, avoiding duplicated auth middleware.
- **Independent scaling & failure isolation:** If a large repository triggers heavy embedding CPU usage in Python, the Node.js API stays responsive for UI queries and webhook acknowledgments (`202 Accepted`).

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Pure Node.js Monolith** | Node.js lacks mature, local `sentence-transformers` and LangChain/LangGraph parity. Calling Python via `child_process` per request adds brittle process-spawning overhead. |
| **Pure Python Monolith (FastAPI)** | Loses BullMQ's battle-tested Redis queue ergonomics (typed job events, progress updates, rate limiters) and the primary JavaScript Octokit GitHub App SDK. |
| **Full Microservices (7+ services)** | Splitting Auth, Repos, Webhooks, Chat, Chunking, Embeddings, and PR Review into separate services creates heavy DevOps overhead (service discovery, distributed tracing, cross-repo deploys) far beyond MVP needs. |

#### Consequences

- **Positive:** Clear separation of concerns; frontend developers work in TypeScript/React, API/queue logic stays in Node.js, and AI experiments stay isolated in Python.
- **Positive:** Only 3 application containers (plus MongoDB, Redis, Qdrant) to run locally via Docker Compose.
- **Negative:** Requires maintaining HTTP request/response contracts between Node.js (`backend/src/services/ai.service.js`) and Python (`ai-service/app/models/`). Mitigated via FastAPI's auto-generated OpenAPI schema.
- **Negative:** Local development without Docker requires running three terminals instead of one. Mitigated via `docker/docker-compose.dev.yml` (see [13-LOCAL-DEVELOPMENT-GUIDE.md](13-LOCAL-DEVELOPMENT-GUIDE.md)).

---

### ADR-002: GitHub App over OAuth App

- **Status:** Accepted
- **Scope:** GitHub authentication, repository access, webhook delivery (`backend/src/services/github.service.js`)
- **See Also:** [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md)

#### Context

`Git-Analyzer` must read source files from private or public repositories, listen to `pull_request` and `push` events in real time, and post automated PR review comments back to GitHub. GitHub provides two integration models: **OAuth Apps** and **GitHub Apps**.

#### Decision

Integrate with GitHub using a **GitHub App** (via Octokit) rather than a GitHub OAuth App.

#### Rationale

1. **Fine-grained, repository-scoped permissions:** A GitHub App lets users grant access to *specific repositories* (`Select repositories`) rather than granting broad `repo` access to *every* repository in their personal and organization accounts.
2. **Short-lived installation tokens:** The backend signs a temporary App JWT using its private key (`GITHUB_PRIVATE_KEY_PATH`) and exchanges it for a **1-hour installation access token** scoped strictly to that installation's permitted repos—even when the user is offline (essential for background webhook PR analysis).
3. **Built-in, centralized webhooks:** A GitHub App automatically receives webhook events (`POST /api/webhooks/github`) for all installed repositories without manually creating per-repo webhook configs via API.
4. **Bot identity on PR comments:** Reviews posted by a GitHub App appear cleanly as `git-analyzer[bot]` instead of impersonating an individual developer's personal account.
5. **Higher API rate limits:** Installation tokens scale rate limits per installation (5,000+ requests/hour, scaling with org size), whereas OAuth tokens share a fixed per-user quota.

```javascript
// Conceptual flow in backend/src/services/github.service.js
import { App } from "octokit";

const githubApp = new App({
  appId: process.env.GITHUB_APP_ID,
  privateKey: process.env.GITHUB_PRIVATE_KEY,
  webhooks: { secret: process.env.GITHUB_WEBHOOK_SECRET },
});

// Obtain a short-lived, repo-scoped Octokit client for background BullMQ jobs
export async function getInstallationClient(installationId) {
  return await githubApp.getInstallationOctokit(installationId);
}
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **GitHub OAuth App** | Requests overly broad scopes (`repo` grants read/write to all private repos). OAuth tokens are tied to a user session and cannot cleanly act as an independent PR review bot. |
| **Personal Access Tokens (PATs)** | Insecure to store long-lived user PATs, poor UX (users must copy-paste tokens manually), and no automatic webhook lifecycle. |

#### Consequences

- **Positive:** Dramatically stronger security posture (least privilege + 1-hour expiring tokens) and reliable offline background PR reviews via webhooks.
- **Positive:** Clean UX—users click "Install GitHub App" once and pick which repos `Git-Analyzer` can index.
- **Negative:** Slightly steeper initial developer setup: requires creating a GitHub App, generating a `.pem` private key, setting a webhook secret, and using a tunnel (e.g., `smee.io` or `ngrok`) for local webhook testing. Documented step-by-step in [06-GITHUB-INTEGRATION.md](06-GITHUB-INTEGRATION.md).

---

### ADR-003: MongoDB for Application Data

- **Status:** Accepted
- **Scope:** Primary application database (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`)
- **See Also:** [03-DATABASE-DESIGN.md](03-DATABASE-DESIGN.md)

#### Context

The Node.js backend persists seven core entities: `users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, and `reviews`. Several of these entities contain nested, evolving structures—such as AI chat citation lists (`sources`), structured PR review findings (`issues`, `suggestions`, `severity`), and asynchronous job progress metadata.

#### Decision

Use **MongoDB** as the primary application database, accessed exclusively by the Node.js backend via **Mongoose ODM** (`backend/src/models/`).

#### Rationale

- **Natural fit for hierarchical/nested AI outputs:** A PR review document naturally embeds arrays of file-level findings, line ranges, and LLM metadata (`provider`, `model`, `latency_ms`) without requiring 4–5 normalized join tables for every new AI field.
- **Flexible schema iteration during MVP:** As prompt outputs evolve (e.g., adding `confidence` or `suggested_patch` to `reviews`, or `token_usage` to `messages`), Mongoose schemas can evolve gracefully without blocking migrations across early student sprints.
- **Seamless JavaScript/JSON alignment:** Express controllers, BullMQ payloads, and React frontend TypeScript interfaces all work natively in JSON/BSON.
- **Zero-cost local and cloud options:** Runs in a single official Docker image (`mongo:7`) locally and offers a permanent free `M0` tier on MongoDB Atlas.

```javascript
// Example nested document structure in the `reviews` collection (backend/src/models/)
{
  _id: ObjectId("665f2b10a1c9d00015e82101"),
  repositoryId: ObjectId("665f1a9c2e8b4d0012a4b710"),
  pullRequestId: ObjectId("665f2a88a1c9d00015e82099"),
  prNumber: 42,
  summary: "Adds HMAC webhook verification middleware before queueing jobs.",
  findings: [
    {
      filePath: "backend/src/middleware/verifyWebhook.js",
      lineStart: 18,
      lineEnd: 24,
      severity: "warning",
      category: "security",
      message: "Use crypto.timingSafeEqual instead of === to prevent timing attacks."
    }
  ],
  llmMetadata: { provider: "ollama", model: "llama3.1:8b", durationMs: 4120 },
  createdAt: ISODate("2026-06-04T10:15:00Z")
}
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **PostgreSQL (+ Prisma/Sequelize)** | Strong relational guarantees, but nested AI outputs (citations, review findings, dynamic job logs) either require frequent schema migrations or end up stored inside `JSONB` columns anyway—losing much of the relational advantage. |
| **SQLite** | Great for single-process prototypes, but poor concurrency when Express API processes and separate BullMQ workers write simultaneously, and awkward to share across Docker containers. |

#### Consequences

- **Positive:** Fast development velocity in Node.js with Mongoose validation, middleware hooks, and clean JSON serialization.
- **Positive:** Zero-cost local container and free MongoDB Atlas hosting path.
- **Negative:** No database-enforced foreign-key cascading deletes across collections. Mitigated by explicit cleanup helpers in backend services (e.g., deleting a repository deletes its `conversations`, `messages`, `pull_requests`, `reviews`, and triggers Qdrant point deletion).
- **Negative:** Requires disciplined Mongoose schema definitions and compound indexes (e.g., `{ repositoryId: 1, prNumber: 1 }`) to avoid slow collection scans.

---

### ADR-004: Qdrant for Vector Storage

- **Status:** Accepted
- **Scope:** Semantic code search & RAG retrieval (`code_embeddings` collection)
- **See Also:** [03-DATABASE-DESIGN.md](03-DATABASE-DESIGN.md), [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md)

#### Context

To answer questions about a specific repository or pull request, the AI service must search thousands of code chunks by semantic similarity while **strictly filtering** results by `repository_id`, and optionally by `language`, `file_path`, or `chunk_type` (`function`, `class`, `method`). It also needs to delete all vectors for a repository cleanly when a repo is re-indexed or removed.

#### Decision

Use **Qdrant** as the dedicated vector database, storing all indexed code chunk vectors in the `code_embeddings` collection and accessed from Python via `qdrant-client` (HTTP/gRPC on port `6333`/`6334`).

#### Rationale

- **Payload-filtered HNSW search:** Qdrant builds an HNSW (Hierarchical Navigable Small World) index that supports fast **pre-filtered** vector search. Filtering by `repository_id` ensures chunks from Repo A never leak into answers for Repo B without degrading recall.
- **Rich structured payloads alongside vectors:** Each point in `code_embeddings` stores `repository_id`, `file_path`, `symbol_name`, `chunk_type`, `language`, `start_line`, `end_line`, and `content`, enabling single-round-trip retrieval with exact source citations.
- **Free, self-hostable Docker image + free cloud tier:** `qdrant/qdrant` runs locally in Docker with persistent volume storage and zero licensing fees, plus a 1 GB free Qdrant Cloud cluster if deployed remotely.
- **First-class Python & LangChain support:** Official `qdrant-client` provides async support, batch upserts, and filter-based point deletion (`Filter(must=[FieldCondition(key="repository_id", ...)])`).

```python
# Example Qdrant filtered search in ai-service/app/services/retrieval.py
from qdrant_client.models import Filter, FieldCondition, MatchValue

results = qdrant_client.query_points(
    collection_name="code_embeddings",
    query=query_vector,  # 384-dimensional float vector from all-MiniLM-L6-v2
    query_filter=Filter(
        must=[
            FieldCondition(key="repository_id", match=MatchValue(value=repository_id)),
        ]
    ),
    limit=6,
    with_payload=True,
)
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Pinecone** | Managed-only SaaS; cannot run offline in local `docker-compose.yml` for a 100% local/free developer experience. |
| **pgvector (PostgreSQL)** | Would require adding PostgreSQL solely for vectors since MongoDB is our primary store (ADR-003), increasing complexity and losing Qdrant's dedicated vector dashboard (`:6333/dashboard`). |
| **Chroma** | Good for notebook prototypes, but historically less predictable in multi-worker client-server Docker deployments and less mature payload indexing than Qdrant. |
| **Weaviate** | Capable, but heavier JVM/Go memory footprint and GraphQL-centric query syntax add unnecessary complexity for our Python service. |

#### Consequences

- **Positive:** Fast, accurate multi-tenant repository isolation via payload filtering; visual inspection of stored chunks via Qdrant's built-in Web UI (`http://localhost:6333/dashboard`).
- **Positive:** Clean bulk deletion by `repository_id` when re-indexing or uninstalling a repository.
- **Negative:** Adds one more stateful container (`qdrant`) to Docker Compose and requires keeping MongoDB `repositories` and Qdrant `code_embeddings` synchronized during re-indexing or deletion.

---

### ADR-005: BullMQ for Job Queues

- **Status:** Accepted
- **Scope:** Asynchronous background processing (`backend/src/services/queue.service.js`, `backend/src/workers/`)
- **See Also:** [07-BACKGROUND-JOBS-AND-QUEUES.md](07-BACKGROUND-JOBS-AND-QUEUES.md)

#### Context

Two core operations in `Git-Analyzer` take anywhere from 10 seconds to several minutes:

1. **Repository Indexing:** Fetching all source files via GitHub API, sending batches to Python for AST chunking + embedding generation, and upserting into Qdrant.
2. **Pull Request Analysis:** Fetching PR diffs/files, running semantic context retrieval, generating an LLM review, saving to MongoDB, and optionally posting to GitHub.

Running these synchronously inside an Express HTTP handler would trigger browser/proxy timeouts (`504 Gateway Timeout`), exhaust server connections, and lose work if a process restarts or Ollama is temporarily busy.

#### Decision

Use **BullMQ** backed by **Redis** in the Node.js backend (`backend/src/services/queue.service.js` and `backend/src/workers/`) to manage all asynchronous background jobs, while tracking user-visible job state in the MongoDB `indexing_jobs` collection.

#### Rationale

- **Immediate API responsiveness:** Express routes validate the request, create an `indexing_jobs` record (`status: "queued"`), push a job to BullMQ, and immediately return `202 Accepted` with the job ID.
- **Built-in reliability primitives:** BullMQ natively supports exponential backoff retries, concurrency limits (crucial so local Ollama/CPU isn't overwhelmed by 10 parallel indexing jobs), stalled-job recovery, and percentage progress updates (`job.updateProgress(45)`).
- **Native Node.js/TypeScript ecosystem:** Since the Node.js backend owns GitHub App tokens (ADR-002) and MongoDB state (ADR-003), running BullMQ workers in Node.js avoids duplicating MongoDB/Octokit logic in Python.
- **Lightweight infrastructure:** Redis runs in a tiny Alpine container (`redis:7-alpine`, ~30 MB RAM) and doubles as a fast cache if needed later.

```javascript
// Example queue enqueue & worker config in backend/src/services/queue.service.js
await indexingQueue.add(
  "index-repository",
  { repositoryId, installationId, owner, repo, branch, jobId },
  {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 86400 },
  }
);
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Celery (Python) + RabbitMQ/Redis** | Would force the Python AI service to manage GitHub App JWTs, Octokit-equivalent REST pagination, and MongoDB updates—violating the backend ownership boundary defined in ADR-001. |
| **RabbitMQ (raw AMQP)** | Powerful broker, but requires manually implementing retry delays, job progress tracking, deduplication, and dead-letter state that BullMQ provides out of the box on Redis. |
| **In-memory JS queues (`p-queue`) / `setTimeout`** | All queued jobs vanish on server restart or crash, with no cross-process worker scaling. |

#### Consequences

- **Positive:** Resilient background processing with automatic retries, controllable worker concurrency (e.g., `concurrency: 2`), and real-time job progress polling from the React UI.
- **Positive:** Webhook handlers (`POST /api/webhooks/github`) respond to GitHub well under GitHub's 10-second webhook timeout.
- **Negative:** Introduces Redis as a required runtime dependency and requires running a BullMQ worker process alongside the Express server.

---

### ADR-006: Ollama as Primary LLM Provider

- **Status:** Accepted
- **Scope:** Natural-language Q&A and PR review generation (`ai-service/app/services/llm_provider.py`)
- **See Also:** [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md)

#### Context

An AI codebase assistant makes frequent, token-heavy LLM calls—often sending 2,000–6,000 tokens of retrieved code snippets or PR diffs per request. Requiring every student developer or evaluator to buy an OpenAI/Anthropic API key creates a financial barrier and exposes proprietary or private repository code to third-party APIs by default.

#### Decision

Use **Ollama** (running open-weights models such as `llama3.1:8b` or `qwen2.5-coder:7b` locally) as the **primary LLM provider**, wrapped behind a **configurable provider abstraction** (`ai-service/app/services/llm_provider.py`) with **OpenRouter** (free & cloud models via `openrouter.ai`) and **Groq** as optional hosted providers.

#### Rationale

- **Zero marginal cost & no API key required:** Students can clone the repo, run `ollama pull llama3.1:8b`, and ask unlimited questions without entering a credit card.
- **Privacy by default:** Source code from private GitHub repositories never leaves the developer's machine when using Ollama.
- **Provider abstraction prevents vendor lock-in:** Both `rag_pipeline.py` and `pr_analyzer.py` call a uniform `LLMProvider` interface rather than hardcoding Ollama or OpenAI SDK calls. Switching to Groq for faster inference on low-RAM laptops requires only changing two environment variables (`LLM_PROVIDER=groq`, `GROQ_API_KEY=...`).

```python
# Conceptual abstraction in ai-service/app/services/llm_provider.py
from abc import ABC, abstractmethod

class BaseLLMProvider(ABC):
    @abstractmethod
    async def generate(self, system_prompt: str, user_prompt: str) -> dict:
        """Return {'content': str, 'provider': str, 'model': str}."""

class OllamaProvider(BaseLLMProvider): ...
class GroqProvider(BaseLLMProvider): ...

def get_llm_provider(settings) -> BaseLLMProvider:
    if settings.LLM_PROVIDER == "groq":
        return GroqProvider(api_key=settings.GROQ_API_KEY, model=settings.GROQ_MODEL)
    return OllamaProvider(base_url=settings.OLLAMA_BASE_URL, model=settings.OLLAMA_MODEL)
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **OpenAI / Anthropic Only** | Violates the Free-Tier First principle (ADR-015); blocks students without paid API billing and fails offline. |
| **Groq Only** | Fast and has a generous free tier, but enforces strict requests-per-minute / tokens-per-minute limits during large PR reviews and sends private code to external servers. |
| **Raw `llama.cpp` / Hugging Face `transformers` inside FastAPI** | Requires managing model weights, GGUF quantization, GPU/CPU bindings, and memory inside the Python web container. Ollama handles model management cleanly as a dedicated runtime. |

#### Consequences

- **Positive:** 100% free, private, offline-capable local AI development with an easy one-env-var escape hatch (`groq`) for underpowered laptops or CI demos.
- **Negative:** Local 7B/8B models require ~6–8 GB of RAM/VRAM and generate tokens slower on CPU-only machines (10–40s per response) than hosted APIs.
- **Negative:** Smaller local models are more sensitive to noisy context and prompt formatting than frontier models (e.g., GPT-4o / Claude 3.5), making clean code chunking (ADR-008) and strict system prompts essential.

---

### ADR-007: `sentence-transformers` for Embeddings

- **Status:** Accepted
- **Scope:** Dense vector generation for indexing and retrieval (`ai-service/app/services/embeddings.py`)
- **See Also:** [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md)

#### Context

Every code chunk indexed from a repository—and every user question—must be converted into a dense numerical vector before querying Qdrant. Indexing a medium repository (e.g., 1,500–3,000 chunks) using a paid embedding API or a slow large model would either cost money, hit rate limits, or take far too long on a student laptop.

#### Decision

Use the Python **`sentence-transformers`** library running **`all-MiniLM-L6-v2`** locally inside `ai-service` (`384` dimensions, cosine similarity) as the default MVP embedding model, encapsulated behind `ai-service/app/services/embeddings.py` so code-specific models can be swapped in via configuration.

#### Rationale

- **Fast on CPU & tiny memory footprint:** `all-MiniLM-L6-v2` is only ~80–90 MB on disk and embeds hundreds of chunks in seconds even without a dedicated GPU.
- **Compact 384-dimensional vectors:** Smaller vectors mean ~4× less RAM and disk in Qdrant compared to 1536-dim OpenAI embeddings (`text-embedding-3-small`), speeding up HNSW search.
- **Zero API cost & no rate limits:** Batch indexing of entire repositories runs purely in-process without HTTP overhead to external embedding APIs.
- **Decoupled upgrade path:** By isolating model loading in `embeddings.py` and parameterizing Qdrant's vector size via `EMBEDDING_DIM` config, the team can later upgrade to code-specialized models (e.g., `BAAI/bge-base-en-v1.5` or `jinaai/jina-embeddings-v2-base-code`, 768 dims).

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **OpenAI `text-embedding-3-small`** | Requires paid API key, sends all repository source code off-machine during indexing, and introduces network latency/rate limits on bulk upserts. |
| **Ollama Embedding Models (`nomic-embed-text`)** | Good option, but adds an extra HTTP call per batch to Ollama and competes with the chat LLM for Ollama memory/queueing. In-process `sentence-transformers` avoids contention during indexing. |
| **Heavy Code Models (`CodeBERT` / `UniXcoder`) upfront** | Higher RAM/CPU cost (400–500+ MB) and slower CPU inference for marginal MVP gains; better introduced as an optional higher-tier config later. |

#### Consequences

- **Positive:** Fast, deterministic, offline embedding generation on any laptop with zero external dependencies.
- **Negative:** `all-MiniLM-L6-v2` is trained primarily on natural language and general web text (including code-adjacent docs), so purely symbolic queries (e.g., cryptic variable names without comments) can rank slightly lower than with specialized code-embedding models.
- **Negative (Important Operational Rule):** Qdrant collections fix vector dimensions at creation time (`384` for `all-MiniLM-L6-v2`). Changing `EMBEDDING_MODEL` to a model with a different dimension (e.g., `768`) requires recreating the `code_embeddings` collection and re-indexing repositories.

---

### ADR-008: Code-Aware Chunking Strategy

- **Status:** Accepted
- **Scope:** Source code segmentation before embedding (`ai-service/app/services/`)
- **See Also:** [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md)

#### Context

Standard text RAG pipelines split documents every `N` characters (e.g., `RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)`). When applied blindly to source code, fixed-size splitting slices right through the middle of functions, detaches docstrings or JSDoc comments from their implementations, and mixes unrelated helper methods into the same vector.

#### Decision

Implement a **code-aware chunking strategy** that parses files along **syntactic boundaries (functions, classes, methods, and top-level module blocks)** using AST / tree-sitter-style structural rules, falling back to logical line-boundary chunking only for unsupported file formats or oversized blocks.

#### Rationale

- **Preserves complete semantic units:** Embedding a complete function (signature + docstring + body) produces a far cleaner vector representation than half of function A glued to half of function B.
- **Accurate, actionable citations:** Because each chunk corresponds to a named symbol (`symbol_name`, `chunk_type`, `start_line`, `end_line`), the UI and PR analyzer can tell the developer *exactly* which function or class to inspect.
- **Higher signal-to-noise ratio for smaller LLMs:** Local 8B models (ADR-006) reason noticeably better when given 4 complete, self-contained functions rather than 6 fragmented snippets.

**Concrete Comparison:**

```text
❌ Fixed-Size Text Chunking (500 chars):
  Chunk 1: "...} catch (err) { next(err); } } \n\n export async function verifyGitHubSig"
  Chunk 2: "nature(req, res, next) { const sig = req.headers['x-hub-signature-256']; ..."
  (Both chunks are broken; neither matches cleanly on function name or error flow.)

✅ Code-Aware Chunking (Function Boundary):
  Chunk 1: { symbol_name: "createRepository", start_line: 10, end_line: 34, content: "export async function createRepository(...) { ... }" }
  Chunk 2: { symbol_name: "verifyGitHubSignature", start_line: 36, end_line: 61, content: "export async function verifyGitHubSignature(...) { ... }" }
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Fixed Character / Token Window Splitting** | Simple to implement (3 lines of code), but destroys syntactic context, breaks brace/indentation structure, and degrades retrieval quality for code Q&A. |
| **Whole-File Embeddings** | Files with 500+ lines exceed `all-MiniLM-L6-v2`'s token window (truncating the bottom 70% of the file) and flood the LLM prompt context. |

#### Consequences

- **Positive:** Dramatically cleaner retrieval results, exact symbol + line-range metadata in Qdrant payloads, and better RAG answers from local LLMs.
- **Negative:** More complex to implement and test than character splitting; each primary language (JavaScript/TypeScript, Python, etc.) needs structural boundary extraction plus a clean fallback for config/markdown/oversized functions (>150 lines).

---

### ADR-009: JWT Authentication

- **Status:** Accepted
- **Scope:** Frontend ↔ Backend API authentication (`backend/src/middleware/`, `frontend/src/stores/`)
- **See Also:** [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md)

#### Context

The React SPA (`:5173` / `:80`) communicates with the Node.js REST API (`:3001`) to manage user-owned repositories, conversations, and PR reviews. We needed a clean authentication mechanism that works seamlessly across Vite dev proxies, Nginx reverse proxies, and API clients without introducing heavy session-store coupling.

#### Decision

Use **stateless JSON Web Tokens (JWT)** signed with HMAC-SHA256 (`JWT_SECRET`) by the Node.js backend, sent by the React frontend in `Authorization: Bearer <token>` headers (or secure HTTP-only cookie configuration as hardened in [10-SECURITY-AND-AUTHENTICATION.md](10-SECURITY-AND-AUTHENTICATION.md)). Note that internal Node.js → Python calls do **not** carry user JWTs; authorization is enforced in Node.js before forwarding.

#### Rationale

- **Stateless verification:** Express auth middleware verifies the token signature and extracts `userId` without querying Redis or MongoDB on every single static/metadata check (though ownership checks still verify `repository.userId` in MongoDB).
- **Decoupled SPA + API architecture:** Works cleanly whether the frontend is served from Vite (`localhost:5173`), Nginx (`localhost:80`), or tested directly with `curl`/Postman/Swagger.
- **Industry-standard learning value:** Understanding JWT headers, claims (`sub`, `exp`, `iat`), signing secrets, and expiry handling is a core skill for student full-stack developers.

```json
// Decoded JWT payload issued by backend auth controller
{
  "sub": "665f19012e8b4d0012a4b600",
  "githubUsername": "octocat",
  "role": "user",
  "iat": 1717500000,
  "exp": 1717586400
}
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Server-Side Sessions (`express-session` + Redis)** | Stateful; requires session store lookups on every request and adds cookie/CSRF/CORS friction during local cross-origin development (`5173` → `3001`). |
| **Forwarding Raw GitHub OAuth Tokens from Browser** | Exposes third-party provider tokens to frontend code and tightly couples API sessions to GitHub token expiry. |

#### Consequences

- **Positive:** Simple, stateless verification in Express middleware and effortless testing with REST clients.
- **Negative:** A minted JWT remains valid until its `exp` timestamp unless a token blocklist is maintained in Redis. Mitigated by keeping access-token lifetimes short (e.g., 24h or 15m + refresh flow) and verifying user existence on sensitive operations.

---

### ADR-010: REST APIs over GraphQL

- **Status:** Accepted
- **Scope:** Frontend ↔ Backend (`/api/*`) and Backend ↔ AI Service internal endpoints
- **See Also:** [04-API-SPECIFICATION.md](04-API-SPECIFICATION.md)

#### Context

The frontend needs standard CRUD operations (repositories, conversations, messages, PR reviews), job status polling (`indexing_jobs`), and chat Q&A submission. Meanwhile, the Node.js backend needs a straightforward RPC-like interface to invoke the Python AI service.

#### Decision

Expose **RESTful HTTP JSON APIs** for both external Express endpoints (`/api/auth/*`, `/api/repositories/*`, `/api/conversations/*`, `/api/prs/*`, `/api/webhooks/github`) and internal FastAPI endpoints (`POST /internal/rag/query`, `POST /internal/index`, `POST /internal/pr/analyze`).

#### Rationale

- **Predictable resource model:** Entities like `/api/repositories/:id/conversations` and `/api/jobs/:id` map 1:1 to MongoDB collections and HTTP verbs (`GET`, `POST`, `DELETE`).
- **Trivial integration with TanStack Query & webhooks:** REST endpoints work naturally with TanStack Query cache keys (`['repos', repoId]`), standard HTTP status codes (`200`, `201`, `202 Accepted`, `401`, `404`), and GitHub's HTTP `POST` webhook delivery.
- **FastAPI native OpenAPI generation:** Python's FastAPI generates interactive Swagger docs (`/docs`) automatically for REST endpoints without writing GraphQL schemas and resolvers.
- **Lower cognitive overhead:** Student developers can debug any endpoint immediately using browser DevTools Network tab or `curl`.

| Operation | HTTP Method & Path | Response Code |
| :--- | :--- | :--- |
| Trigger repo indexing | `POST /api/repositories/:id/index` | `202 Accepted` |
| Poll indexing job status | `GET /api/jobs/:jobId` | `200 OK` |
| Ask codebase question | `POST /api/conversations/:id/messages` | `201 Created` |
| Receive GitHub webhook | `POST /api/webhooks/github` | `202 Accepted` |

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **GraphQL (Apollo / Yoga)** | Adds schema stitching, resolver boilerplate, N+1 DataLoader complexity, and makes HTTP status codes / caching / file & webhook handling awkward—with no real multi-client over-fetching problem to solve. |
| **gRPC between Node.js and Python** | Slightly lower serialization overhead, but requires `.proto` compilation pipelines in both JS and Python builds for payloads that are already dominated by multi-second LLM latency. |

#### Consequences

- **Positive:** Fast onboarding, standard HTTP status semantics, easy `curl`/Postman debugging, and zero schema-compiler build steps.
- **Negative:** Occasional minor over-fetching on detail pages or requiring two sequential calls when loading unrelated resources. Easily solved with purpose-built summary endpoints when needed.

---

### ADR-011: Monorepo Structure

- **Status:** Accepted
- **Scope:** Git repository layout (`/frontend`, `/backend`, `/ai-service`, `/docker`, `/docs`)
- **See Also:** [00-PROJECT-OVERVIEW.md](00-PROJECT-OVERVIEW.md), [12-DEPLOYMENT-AND-DEVOPS.md](12-DEPLOYMENT-AND-DEVOPS.md)

#### Context

`Git-Analyzer` spans three runtime services, Docker orchestration files, nginx configuration, and extensive system documentation. We needed to decide whether to place everything in one repository or split into separate Git repositories (`git-analyzer-frontend`, `git-analyzer-backend`, `git-analyzer-ai`, `git-analyzer-infra`).

#### Decision

Organize the entire project as a **single monorepo** (`Git-Analyzer/`) containing `/frontend`, `/backend`, `/ai-service`, `/docker`, `/docs`, and root project coordination files (`README.md`, `AGENTS.md`, `PROJECT_STATUS.md`).

#### Rationale

- **Atomic cross-service changes:** Adding a new field to PR review output touches `ai-service/app/models/`, `backend/src/models/`, and `frontend/src/types/` in **one Pull Request**, guaranteeing API contracts never drift out of sync across separate repos.
- **Single-command onboarding:** A student clones one repo and runs `docker compose -f docker/docker-compose.dev.yml up --build` to launch the entire system.
- **Unified documentation & AI-agent context:** Both human learners and AI coding assistants can inspect frontend types, backend controllers, and Python prompts in the same workspace.
- **Simplified GitHub Actions CI/CD:** One `.github/workflows/` pipeline can lint, test, and build all three services together (or conditionally by path filter).

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Polyrepo (Separate Repo per Service)** | Forces developers to clone 3–4 repos, manually coordinate Docker Compose mounts, and open synchronized PRs across repos for simple API changes. |
| **Full Monorepo Build Tooling (Turborepo / Nx)** | Useful at 20+ packages, but unnecessary overhead here because Python (`requirements.txt`) and Node.js (`package.json`) don't share runtime code directly—only JSON API contracts. |

#### Consequences

- **Positive:** Frictionless local setup, synchronized cross-service PRs, and unified documentation.
- **Negative:** CI runs slightly longer if not configured with path filters, and developers must be careful not to leak Python virtualenvs or `node_modules` into Docker build contexts (mitigated via `.gitignore` and `.dockerignore`).

---

### ADR-012: FastAPI for AI Service

- **Status:** Accepted
- **Scope:** Python AI microservice framework (`ai-service/app/main.py`)
- **See Also:** [04-API-SPECIFICATION.md](04-API-SPECIFICATION.md), [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md)

#### Context

The Python AI service exposes internal REST endpoints for indexing chunks, running RAG queries, and analyzing PR diffs. Those operations involve concurrent I/O calls to Qdrant, Ollama, and Groq, and require strict input/output validation so the Node.js backend always receives predictable JSON shapes.

#### Decision

Build `ai-service/` using **FastAPI** with **Pydantic** models (`ai-service/app/models/`) and **Uvicorn** ASGI server.

#### Rationale

- **First-class `async/await` support:** FastAPI runs on ASGI, making concurrent async HTTP calls to Ollama/Groq (`httpx.AsyncClient`) and async Qdrant queries natural without blocking worker threads.
- **Pydantic runtime validation:** Request payloads from Node.js and structured responses (such as RAG citations or PR review severity fields) are automatically validated with clear `422 Unprocessable Entity` diagnostics on mismatch.
- **Interactive OpenAPI docs (`/docs`):** Developers can inspect and test `/internal/rag/query` or `/internal/pr/analyze` directly in the browser at `http://localhost:8000/docs`.
- **Ecosystem alignment:** LangChain, LangGraph, Qdrant, and modern Python LLM SDKs all integrate smoothly with FastAPI and Pydantic v2.

```python
# Example Pydantic contract in ai-service/app/models/
from pydantic import BaseModel, Field

class RAGQueryRequest(BaseModel):
    repository_id: str
    question: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=6, ge=1, le=20)
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Flask** | Synchronous WSGI by default; lacks built-in Pydantic request/response validation and auto-generated OpenAPI `/docs` without third-party extensions. |
| **Django / Django REST Framework** | Heavyweight monolith framework designed around SQL ORMs, admin panels, and HTML templates—none of which `ai-service` uses (MongoDB is owned by Node.js). |

#### Consequences

- **Positive:** Clean typed Python contracts, automatic API documentation, and fast async I/O.
- **Negative:** Developers must remember not to run CPU-heavy synchronous operations (like embedding 500 chunks) directly on the asyncio event loop without offloading to a threadpool (`asyncio.to_thread` or FastAPI `def` routes).

---

### ADR-013: TanStack Query for Data Fetching

- **Status:** Accepted
- **Scope:** Frontend server-state management (`frontend/src/hooks/`, `frontend/src/services/`)
- **See Also:** [08-FRONTEND-ARCHITECTURE.md](08-FRONTEND-ARCHITECTURE.md)

#### Context

The React frontend manages asynchronous **server state** rather than pure local UI state: repository lists, multi-turn chat histories, PR review details, and—critically—**live polling of background indexing jobs** (`indexing_jobs`) until status transitions from `queued` → `processing` → `completed`. Writing manual `useEffect` + `fetch` + `useState` everywhere causes race conditions, duplicate network calls, and stale caches.

#### Decision

Use **TanStack Query (React Query)** for all server-state fetching, caching, mutations, and job-status polling, keeping global client-only state (such as auth user metadata or sidebar collapse) in lightweight stores (`frontend/src/stores/`).

#### Rationale

- **Built-in polling for BullMQ jobs:** `refetchInterval` can automatically poll `GET /api/jobs/:id` every 2 seconds while a job is active and stop automatically once `status === "completed"` or `"failed"`.
- **Automatic cache invalidation:** When a user triggers `indexRepository` or sends a chat message via `useMutation`, `queryClient.invalidateQueries()` refreshes the UI consistently without manual array stitching.
- **Eliminates boilerplate:** Gives `isPending`, `isError`, retry backoff, and window-focus refetching out of the box.

```typescript
// Example job-polling hook pattern in frontend/src/hooks/
export function useIndexingJob(jobId: string | undefined) {
  return useQuery({
    queryKey: ["indexing-job", jobId],
    queryFn: () => fetchIndexingJob(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "queued" || status === "processing" ? 2000 : false;
    },
  });
}
```

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Manual `useEffect` + `fetch` / `axios`** | Prone to memory leaks, stale closures, missing abort signals, and duplicated loading/error state across every component. |
| **Redux Toolkit (without RTK Query) / Zustand alone** | Great for client UI state, but forces developers to hand-roll server caching, staleness rules, and background refetching. |

#### Consequences

- **Positive:** ~60–70% less data-fetching boilerplate, clean separation between server state (TanStack Query) and client UI state (`stores/`), and effortless job-progress polling.
- **Negative:** Adds a small learning curve around `queryKey` design and cache invalidation boundaries, and increases the JS bundle slightly (~13 KB gzipped).

---

### ADR-014: Tailwind CSS for Styling

- **Status:** Accepted (Updated in Phase 1 to Tailwind CSS v4 CSS-first `@theme`)
- **Scope:** Frontend styling & design system (`frontend/src/styles/tokens.css`, `frontend/src/styles/globals.css`, `frontend/src/components/ui/`)
- **See Also:** [03-UI-UX-DESIGN-SPECIFICATION.md](03-UI-UX-DESIGN-SPECIFICATION.md)

#### Context

The frontend includes both public showcase pages (`frontend/src/pages/public/`) and a dense developer workspace (`frontend/src/pages/app/`—code chat, diff/PR inspection, status badges, sidebars). We needed a styling approach that enables fast UI iteration, consistent spacing/colors, responsive layouts, and maintainable reusable primitives (`frontend/src/components/ui/`).

#### Decision

Use **Tailwind CSS v4** (`@tailwindcss/vite`) configured with CSS-first `@theme` design tokens in `frontend/src/styles/tokens.css` and shared architectural base styles in `frontend/src/styles/globals.css`.

#### Rationale

- **Design-token consistency:** Warm paper/carbon ink tokens, pine-emerald citation highlights, severity colors, typography (`Instrument Sans` + `IBM Plex Mono`), and radii live centrally in `tokens.css`, preventing ad-hoc styling across components.
- **Co-located styles & zero naming fatigue:** Developers build UI primitives (`Button`, `Badge`, `Card`, `SlashBadge`) directly in `.tsx` files without inventing hundreds of BEM class names.
- **Tiny production CSS bundles:** Vite + Tailwind v4 compiles and tree-shakes only used utilities automatically with zero separate PostCSS config boilerplate.
- **Fast responsive & dark-mode ergonomics:** Developer tools heavily benefit from clean dark/light surface tokens (`dark:*`) and responsive breakpoint prefixes (`md:`, `lg:`).

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **CSS Modules** | Clean scoping, but requires maintaining parallel `.module.css` files and makes sharing consistent spacing/color tokens across primitives slower. |
| **Runtime CSS-in-JS (`styled-components` / `emotion`)** | Adds runtime style injection overhead, complicates React 18/19 SSR/build optimization, and increases bundle size compared to build-time utility CSS. |
| **Heavy Component Suites (Material UI / Ant Design)** | Imposes opinionated aesthetics that are harder to customize into a clean, modern developer-tool look and ship larger JS bundles. |

#### Consequences

- **Positive:** Rapid UI prototyping, consistent design tokens, and minimal production CSS size.
- **Negative:** Complex interactive components can develop long `className` strings. Mitigated by extracting reusable design-system primitives in `frontend/src/components/ui/` and using a class-merging helper (`cn()`).

---

### ADR-015: Free-Tier First Strategy

- **Status:** Accepted
- **Scope:** Cost architecture, local execution, and cloud service selection across the entire stack
- **See Also:** [00-PROJECT-OVERVIEW.md](00-PROJECT-OVERVIEW.md), [12-DEPLOYMENT-AND-DEVOPS.md](12-DEPLOYMENT-AND-DEVOPS.md), [13-LOCAL-DEVELOPMENT-GUIDE.md](13-LOCAL-DEVELOPMENT-GUIDE.md)

#### Context

`Git-Analyzer` is built for student developers and open-source learners who want to study, run, and extend a realistic production-grade AI system without paying monthly SaaS bills for vector databases, LLM tokens, job queues, or managed Kubernetes clusters.

#### Decision

Design every layer of the MVP to run **at \$0 mandatory cost**, both completely locally via Docker Compose + Ollama and optionally on permanent free cloud tiers (MongoDB Atlas `M0`, Qdrant Cloud 1 GB free tier, Groq free API tier, GitHub Actions free minutes for public repos).

#### Free-Tier Bill of Materials

| Layer | Local (\$0) | Hosted Free-Tier Option (\$0) |
| :--- | :--- | :--- |
| **Frontend** | Vite dev / Nginx Docker | Vercel / Netlify / Cloudflare Pages |
| **Backend & Workers** | Node.js Docker container | Render / Railway / Fly.io free/trial tiers |
| **AI Service** | Python FastAPI Docker container | Self-hosted / single VPS container |
| **App Database** | `mongo:7` Docker container | MongoDB Atlas `M0` (512 MB) |
| **Vector Database** | `qdrant/qdrant` Docker container | Qdrant Cloud Free Cluster (1 GB) |
| **Queue Broker** | `redis:7-alpine` Docker container | Upstash Redis Free Tier |
| **Embeddings** | Local `all-MiniLM-L6-v2` (CPU) | Local in-container (no API needed) |
| **LLM Inference** | Local **Ollama** (`llama3.1:8b`) | **Groq** Free API Tier (rate-limited) |

#### Rationale

- **Zero barrier to entry:** Any developer with Docker, Git, and a standard laptop can run and verify the entire end-to-end RAG and PR-analysis pipeline on day one.
- **Teaches real resource awareness:** Working within local RAM, CPU, and free-tier token quotas encourages good engineering habits—like code-aware chunking (ADR-008), small top-k retrieval, and BullMQ concurrency throttling (ADR-005)—instead of throwing expensive 100k-token prompts at problems.
- **Clean upgrade path:** Because every dependency sits behind standard interfaces (Mongoose, Qdrant client, `BaseLLMProvider`), moving to paid production tiers later requires only environment variable changes—not code rewrites.

#### Alternatives Considered

| Alternative | Why It Was Rejected |
| :--- | :--- |
| **Cloud-Native Paid Defaults (OpenAI + Pinecone + Managed Kafka)** | Locks out students without credit cards, burns money during experimentation/testing loops, and makes offline or CI testing fragile. |

#### Consequences

- **Positive:** Completely accessible to students, portfolio reviewers, and open-source contributors with zero required billing accounts.
- **Negative (Known MVP Limitations):**
  1. **Local Hardware Ceiling:** Running Ollama (`8B` model) alongside Docker containers typically requires **16 GB system RAM** (8 GB minimum with smaller `3B` models or Groq fallback).
  2. **Inference Latency:** CPU-only local inference is slower (seconds per answer) than commercial GPU endpoints.
  3. **Free-Tier Quotas:** If deployed on free cloud tiers, services may experience cold starts, 512 MB–1 GB storage caps, and Groq requests-per-minute throttling—meaning large monorepos (10,000+ files) should be filtered (ignoring `node_modules`, `dist`, lockfiles) before indexing.

---

## 4. Proposing New Decisions

As `Git-Analyzer` evolves toward post-MVP features (such as **LangGraph** multi-step PR review agents, incremental commit-diff re-indexing, or SSE token streaming), new major architectural choices should be appended here as `ADR-016`, `ADR-017`, and so on.

Before opening a PR that introduces a new database, framework, authentication mechanism, or service boundary:

1. Check existing ADRs above to ensure the change aligns with current boundaries (especially **ADR-001**, **ADR-006**, and **ADR-015**).
2. Add a new ADR entry using the standard template (`Status`, `Context`, `Decision`, `Rationale`, `Alternatives Considered`, `Consequences`).
3. Update any affected specification documents (e.g., [02-SYSTEM-ARCHITECTURE.md](02-SYSTEM-ARCHITECTURE.md) or [05-AI-RAG-PIPELINE.md](05-AI-RAG-PIPELINE.md)).
