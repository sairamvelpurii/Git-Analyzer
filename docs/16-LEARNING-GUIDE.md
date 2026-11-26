# 16 — Learning Guide: Building the AI Codebase & Pull Request Analyzer

> **Audience:** Student developers and aspiring full-stack + AI engineers  
> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `02-SYSTEM-ARCHITECTURE.md`, `04-BACKEND-ARCHITECTURE.md`, `AGENTS.md`

Welcome to the **AI Codebase & Pull Request Analyzer** (`Git-Analyzer`). This guide is designed as both a **curriculum** and a **navigation map** for student developers who want to understand how modern full-stack web engineering and practical AI systems fit together in a real, production-style project.

Instead of building a toy single-file chatbot, `Git-Analyzer` combines three cooperating runtime services—a **React + TypeScript SPA**, a **Node.js + Express API server**, and a **Python + FastAPI AI service**—backed by **MongoDB**, **Qdrant**, **Redis/BullMQ**, **GitHub Apps**, and **local-first LLMs (Ollama)** or **hosted inference (Groq)**. By studying and extending this codebase, you will learn the exact patterns used in modern AI developer tools.

---

## 1. What You'll Learn from This Project

Every layer of `Git-Analyzer` maps directly to core industry skills. The table below connects each technology or engineering concept in this repository to what you will actually learn by building and reading it, along with where it lives in the codebase.

| Skill / Technology | What Building This Project Teaches You | Where to See It in `Git-Analyzer` |
| :--- | :--- | :--- |
| **Full-Stack Architecture Design** | How to split responsibilities across a frontend SPA, an API gateway/orchestration backend, and a specialized Python AI service without creating a tangled monolith or over-complicated microservices. | `docs/02-SYSTEM-ARCHITECTURE.md`, `docker/docker-compose.yml` |
| **React + TypeScript SPA Development** | How to build type-safe interfaces with reusable design-system primitives, client-side routing (React Router), server-state caching and job polling (TanStack Query), and clean component hierarchies. | `frontend/src/pages/`, `frontend/src/components/`, `frontend/src/hooks/` |
| **REST API Design with Express** | How to design predictable resource endpoints, separate HTTP routing from controllers and services, return consistent error envelopes, and structure an Express application cleanly. | `backend/src/routes/`, `backend/src/controllers/`, `backend/src/app.js` |
| **MongoDB Schema Design** | How to model relational-like references (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) in a document database using Mongoose schemas, indexes, and timestamps. | `backend/src/models/` |
| **Authentication & Authorization** | How stateless JWT authentication works, how protected routes verify token signatures via middleware, and why authorization checks (verifying repo ownership) matter as much as authentication. | `backend/src/middleware/`, `frontend/src/stores/` |
| **GitHub API Integration** | How to authenticate as a **GitHub App** using Octokit, mint short-lived installation tokens, fetch repository file trees and PR diffs, and verify incoming webhook signatures (`POST /api/webhooks/github`). | `backend/src/services/github.service.js` |
| **Python FastAPI Development** | How to build high-performance async Python APIs with automatic OpenAPI docs, Pydantic request/response validation, and clean dependency injection for internal service-to-service communication. | `ai-service/app/main.py`, `ai-service/app/api/`, `ai-service/app/models/` |
| **Embedding Models & Vector Databases** | How embedding models (like `all-MiniLM-L6-v2`, 384 dimensions) turn source code and questions into dense vectors, and how **Qdrant** indexes and searches them in `code_embeddings`. | `ai-service/app/services/embeddings.py`, `ai-service/app/services/retrieval.py` |
| **RAG (Retrieval-Augmented Generation)** | How to ground an LLM in your own private data by chunking code by function/class, retrieving the most relevant chunks for a user query, and citing exact files and line numbers. | `ai-service/app/services/rag_pipeline.py` |
| **LLM Integration & Prompt Engineering** | How to write structured system/user prompts, enforce JSON or citation formatting, handle context-window budgets, and swap between local **Ollama** and cloud **Groq** via an abstraction layer. | `ai-service/app/services/llm_provider.py`, `ai-service/app/prompts/`, `ai-service/app/services/pr_analyzer.py` |
| **Asynchronous Job Processing** | How to keep HTTP APIs fast by offloading slow tasks (cloning/fetching repos, generating embeddings, analyzing PRs) to **Redis + BullMQ** background queues with retries and progress tracking. | `backend/src/services/queue.service.js`, `backend/src/workers/` |
| **Docker Containerization** | How to package multi-language services (Node.js, Python, Nginx, MongoDB, Qdrant, Redis) into reproducible containers and wire them together on a private internal network with Docker Compose. | `docker/docker-compose.yml`, `docker/docker-compose.dev.yml`, `ai-service/Dockerfile` |
| **CI/CD Pipelines** | How to automate linting, type-checking, unit tests, and container builds on every pull request using GitHub Actions workflows so regressions are caught before merge. | `.github/workflows/` |
| **Security Best Practices** | How to protect secrets with `.env` files, validate webhook HMAC signatures, isolate internal services (`ai-service` on port `8000` has no public exposure), and sanitize user inputs before DB or LLM calls. | `backend/src/middleware/`, `.env.example`, `docker/nginx/` |

---

## 2. Prerequisites

You do **not** need to be an expert in machine learning or distributed systems before starting. However, having a working foundation in the areas below will keep you moving smoothly without getting stuck on language syntax.

### 2.1 JavaScript / TypeScript Basics
- **What you should know:** Variables (`const`/`let`), arrow functions, destructuring, ES modules (`import`/`export`), `async`/`await`, Promises, and basic TypeScript interfaces/types (`interface`, `type`, union types, generics like `Promise<T>`).
- **Quick self-check:** Can you write an `async` function that uses `fetch()` to call a JSON endpoint and type the returned object with a TypeScript `interface`?

### 2.2 Python Basics
- **What you should know:** Functions, classes, dictionaries/lists, list comprehensions, virtual environments (`venv`), `pip install -r requirements.txt`, type hints (`def embed(texts: list[str]) -> list[list[float]]:`), and `async def`.
- **Quick self-check:** Can you create a virtual environment, install a package, and write a typed Python class with an `async` method?

### 2.3 React Fundamentals
- **What you should know:** Functional components, JSX, props, `useState`, `useEffect`, conditional rendering, list rendering with `.map()` and `key`, and handling form submissions.
- **Quick self-check:** Can you build a controlled form component in React that disables its submit button while an async request is pending?

### 2.4 HTTP & REST Concepts
- **What you should know:** HTTP methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`), status codes (`200`, `201`, `400`, `401`, `403`, `404`, `500`), request headers (`Authorization`, `Content-Type`), path parameters vs. query parameters, and JSON payloads.
- **Quick self-check:** Do you understand why `POST /api/repos/123/index` returning `202 Accepted` with a job ID is different from returning `200 OK` after waiting 3 minutes?

### 2.5 Basic Database Concepts
- **What you should know:** What a primary key / `_id` is, how collections/tables store records, one-to-many relationships (e.g., one `user` owns many `repositories`; one `conversation` has many `messages`), and why indexes speed up queries.
- **Quick self-check:** If a `messages` document stores `conversationId`, how would you query all messages for a single conversation sorted chronologically?

### 2.6 Git Basics
- **What you should know:** `git clone`, `git status`, `git checkout -b`, `git add`, `git commit`, `git push`, resolving simple merge conflicts, and what a Pull Request diff represents.
- **Quick self-check:** Can you inspect `git diff main...feature-branch` and understand which lines were added (`+`) and removed (`-`)?

### 2.7 Command Line Comfort
- **What you should know:** Navigating directories (`cd`, `ls`/`dir`), reading environment variables, running local servers, killing processes on occupied ports, and reading terminal stack traces without panicking.

---

## 3. Recommended Learning Path

One of the biggest mistakes students make is trying to learn **React, Express, MongoDB, GitHub Apps, Docker, FastAPI, Embeddings, Qdrant, LLMs, and BullMQ** all on the same day. Instead, build momentum in layers—starting with visible UI feedback and moving deeper into infrastructure and AI.

```mermaid
flowchart LR
    S1["1. Frontend<br/>React + Tailwind"] --> S2["2. Backend<br/>Express + MongoDB"]
    S2 --> S3["3. GitHub API<br/>App + Webhooks"]
    S3 --> S4["4. Docker<br/>Compose Stack"]
    S4 --> S5["5. AI Service<br/>Python + FastAPI"]
    S5 --> S6["6. Embeddings<br/>Qdrant Vectors"]
    S6 --> S7["7. RAG Pipeline<br/>Ollama / Groq"]
    S7 --> S8["8. Background Jobs<br/>Redis + BullMQ"]
    S8 --> S9["9. Testing<br/>Unit + Integration"]
    S9 --> S10["10. Deployment<br/>Nginx + CI/CD"]
```

### Step 1: Start with Frontend (`React + TypeScript + Tailwind CSS`)
- **Why first:** You get immediate visual feedback in the browser on port `5173`, which keeps motivation high.
- **Focus on:**
  - Setting up routes with React Router (`frontend/src/pages/public/` vs. `frontend/src/pages/app/`).
  - Building reusable primitives in `frontend/src/components/ui/` (buttons, badges, cards, modals).
  - Fetching mock or API data cleanly with **TanStack Query** (`frontend/src/hooks/` and `frontend/src/services/`).

### Step 2: Add Backend (`Node.js + Express + MongoDB`)
- **Why next:** Connecting your React UI to persistent data turns static pages into a real application.
- **Focus on:**
  - Defining Mongoose schemas in `backend/src/models/` for `users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, and `reviews`.
  - Writing Express routes (`backend/src/routes/`) and controllers (`backend/src/controllers/`).
  - Securing endpoints with JWT middleware (`backend/src/middleware/`).

### Step 3: GitHub Integration (`GitHub App + Octokit + Webhooks`)
- **Why next:** Before analyzing code, your backend needs real repositories and pull requests from GitHub.
- **Focus on:**
  - Registering a GitHub App and understanding installation IDs.
  - Using Octokit in `backend/src/services/github.service.js` to list repositories, fetch file trees, and read PR diffs.
  - Verifying incoming webhook payloads at `POST /api/webhooks/github`.

### Step 4: Docker & Infrastructure (`Docker + Docker Compose`)
- **Why next:** Once your app relies on MongoDB, Redis, Qdrant, and two backend services, installing them manually on your laptop becomes fragile.
- **Focus on:**
  - Reading `docker/docker-compose.dev.yml` and `docker/docker-compose.yml`.
  - Understanding container networking (how `backend` reaches `ai-service` at `http://ai-service:8000` instead of `localhost`), volumes for persistent DB data, and `.env` injection.

### Step 5: Python AI Service (`Python + FastAPI`)
- **Why next:** Now you introduce the core differentiator of the project—dedicated AI computation in Python.
- **Focus on:**
  - Creating FastAPI routes in `ai-service/app/api/` and Pydantic schemas in `ai-service/app/models/`.
  - Testing internal endpoints directly via FastAPI's automatic Swagger UI at `http://localhost:8000/docs`.
  - Calling the Python service from Node.js (`backend/src/services/ai.service.js`).

### Step 6: Embeddings & Vector Search (`all-MiniLM-L6-v2` + `Qdrant`)
- **Why next:** Before an LLM can answer questions accurately, you need reliable semantic code retrieval.
- **Focus on:**
  - Splitting source files into code-aware chunks (by function/class).
  - Generating 384-dimensional vectors in `ai-service/app/services/embeddings.py`.
  - Storing and querying points in Qdrant's `code_embeddings` collection via `ai-service/app/services/retrieval.py` with `repo_id` filters.

### Step 7: RAG Pipeline & PR Analysis (`Ollama / Groq + Prompt Engineering`)
- **Why next:** This brings search and language generation together.
- **Focus on:**
  - Implementing the `LLMProvider` abstraction (`ai-service/app/services/llm_provider.py`) so Ollama (local) and Groq (optional hosted) share the same interface.
  - Writing prompt templates in `ai-service/app/prompts/` that force grounded answers with file paths and line numbers.
  - Combining PR diffs with retrieved context in `ai-service/app/services/pr_analyzer.py`.

### Step 8: Background Jobs (`Redis + BullMQ`)
- **Why next:** Indexing a 500-file repository takes seconds or minutes—way too long for a synchronous HTTP request.
- **Focus on:**
  - Enqueueing jobs in `backend/src/services/queue.service.js`.
  - Processing jobs asynchronously in `backend/src/workers/`, updating `indexing_jobs` progress in MongoDB, and polling job status from React with TanStack Query.

### Step 9: Testing (`Unit + Integration Tests`)
- **Why next:** Once features work manually, automated tests ensure new changes don't silently break authentication, chunking, or RAG formatting.
- **Focus on:**
  - Mocking external APIs (GitHub, Ollama/Groq) in unit tests.
  - Testing code chunkers, API validation, auth middleware, and Pydantic schemas.

### Step 10: Deployment & CI/CD (`Nginx + GitHub Actions`)
- **Why last:** Shipping reliably wraps everything together.
- **Focus on:**
  - Serving the built Vite static bundle through Nginx (`docker/nginx/`) and proxying `/api` traffic to port `3001`.
  - Running automated lint, build, and test workflows in GitHub Actions on every push/PR.

---

## 4. Key Concepts Explained

### 4.1 What is a GitHub App and how does it differ from OAuth?

A **GitHub App** is an integration model where the application acts as its own first-class entity on GitHub, installed onto specific user accounts or organizations with **fine-grained, repository-scoped permissions**. When a user installs the `Git-Analyzer` GitHub App, they explicitly choose *which* repositories the app can access (for example, only two specific repos rather than every private repo in their account) and grant only the permissions the app actually needs (such as read-only contents and read/write pull requests).

By contrast, a traditional **GitHub OAuth App** acts *as the user*. If you request broad OAuth scopes like `repo`, your server receives a token with full read/write access to **every** public and private repository the user can touch—even repositories unrelated to your tool. Additionally, OAuth tokens are tied to a human user's personal permissions; if that developer leaves an organization, integrations built on their OAuth token break immediately.

In `Git-Analyzer`, choosing a GitHub App provides three major engineering advantages:
1. **Least-privilege security:** Users only expose the repositories they want analyzed.
2. **Short-lived installation tokens:** `backend/src/services/github.service.js` signs a short JWT with the app's private key to request a 1-hour installation access token via Octokit, minimizing blast radius if a token leaks.
3. **Built-in webhooks:** GitHub Apps natively deliver signed events (like `pull_request` opened/synchronized) directly to `POST /api/webhooks/github` without requiring you to register per-repo webhooks manually.

---

### 4.2 What are embeddings and why do they enable code search?

An **embedding** is a fixed-length array of floating-point numbers (a dense vector) that represents the *semantic meaning* of a piece of text or code. In `Git-Analyzer`, the default embedding model (`all-MiniLM-L6-v2`) converts any code snippet or English question into a list of **384 numbers**, such as `[0.0214, -0.1183, 0.4491, ...]`. Models are trained so that inputs with similar meaning land close together in 384-dimensional mathematical space, while unrelated inputs land far apart.

Traditional keyword search (like `grep` or SQL `LIKE`) fails when developers phrase questions differently than symbol names in the codebase. If a user asks *"Where do we check if a user is logged in?"*, a keyword search for `"logged in"` will miss a function named `verifyJwtMiddleware` because those exact words never appear in the file.

Embeddings solve this semantic gap. Because the embedding model understands software concepts, the vector for the question *"Where do we check if a user is logged in?"* points in nearly the same direction as the vector for an Express middleware function validating an `Authorization: Bearer` JWT header. That lets `ai-service/app/services/retrieval.py` find the right code even when zero keywords match.

---

### 4.3 What is RAG and why not just send all code to the LLM?

**RAG (Retrieval-Augmented Generation)** is a three-step pattern: (1) **Retrieve** only the most relevant snippets from an external knowledge store, (2) **Augment** the LLM prompt with those exact snippets, and (3) **Generate** an answer grounded in that retrieved evidence. Instead of relying on what the LLM memorized during training—which obviously does not include your private GitHub repositories—RAG supplies fresh, exact source code at query time.

You might wonder: *"Why not just concatenate the entire repository into one giant prompt and send it to the LLM?"* First, **context window limits and hardware constraints**: even a medium repository easily exceeds hundreds of thousands of tokens, and local models running on Ollama (a core goal of `Git-Analyzer`'s free-tier-first design) typically perform best with compact context windows (e.g., 4k–32k tokens). Second, **cost, latency, and "lost in the middle" degradation**: stuffing 200 irrelevant files into a prompt makes local inference painfully slow, increases hosted API costs (like Groq token limits), and causes LLMs to miss subtle details buried in noise.

RAG gives us precision and speed. When a developer asks a question in `Git-Analyzer`, Qdrant retrieves just the top `k` (e.g., 5–8) most relevant functions or classes for that specific `repo_id`, keeping prompts fast, cheap, and accurate with verifiable file and line citations.

---

### 4.4 What is vector similarity search?

**Vector similarity search** is the mathematical process of finding which stored vectors in a database are closest to a new query vector. When `ai-service/app/services/embeddings.py` embeds a user question into a 384-dimensional vector, Qdrant compares that vector against thousands of code chunk vectors stored in the `code_embeddings` collection—typically using **Cosine Similarity**, which measures the angle between two vectors (ranging from `-1` to `1`, where `1` means identical semantic direction).

Checking every vector one by one (brute-force search) works for a few hundred chunks, but becomes slow on large monorepos with tens or hundreds of thousands of functions. Vector databases like **Qdrant** use specialized graph-based index structures—most commonly **HNSW (Hierarchical Navigable Small World)**—to jump rapidly through neighborhoods of similar vectors and return the top-k closest matches in milliseconds.

Crucially, Qdrant also supports **payload filtering** alongside vector search. Every point in `code_embeddings` stores metadata like `repo_id`, `file_path`, `language`, `symbol_name`, `start_line`, and `end_line`. When querying, `Git-Analyzer` filters strictly by `repo_id` first so questions about Repository A can *never* accidentally leak or retrieve code chunks from Repository B.

```json
{
  "filter": {
    "must": [
      { "key": "repo_id", "match": { "value": "66f1a9c2e4b01a2b3c4d5e6f" } }
    ]
  },
  "vector": [0.021, -0.118, 0.449, "... (384 dims total)"],
  "limit": 6,
  "with_payload": true
}
```

---

### 4.5 What is code chunking and why is it important?

**Code chunking** is the process of breaking large source files into smaller segments before generating embeddings and storing them in a vector database. A naive approach used in basic document tutorials is **fixed-size text chunking**—for example, slicing a file every 500 characters with a 50-character overlap.

For source code, fixed-size character slicing causes serious problems. It routinely cuts a function in half right in the middle of an `if` block, separates a function's docstring/signature from its implementation, or merges the end of one class with the start of an unrelated helper function. When an incomplete or mashed-up chunk is embedded, its vector becomes noisy, and when it is handed to the LLM, the model hallucinates missing logic because it cannot see the full function body.

`Git-Analyzer` uses **code-aware chunking**: splitting files along syntactic boundaries such as functions, methods, classes, and module-level definitions (while falling back gracefully for oversized blocks or config files). Each chunk preserves clean metadata (`symbol_name`, `symbol_type`, `start_line`, `end_line`, `file_path`), giving both the vector search engine and the LLM complete, self-contained logical units to reason about.

---

### 4.6 What is prompt engineering?

**Prompt engineering** is the craft of structuring instructions, context, constraints, and output formats so an LLM produces reliable, accurate, and parseable responses. In production engineering, a prompt is not a casual chat message—it is a **contract** between your application code and a probabilistic language model, versioned and tested in `ai-service/app/prompts/`.

In `Git-Analyzer`, prompt engineering solves two critical failure modes: **hallucination** and **unstructured output**. Without strict instructions, an LLM asked *"How does auth work?"* might invent plausible-sounding file names or functions that do not exist in your repo. Similarly, a PR analyzer that returns free-form prose is difficult for the React UI to render as severity-tagged cards (`critical`, `warning`, `suggestion`) mapped to specific file lines.

To prevent this, our prompt templates enforce clear rules:
- **Grounding constraint:** *"Answer ONLY using the provided code chunks. If the context does not contain the answer, state what is missing."*
- **Citation discipline:** *"Always cite exact `file_path` and line ranges (`start_line`-`end_line`)."*
- **Structured output (for PR reviews):** Providing an explicit JSON schema or Pydantic-validated structure so `pr_analyzer.py` can store structured findings in MongoDB's `reviews` collection reliably.

---

### 4.7 What are background job queues and why use them?

A **background job queue** decouples receiving a request from doing the heavy work required to fulfill it. When a user clicks **"Index Repository"** or GitHub fires a `pull_request` webhook, the backend does **not** clone files, parse functions, compute hundreds of embeddings, and wait for an LLM inside the HTTP request handler. Doing so would block the Node.js event loop or hit HTTP timeout limits (often 30–60 seconds in browsers and Nginx proxies).

Instead, `Git-Analyzer` uses **Redis + BullMQ**. The Express controller creates an `indexing_jobs` record in MongoDB with status `queued`, pushes a small job message (`{ repoId, jobId, installationId }`) onto a BullMQ queue (`repo-indexing` or `pr-analysis`), and immediately returns `202 Accepted` to the client. Separate worker processes (`backend/src/workers/`) pull jobs from Redis at a controlled concurrency rate, call the Python AI service, update progress (`25%`, `60%`, `100%`) in MongoDB, and handle automatic retries with exponential backoff if a transient network error occurs.

```mermaid
sequenceDiagram
    participant UI as React Frontend
    participant API as Express API (:3001)
    participant DB as MongoDB
    participant Q as Redis / BullMQ
    participant W as BullMQ Worker
    participant AI as FastAPI AI Service (:8000)

    UI->>API: POST /api/repos/:id/index
    API->>DB: Create indexing_jobs doc (status: "queued")
    API->>Q: Enqueue job { repoId, jobId }
    API-->>UI: 202 Accepted { jobId }
    Q->>W: Deliver job to worker
    W->>DB: Update status: "processing"
    W->>AI: POST /internal/index (chunks + embeddings -> Qdrant)
    AI-->>W: 200 OK { chunksIndexed: 142 }
    W->>DB: Update status: "completed"
    UI->>API: Poll GET /api/jobs/:jobId (TanStack Query)
    API-->>UI: { status: "completed", progress: 100 }
```

---

### 4.8 What is JWT authentication?

A **JSON Web Token (JWT)** is a compact, cryptographically signed string used to prove a user's identity across stateless HTTP requests. It consists of three Base64URL-encoded parts separated by dots: `header.payload.signature`. The `payload` holds claims such as the user's MongoDB `userId`, role, and expiration timestamp (`exp`), while the `signature` is computed using a server-side secret key (`JWT_SECRET`).

When a user signs into `Git-Analyzer`, the Node.js backend verifies their identity and issues a signed JWT. On subsequent requests, the React frontend attaches `Authorization: Bearer <token>` in the HTTP headers. Express auth middleware (`backend/src/middleware/`) verifies the signature and expiration without needing to look up a session table on every request—and if anyone tampers with even one character of the `userId` in the payload, signature verification fails immediately.

Two critical rules apply to JWTs in this architecture:
1. **Signing is not encryption:** Anyone can decode the Base64 payload to read `userId` or `exp`, so never put passwords, GitHub secrets, or sensitive private data inside a JWT payload.
2. **Internal trust boundary:** The React frontend sends JWTs only to the Node.js backend (`:3001`). Node.js verifies the JWT and repo ownership *before* making trusted internal requests to the Python AI service (`:8000`), so the AI service stays focused on AI logic rather than duplicating auth checks.

---

### 4.9 What is Docker Compose and why use it?

Running `Git-Analyzer` manually without containers would require installing and starting **six separate processes** on your machine with matching versions: Node.js, Python 3.x, Vite/Nginx, MongoDB, Qdrant, and Redis—plus Ollama if running local LLMs. Every teammate on Windows, macOS, or Linux would hit subtle "works on my machine" port conflicts, Python dependency mismatches, or missing system libraries.

**Docker** packages each service together with its exact runtime and dependencies inside an isolated **container** defined by a `Dockerfile`. **Docker Compose** (`docker/docker-compose.yml` and `docker/docker-compose.dev.yml`) takes this one step further: it lets you define *all* containers, their environment variables, persistent storage volumes (so MongoDB and Qdrant keep your data across restarts), startup order, and private virtual networks in a single YAML file.

With Docker Compose, spinning up the entire multi-service stack takes one command (`docker compose up`). Even better, Compose creates an internal DNS network where containers address each other cleanly by service name (for example, `backend` calls `http://ai-service:8000` and connects to `mongodb://mongo:27017`), while keeping internal services like `ai-service`, `mongo`, `redis`, and `qdrant` off the public internet in production.

---

## 5. Architecture Concepts

Understanding *how* code is organized inside `Git-Analyzer` is just as important as knowing the syntax of React or Python. Six foundational software architecture patterns shape this codebase.

### 5.1 Client-Server Architecture
At the highest level, `Git-Analyzer` separates presentation from data and computation:
- **Client (`frontend/`):** Runs in the user's browser, renders UI state, manages forms and chat threads, and caches API responses via TanStack Query.
- **Server (`backend/` + `ai-service/`):** Owns authentication, secrets, database persistence, GitHub tokens, and LLM/vector workloads.
- **Why it matters:** A browser can never be trusted with secrets (`JWT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, `GROQ_API_KEY`) or direct database credentials. Keeping all sensitive logic on the server protects your users and your infrastructure.

### 5.2 Service-Oriented Design
Rather than forcing one programming language to do everything poorly, `Git-Analyzer` splits runtime responsibilities across **three focused services**:
1. **Frontend SPA (`:5173` / `:80`)** — React + TypeScript UI.
2. **Backend Orchestrator (`:3001`)** — Node.js + Express for auth, MongoDB, GitHub Octokit, and BullMQ.
3. **AI Service (`:8000`)** — Python + FastAPI for AST/code-aware chunking, sentence-transformer embeddings, Qdrant search, and LangChain/LLM inference.

```mermaid
flowchart TB
    Browser["Client: React SPA (:5173 / :80)"] -->|REST + JWT| Gateway["Backend / API Gateway: Express (:3001)"]
    GitHub["GitHub App Webhooks"] -->|HMAC Signed POST| Gateway

    subgraph Private Network
        Gateway -->|Mongoose| Mongo[("MongoDB")]
        Gateway -->|BullMQ| Redis[("Redis")]
        Redis --> Worker["BullMQ Workers"]
        Gateway -->|Internal HTTP| AI["AI Service: FastAPI (:8000)"]
        Worker -->|Internal HTTP| AI
        AI -->|Qdrant Client| Qdrant[("Qdrant")]
        AI -->|Provider Interface| LLM["Ollama / Groq"]
    end
```

### 5.3 API Gateway Pattern
Notice in the diagram above that **the React frontend never calls `ai-service` (`:8000`), MongoDB, Redis, or Qdrant directly**. Every browser request goes to the Node.js backend (`:3001`), which acts as an **API Gateway** (fronted by Nginx in production).

When a user sends a chat question, the Express gateway:
1. Validates the JWT (`auth` middleware).
2. Verifies the user owns or has access to the requested `repoId` in MongoDB.
3. Saves the user's message in the `messages` collection.
4. Calls `ai-service` (`backend/src/services/ai.service.js`) over the internal network.
5. Saves the AI's cited response back to MongoDB and returns the combined payload to React.

Centralizing entry through one gateway prevents duplicated authentication logic across Node.js and Python and keeps internal ports private.

### 5.4 Event-Driven Processing
Some actions in `Git-Analyzer` are triggered by external events rather than a user clicking a button. When a developer opens or updates a Pull Request on GitHub, GitHub fires an asynchronous HTTP `POST` webhook to `/api/webhooks/github`.

Instead of polling GitHub every 10 seconds ("Are there any new PRs yet?"), our backend reacts instantaneously to events:
1. Verify the `X-Hub-Signature-256` header using the webhook secret.
2. Upsert the PR record in MongoDB (`pull_requests`).
3. Publish a `pr-analysis` event/job to BullMQ (`redis`).
4. Let a worker analyze the diff via FastAPI and save a `reviews` document (and optionally post review comments back to GitHub).

### 5.5 Repository Pattern (Data Access Separation)
In messy beginner Express apps, Mongoose queries like `Repository.findOne({ _id, userId })` are copy-pasted directly inside route handlers, making code hard to test and refactor. In `Git-Analyzer`, data access and external API calls are encapsulated behind **models and service modules**:
- **Routes (`backend/src/routes/`)** only map URL paths + HTTP verbs to middleware and controllers.
- **Controllers (`backend/src/controllers/`)** parse `req.params`/`req.body`, call services, and format HTTP responses (`200`, `201`, `400`).
- **Services (`backend/src/services/`) & Models (`backend/src/models/`)** encapsulate database operations, GitHub Octokit calls (`github.service.js`), queue publishing (`queue.service.js`), and AI calls (`ai.service.js`).

Similarly, in Python, `ai-service/app/services/retrieval.py` encapsulates all Qdrant operations and `llm_provider.py` encapsulates Ollama/Groq differences. If you ever swap Qdrant for another vector store or add OpenAI as a third LLM provider, you update **one service module**, not every API endpoint.

### 5.6 Middleware Pattern
**Middleware** is a pipeline of reusable functions that execute *before* (or *after*) your main route handler. In Express (`backend/src/middleware/`), every incoming request flows through focused layers:

```text
Request
  ├──> Request Logger / CORS / JSON Body Parser
  ├──> JWT Authentication Middleware (attaches req.user)
  ├──> Input Validation Middleware (rejects malformed payloads with 400)
  ├──> Route Controller (runs business logic)
  └──> Centralized Error-Handling Middleware (formats consistent JSON error)
```

FastAPI uses a similar concept via **Dependencies (`Depends(...)`)** and ASGI middleware in `ai-service/app/core/`. Learning this pattern teaches you how to keep cross-cutting concerns (logging, auth, rate limiting, validation, error formatting) completely separate from business logic.

---

## 6. Resources

Use these curated resources whenever you want to go deeper into a specific layer of `Git-Analyzer`.

### 6.1 Official Documentation (Always Your First Stop)
- **React:** [react.dev](https://react.dev/) — Modern hooks-based React guide and interactive tutorials.
- **TypeScript:** [typescriptlang.org/docs](https://www.typescriptlang.org/docs/) — Handbook, narrowing, generics, and React + TS patterns.
- **Tailwind CSS:** [tailwindcss.com/docs](https://tailwindcss.com/docs) — Utility classes, responsive design, and `tailwind.config.ts` theming.
- **TanStack Query:** [tanstack.com/query/latest/docs](https://tanstack.com/query/latest/docs/framework/react/overview) — Caching, query keys, mutations, and polling intervals.
- **Express.js & Mongoose:** [expressjs.com](https://expressjs.com/) and [mongoosejs.com/docs](https://mongoosejs.com/docs/) — Routing, middleware, schemas, and population.
- **GitHub Apps & Octokit:** [docs.github.com/en/apps](https://docs.github.com/en/apps) — Creating GitHub Apps, installation tokens, and webhook signature verification.
- **BullMQ:** [docs.bullmq.io](https://docs.bullmq.io/) — Queues, workers, retries, backoff strategies, and job progress events.
- **FastAPI & Pydantic:** [fastapi.tiangolo.com](https://fastapi.tiangolo.com/) and [docs.pydantic.dev](https://docs.pydantic.dev/) — Async Python endpoints, dependency injection, and schema validation.
- **Qdrant:** [qdrant.tech/documentation](https://qdrant.tech/documentation/) — Collections, cosine distance, payload indexing, and filtered search.
- **LangChain & LangGraph:** [python.langchain.com/docs](https://python.langchain.com/docs/) — Retrievers, prompt templates, and multi-step agent graphs.
- **Ollama & Groq:** [ollama.com](https://ollama.com/) (local models) and [console.groq.com/docs](https://console.groq.com/docs) (hosted fast inference).
- **Docker & Compose:** [docs.docker.com/compose](https://docs.docker.com/compose/) — Multi-container definitions, volumes, and networking.

### 6.2 Recommended Tutorials & Guides
- **Full Stack Open (University of Helsinki):** [fullstackopen.com](https://fullstackopen.com/en/) — Free, industry-grade curriculum covering React, TypeScript, Express, MongoDB, testing, and CI/CD.
- **FastAPI Official Tutorial:** [fastapi.tiangolo.com/tutorial](https://fastapi.tiangolo.com/tutorial/) — One of the clearest framework tutorials ever written.
- **DeepLearning.AI Short Courses:** [deeplearning.ai/short-courses](https://www.deeplearning.ai/short-courses/) — Concise, free courses on Prompt Engineering, Building RAG Systems, and LangChain/LangGraph.
- **Qdrant Vector Search Guide:** [qdrant.tech/articles](https://qdrant.tech/articles/) — Practical guides on embeddings, hybrid search, and chunking strategies.

### 6.3 YouTube Channels
- **Fireship** — Fast, high-signal 100-second explanations of Docker, JWTs, Redis, React Query, and vector databases.
- **Traversy Media / Net Ninja** — Step-by-step full-stack MERN + TypeScript crash courses.
- **Jack Herrington** — Deep dives into TypeScript, React architecture, and TanStack Query patterns.
- **Sam Witteveen / LangChain** — Practical walkthroughs on RAG pipelines, embeddings, Ollama local setups, and LangGraph workflows.
- **ByteByteGo** — Visual system-design explanations for API gateways, message queues, and event-driven architectures.

### 6.4 Books
- ***Designing Data-Intensive Applications*** by Martin Kleppmann — The gold standard for understanding databases, queues, replication, and distributed trade-offs (read selectively as you grow).
- ***Web Development with Node and Express*** by Ethan Brown — Clean foundations for Express middleware, routing, and API design.
- ***AI Engineering*** by Chip Huyen — Modern, practical engineering guide covering foundation models, RAG, prompt engineering, and evaluation.
- ***Clean Code*** by Robert C. Martin (or ***A Philosophy of Software Design*** by John Ousterhout) — How to keep functions small, modular, and readable.

---

## 7. Common Mistakes to Avoid

Every student hits predictable traps when building their first multi-service AI app. Keep this checklist handy while coding.

### 7.1 Hardcoding Secrets
- **The mistake:** Pasting `JWT_SECRET`, `GITHUB_APP_PRIVATE_KEY`, `GROQ_API_KEY`, or MongoDB passwords directly into `.js`, `.py`, or `.ts` files—and pushing them to GitHub. Even if you delete the secret in the next commit, it stays in Git history forever.
- **What to do instead:** Always load secrets from environment variables (`process.env` in Node.js, Pydantic `BaseSettings` in Python), document required keys with placeholder values in `.env.example`, and verify `.env` is listed in `.gitignore` before your very first commit.

```javascript
// BAD: Never commit real secrets
const jwtSecret = "super_secret_key_123";

// GOOD: Load from validated config (backend/src/config/)
const jwtSecret = config.jwt.secret;
if (!jwtSecret) {
  throw new Error("Missing required environment variable: JWT_SECRET");
}
```

### 7.2 Not Validating Input
- **The mistake:** Assuming the React frontend (or a GitHub webhook) will always send well-formed data, e.g., reading `req.body.question.trim()` without checking if `question` exists, is a string, or is 500KB long. Attackers and buggy clients can bypass your React UI and send arbitrary JSON with `curl`.
- **What to do instead:** Validate every external input at the boundary—using validation middleware in Express (`backend/src/middleware/`) and Pydantic models in FastAPI (`ai-service/app/models/`). Also verify GitHub webhook HMAC signatures before trusting any webhook payload.

### 7.3 Ignoring Error Handling
- **The mistake:** Writing `try { ... } catch (err) { console.log(err); }` and leaving the HTTP request hanging forever, or returning raw stack traces (`err.stack`) to the frontend, or letting a BullMQ worker crash silently when Ollama isn't running.
- **What to do instead:**
  - Always forward errors to centralized Express error middleware so clients receive clean JSON (`{ error: { code, message } }`) with proper HTTP status codes (`400`, `401`, `404`, `502`).
  - Handle downstream failures gracefully: if Ollama is unreachable, update the `indexing_jobs` document with `status: "failed"` and a clear `errorMessage` so the user sees actionable feedback in the UI.

### 7.4 Not Testing
- **The mistake:** Relying solely on manual clicking in the browser ("I tested the happy path once, so it works") and skipping unit/integration tests until the end of the semester.
- **What to do instead:** Write small, focused tests as you build each module—especially for pure logic like code chunkers, auth middleware, Pydantic validation, and prompt formatting. Mock external services (GitHub API, Ollama/Groq) so tests run in seconds in CI without network calls.

### 7.5 Over-Engineering Early
- **The mistake:** Trying to add Kubernetes, GraphQL, microservices splitting, multi-agent LangGraph swarms, streaming WebSockets, and custom fine-tuned models before you can even index a single 10-file repository end to end.
- **What to do instead:** Build a **thin vertical slice** first. Get one repository indexed into Qdrant and one question answered via Ollama, then iterate on quality, caching, PR analysis, and advanced LangGraph workflows.

### 7.6 Not Reading Documentation (Both Official Docs and `docs/`)
- **The mistake:** Copying random outdated StackOverflow snippets or guessing API endpoint URLs, Mongoose field names, or Qdrant payload formats instead of checking the docs.
- **What to do instead:** Check this repository's `docs/` folder for exact contracts (collections, endpoints, architecture boundaries) and keep official library docs open in a browser tab. Ten minutes of reading saves two hours of debugging.

### 7.7 Skipping the Planning Phase
- **The mistake:** Jumping straight into `App.tsx` or `main.py` without agreeing on what collections, endpoints, or data shapes the frontend, backend, and AI service share. When React expects `repoId` and Express sends `repository_id`, everything breaks at integration time.
- **What to do instead:** Before coding a new feature, sketch the flow: (1) MongoDB/Qdrant schema changes, (2) backend API request/response contract, (3) AI service internal contract, and (4) frontend UI states (`loading`, `empty`, `error`, `success`).

---

## 8. How to Read This Codebase

Opening a three-service monorepo for the first time can feel overwhelming. Follow this top-down reading path so you understand **why** the pieces exist before diving into individual lines of code.

```mermaid
flowchart TD
    R1["1. docs/16-LEARNING-GUIDE.md & AGENTS.md<br/>(Orientation & project rules)"] --> R2["2. docs/02-SYSTEM-ARCHITECTURE.md<br/>(Three services, data stores, boundaries)"]
    R2 --> R3["3. docs/04-BACKEND-ARCHITECTURE.md<br/>(API contracts, controllers, services)"]
    R3 --> R4["4. frontend/src/pages/<br/>(User journeys: public vs. app routes)"]
    R4 --> R5["5. backend/src/routes/<br/>(HTTP entry points & middleware wiring)"]
    R5 --> R6["6. ai-service/app/services/<br/>(Chunking, embeddings, Qdrant, RAG, PR analysis)"]
```

### Step-by-Step Reading Guide

1. **Start with this doc (`docs/16-LEARNING-GUIDE.md`) and `AGENTS.md`**
   - **Goal:** Understand the learning goals, terminology, repo conventions, and architectural guardrails.
   - **Ask yourself:** *What are the three runtime services, and what problem does each one solve?*

2. **Read `02-SYSTEM-ARCHITECTURE.md` for the big picture**
   - **Goal:** Map how data flows from the browser (`:5173`/`:80`) to Express (`:3001`), MongoDB, Redis/BullMQ, FastAPI (`:8000`), Qdrant (`code_embeddings`), and Ollama/Groq.
   - **Pay special attention to:** The 7 MongoDB collections (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) and the trust boundary between Node.js and Python.

3. **Read `04-BACKEND-ARCHITECTURE.md` for API contracts**
   - **Goal:** See the exact HTTP endpoints, request/response JSON shapes, authentication expectations, and error formats between the frontend, backend, and AI service.
   - **Also cross-check:** `00-PROJECT-OVERVIEW.md` and `01-PRODUCT-REQUIREMENTS.md` if you want product context behind each endpoint.

4. **Browse `frontend/src/pages/` for user experience**
   - **Goal:** See the application through the user's eyes before reading backend plumbing.
   - **Where to look:**
     - `frontend/src/pages/public/` — Landing, features, about, and authentication pages.
     - `frontend/src/pages/app/` — Authenticated workspace: dashboard, connected repositories, codebase Q&A chat, and pull request reviews.
   - **Follow the trail:** From a page, click into the hooks in `frontend/src/hooks/` and API client functions in `frontend/src/services/` to see which backend endpoints it triggers.

5. **Browse `backend/src/routes/` for API structure**
   - **Goal:** Trace every frontend API call and GitHub webhook (`POST /api/webhooks/github`) to its handler.
   - **Follow the trail:** `routes/` → `middleware/` (auth & validation) → `controllers/` → `services/` (`github.service.js`, `queue.service.js`, `ai.service.js`) → `models/` and `workers/`.

6. **Read `ai-service/app/services/` for AI logic**
   - **Goal:** Understand the core AI engineering pipeline inside Python:
     - `embeddings.py` — Turning code chunks and user questions into 384-dim vectors.
     - `retrieval.py` — Storing and searching filtered vectors in Qdrant's `code_embeddings` collection.
     - `llm_provider.py` — Swapping between local Ollama and hosted Groq cleanly.
     - `rag_pipeline.py` — Combining retrieval + prompt templates (`ai-service/app/prompts/`) + LLM generation.
     - `pr_analyzer.py` — Analyzing PR diffs with surrounding repository context.

---

### Quick Tip for Exploring Any Feature End-to-End
Pick one user action—for example, **"Ask a question in codebase chat"** or **"Open a Pull Request on GitHub"**—and trace it through every directory in order:

`frontend/src/pages/app/` → `frontend/src/services/` → `backend/src/routes/` → `backend/src/controllers/` → `backend/src/services/ai.service.js` → `ai-service/app/api/` → `ai-service/app/services/rag_pipeline.py` → `Qdrant` + `Ollama/Groq`.

Once you can trace a single request across all three services without losing track of the data shape, you understand the entire architecture of `Git-Analyzer`.
