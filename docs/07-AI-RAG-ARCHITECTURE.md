# 07 — AI & RAG Architecture

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Service:** Python + FastAPI AI Service (`ai-service/`)  
> **Audience:** Student developers and engineers learning full-stack AI systems, as well as AI agents working on this codebase  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `01-PRODUCT-REQUIREMENTS.md`, `02-SYSTEM-ARCHITECTURE.md`, `08-PULL-REQUEST-ANALYSIS.md`

---

## 1. AI Service Overview

The **AI Service** (`ai-service/`) is a dedicated Python + FastAPI microservice running on **port `8000`**. While the React frontend handles presentation and the Node.js/Express backend owns user authentication, MongoDB persistence, GitHub webhooks, and BullMQ job orchestration, the Python service encapsulates all machine learning, vector search, and Large Language Model (LLM) workflows.

Separating AI workloads into Python gives the platform direct access to the Python AI/ML ecosystem (`sentence-transformers`, `tree-sitter`, `langchain`, `langgraph`, `qdrant-client`, `pydantic`) while keeping the Node.js API server lightweight and responsive.

### Core Responsibilities

1. **Repository Ingestion & Code-Aware Chunking:** Connects to GitHub using a short-lived installation token provided by the backend, filters source files, parses code into semantic boundaries (functions, classes, methods), and falls back to token-window chunking when needed.
2. **Embedding Generation:** Converts source code chunks and natural-language queries into dense vector representations using a local embedding model (`all-MiniLM-L6-v2`, 384 dimensions by default) via an abstract embedding interface.
3. **Vector Storage & Retrieval:** Manages the `code_embeddings` collection in **Qdrant** over gRPC/HTTP, including scoped deletions before re-indexing, batch upserts, and metadata-filtered similarity search.
4. **Context Construction & Prompt Engineering:** Ranks, deduplicates, and packs retrieved code snippets into a token-budgeted context window paired with strict grounding instructions so the LLM cites real files and line numbers.
5. **Pluggable LLM Inference:** Abstracts chat completions and streaming behind a unified `LLMProvider` interface supporting **Ollama** (local, free, primary) and **Groq** (optional hosted inference) via environment configuration.
6. **Pull Request Analysis:** Combines unified PR diffs with retrieved repository context from Qdrant to detect bugs, security issues, and regressions, returning validated JSON review findings.

### Architectural Boundaries

- **Stateless with respect to application data:** The AI service does **not** connect to MongoDB or Redis directly. All persistent state (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`) is owned by the Node.js backend (see `02-SYSTEM-ARCHITECTURE.md`).
- **Internal network trust:** It does not verify user JWTs. It sits on an internal Docker network (`http://ai-service:8000`) reachable only by the Node.js API server and BullMQ workers.

### Directory Structure (`ai-service/`)

```text
ai-service/
├── app/
│   ├── api/                        # FastAPI route handlers (HTTP layer)
│   │   ├── __init__.py
│   │   ├── health.py               # GET /api/v1/health
│   │   ├── index.py                # POST /api/v1/index
│   │   ├── query.py                # POST /api/v1/query
│   │   └── pr_review.py            # POST /api/v1/analyze-pr
│   ├── core/                       # App configuration, logging, dependency injection
│   │   ├── __init__.py
│   │   ├── config.py               # Pydantic BaseSettings (.env loading)
│   │   ├── dependencies.py         # Singletons for embedder, Qdrant, LLM provider
│   │   └── exceptions.py           # Typed domain exceptions & HTTP error handlers
│   ├── models/                     # Pydantic request, response, and domain schemas
│   │   ├── __init__.py
│   │   ├── chunk.py                # CodeChunk, ChunkMetadata
│   │   ├── index.py                # IndexRequest, IndexResponse, IndexProgress
│   │   ├── query.py                # QueryRequest, QueryResponse, Citation
│   │   └── pr.py                   # AnalyzePRRequest, AnalyzePRResponse, PRFinding
│   ├── prompts/                    # Versioned system & user prompt templates
│   │   ├── __init__.py
│   │   ├── qa_prompts.py           # Grounded Code Q&A system and user templates
│   │   └── pr_prompts.py           # PR diff review prompts and JSON schema instructions
│   ├── services/                   # Core business logic
│   │   ├── __init__.py
│   │   ├── github_fetcher.py       # GitHub tree/blob fetching, .gitignore & rate limits
│   │   ├── chunker.py              # AST (tree-sitter) / regex / sliding-window chunker
│   │   ├── embeddings.py           # EmbeddingProvider abstraction & SentenceTransformer
│   │   ├── retrieval.py            # Qdrant upsert, delete, and similarity search
│   │   ├── llm_provider.py         # LLMProvider ABC, OllamaProvider, GroqProvider
│   │   ├── rag_pipeline.py         # End-to-end RAG query & context construction
│   │   └── pr_analyzer.py          # PR diff parsing, context lookup, review generation
│   └── main.py                     # FastAPI app entrypoint, lifespan hooks, routers
├── tests/                          # Pytest unit & integration tests
├── requirements.txt                # Pinned Python dependencies
├── .env.example                    # Environment variable template
└── Dockerfile                      # Multi-stage Python 3.11 container definition
```

---

## 2. Repository Ingestion Pipeline

Repository ingestion transforms a remote GitHub repository into searchable vector embeddings stored in Qdrant. Because indexing hundreds of files can take anywhere from several seconds to a few minutes, the Node.js backend enqueues indexing requests in **Redis via BullMQ**, and a worker invokes the AI service's `POST /api/v1/index` endpoint.

### End-to-End Ingestion Flowchart

```mermaid
flowchart TD
    A["1. Backend Worker sends POST /api/v1/index<br/>(repoId, owner/repo, branch, GitHub token)"] --> B["2. Fetch recursive Git tree from GitHub API<br/>(GET /repos/owner/repo/git/trees/branch?recursive=1)"]
    B --> C["3. Filter file paths<br/>(Allowlisted extensions, .gitignore, exclude build/vendor/lock, <= 100KB)"]
    C --> D["4. Batch-fetch file contents from GitHub<br/>(Bounded concurrency + rate-limit header checks)"]
    D --> E{"5. Parse & Chunk each file"}
    E -->|"Supported language & valid syntax"| F["Code-aware AST / Regex chunking<br/>(functions, classes, methods)"]
    E -->|"Markdown, YAML, JSON, or parse error"| G["Sliding-window fallback<br/>(512 tokens, 50-token overlap)"]
    F --> H["Attach chunk metadata<br/>(filePath, startLine, endLine, language, chunkType)"]
    G --> H
    H --> I["6. Generate 384-dim embeddings<br/>(all-MiniLM-L6-v2 in batches of 32)"]
    I --> J["7. Delete existing vectors for repositoryId<br/>and upsert new points into Qdrant (code_embeddings)"]
    J --> K["8. Report progress & completion<br/>(Callback webhook or status polling to Backend)"]
```

### Step-by-Step Breakdown

#### Step 1: Ingestion Request from Backend
The BullMQ worker sends `POST /api/v1/index` containing repository identifiers, the target branch/commit, a short-lived GitHub App installation access token (generated via Octokit in the backend), and a `jobId` / `callbackUrl` for progress updates.

#### Step 2: File Tree Retrieval from GitHub API
Instead of running `git clone` onto ephemeral container disks for every job, the AI service fetches the repository tree in a single API call:

- **Endpoint:** `GET https://api.github.com/repos/{owner}/{repo}/git/trees/{branch}?recursive=1`
- **Headers:** `Authorization: Bearer {github_token}`, `Accept: application/vnd.github+json`
- **Why the Git Trees API?** It returns every file path, Git blob SHA, object type (`blob` vs `tree`), and byte size (`size`) in one payload, allowing size and path filtering *before* downloading a single file's content.
- **Note on large trees:** If GitHub returns `"truncated": true` (trees exceeding ~100,000 entries or 7 MB), the fetcher falls back to recursive per-directory tree traversal.

#### Step 3: File Filtering
Before fetching file bodies, the pipeline filters the tree to remove noise, generated artifacts, binaries, and oversized files:

- **Included Extensions:**
  - **Languages:** `.py`, `.js`, `.ts`, `.tsx`, `.jsx`, `.java`, `.go`, `.rs`, `.cpp`, `.c`, `.h`, `.rb`, `.php`, `.cs`, `.swift`, `.kt`, `.scala`
  - **Docs & Config:** `.md`, `.yml`, `.yaml`, `.json` (config files only, excluding huge data dumps), `.toml`, `.sql`
- **Excluded Paths & Patterns:**
  - Directories: `node_modules/`, `.git/`, `dist/`, `build/`, `vendor/`, `__pycache__/`, `.next/`, `.venv/`, `coverage/`
  - File patterns: `*.min.js`, `*.min.css`, `*.lock`, `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `poetry.lock`, `*.map`
  - Binary files (images, PDFs, compiled `.so`/`.dll`/`.exe`, archives, fonts)
  - Files exceeding **100 KB** (`size > 102400` bytes) to prevent generated fixtures or minified bundles from polluting the index.
- **`.gitignore` Awareness:**
  - If the tree contains `.gitignore` files (root or nested), the AI service fetches them first and compiles their rules using Python's `pathspec` (`GitWildMatchPattern`) so project-specific ignored folders (e.g., `generated/`, `tmp/`, `.cache/`) are skipped automatically.

#### Step 4: Batch File Content Retrieval
Filtered blob entries are downloaded asynchronously using `httpx.AsyncClient`:

- **Concurrency Control:** An `asyncio.Semaphore(10)` limits concurrent requests to avoid triggering GitHub secondary rate limits.
- **Git Blobs API:** Fetches `GET /repos/{owner}/{repo}/git/blobs/{file_sha}` (base64-decoded in memory) or raw content via `Accept: application/vnd.github.raw+json`.
- **Rate-Limit Protection:** After every response, the fetcher inspects `X-RateLimit-Remaining` and `X-RateLimit-Reset`. If remaining quota drops below a safety threshold (e.g., `< 50`), it pauses gracefully or surfaces a retryable rate-limit error to BullMQ.
- **Binary Safety Check:** Even if a file passes extension filtering, the decoder checks for null bytes (`b"\x00"`) in the first 1024 bytes and safely skips non-UTF-8 binary blobs.

#### Step 5: Code-Aware Chunking
Fixed-character splitting cuts right through the middle of functions and separates docstrings from their implementations. Instead, `app/services/chunker.py` uses **structure-aware chunking**:

1. **Primary Strategy — AST / Structural Parsing:**
   - Uses `tree-sitter` (with language grammars for Python, JavaScript, TypeScript, Go, Java, Rust, etc.) or lightweight regex block extractors as an MVP baseline where grammars are unavailable.
   - Extracts top-level semantic nodes: `function_definition`, `class_definition`, `method_definition`, `interface_declaration`, `struct_item`, and module-level exports/imports.
   - If a class is small enough (`<= 512` tokens), it can be stored as a single chunk; if a class exceeds the limit, each method is emitted as its own chunk with a compact class header/signature prepended for context.
2. **Fallback Strategy — Sliding Window:**
   - Used for Markdown, YAML, JSON, SQL, or source files with syntax errors that fail AST parsing.
   - Splits by **512 tokens** with a **50-token overlap** between consecutive windows so statements spanning chunk boundaries remain searchable.
3. **Chunk Metadata Schema:**
   Every produced chunk retains:
   - `filePath`: relative path in the repository (e.g., `"backend/src/middleware/auth.js"`)
   - `startLine`: 1-based starting line number
   - `endLine`: 1-based ending line number
   - `language`: normalized language identifier (e.g., `"javascript"`, `"python"`, `"typescript"`)
   - `chunkType`: `"function"`, `"class"`, `"method"`, `"module_block"`, or `"sliding_window"`
   - `symbolName`: extracted identifier when available (e.g., `"authenticateJWT"`), or `null` for generic blocks

```python
# Simplified example from app/services/chunker.py
from dataclasses import dataclass
from typing import Literal

ChunkType = Literal["function", "class", "method", "module_block", "sliding_window"]

@dataclass
class CodeChunk:
    content: str
    file_path: str
    start_line: int
    end_line: int
    language: str
    chunk_type: ChunkType
    symbol_name: str | None = None
    token_count: int = 0
```

#### Step 6: Embedding Generation
- **Default Model:** `sentence-transformers/all-MiniLM-L6-v2` running locally on CPU/GPU inside `ai-service`.
- **Vector Properties:** `384` dimensions, L2-normalized vectors, cosine distance metric.
- **Batch Processing:** Chunks are encoded in batches of **32** (`batch_size=32`) to balance throughput and container RAM usage.
- **Chunk Text Prefixing:** Before embedding, each chunk is prefixed with lightweight structural context (`"File: {file_path} | Symbol: {symbol_name}\n{content}"`) so queries mentioning file names or concepts match more accurately, while the clean `content` is stored in the Qdrant payload.
- **Future Upgrade Path:** Swap in code-specialized models such as **CodeBERT** (`microsoft/codebert-base`) or **Nomic** (`nomic-embed-code` / `nomic-embed-text`) via the embedding abstraction (see Section 7).

#### Step 7: Vector Storage in Qdrant
All vectors are stored in a single Qdrant collection named **`code_embeddings`**.

- **Collection Configuration:**
  - Vector size: `384` (matches `all-MiniLM-L6-v2`)
  - Distance metric: `Cosine`
  - Payload index: keyword index on `repositoryId` and `language` for fast tenant/repo filtering.
- **Re-indexing Strategy (MVP):** Before upserting new vectors for a repository, the AI service deletes all existing points where `repositoryId == <repo_id>` (`client.delete(collection_name="code_embeddings", points_selector=Filter(...))`). This prevents stale chunks from deleted or renamed files from appearing in future answers. *(Incremental diff-based re-indexing by commit SHA is a planned optimization.)*
- **Deterministic Point IDs:** Each point uses a UUID derived from `{repositoryId}:{filePath}:{startLine}:{endLine}` so repeated upserts are idempotent.

**Example Qdrant Point in `code_embeddings`:**

```json
{
  "id": "c7a9d412-5e31-4b88-9f12-018b3f4e2a90",
  "vector": [0.0184, -0.0521, 0.0319, "... 384 floats total ..."],
  "payload": {
    "repositoryId": "674a1d108e12ab0012c34001",
    "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
    "filePath": "backend/src/middleware/auth.js",
    "startLine": 15,
    "endLine": 38,
    "language": "javascript",
    "chunkType": "function",
    "symbolName": "verifyAccessToken",
    "content": "export function verifyAccessToken(req, res, next) {\n  const header = req.headers.authorization;\n  ...\n}"
  }
}
```

#### Step 8: Progress Tracking
To keep the React UI's progress bar accurate while indexing runs asynchronously:

- **Callback Mode (Push):** If `callbackUrl` is provided in `POST /api/v1/index`, the AI service sends periodic `POST` updates at key milestones:
  - `10%` — Fetching repository tree
  - `35%` — Downloading filtered source files (`filesProcessed / totalFiles`)
  - `60%` — Chunking source code
  - `85%` — Generating embeddings & upserting to Qdrant
  - `100%` — Completed (or `failed` with error details)
- **Polling Mode (Pull):** The AI service also tracks in-memory/Redis job progress keyed by `jobId`, allowing the BullMQ worker to poll `GET /api/v1/index/{jobId}/status` if callbacks are disabled.

---

## 3. RAG Query Pipeline

When a developer asks a question in the codebase chat UI, the request executes synchronously through the RAG pipeline so the user receives a grounded answer with verifiable source citations.

### RAG Query Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend (:5173/:80)
    participant BE as Node.js Backend (:3001)
    participant DB as MongoDB
    participant AI as FastAPI AI Service (:8000)
    participant EMB as Embedding Model (all-MiniLM-L6-v2)
    participant QD as Qdrant (code_embeddings)
    participant LLM as LLM Provider (Ollama / Groq)

    User->>FE: Types question ("How does JWT auth middleware work?")
    FE->>BE: POST /api/conversations/:id/messages (JWT)
    BE->>DB: Validate repo access, load chat history, save user message
    BE->>AI: POST /api/v1/query { repositoryId, question, history, repoMetadata }

    AI->>EMB: Embed user question using all-MiniLM-L6-v2
    EMB-->>AI: 384-dim query vector

    AI->>QD: Similarity search (collection: code_embeddings, filter: repositoryId, top_k=10)
    QD-->>AI: Top 10 chunks with payloads & cosine scores

    AI->>AI: Rank, deduplicate overlaps & build context (max 4000 tokens)
    AI->>AI: Assemble System Prompt + Repo Metadata + Context + History + Question
    AI->>LLM: generate(prompt, system_prompt)
    LLM-->>AI: Grounded answer referencing files & line numbers

    AI->>AI: Extract & validate citations against retrieved chunks
    AI-->>BE: 200 OK { answer, citations[], confidence, model }

    BE->>DB: Save assistant message + citations in MongoDB
    BE-->>FE: 201 Created { message }
    FE-->>User: Render formatted answer with clickable file/line citations
```

### Detailed Pipeline Stages

1. **Query Embedding:** The incoming `question` string is embedded using the **exact same model** (`all-MiniLM-L6-v2`) used during repository ingestion. Using a different embedding model at query time would place queries and code chunks in incompatible vector spaces.
2. **Filtered Qdrant Search:** `retrieval.py` executes a cosine similarity search against `code_embeddings` with `limit=10` (`top_k=10`) and a mandatory payload filter `FieldCondition(key="repositoryId", match=MatchValue(value=repository_id))`. This guarantees strict repository isolation even though all repositories share one Qdrant collection.
3. **Context Window Construction:** Retrieved chunks are ranked, deduplicated, formatted with file paths and line numbers, and packed into a maximum **4,000-token** context budget (detailed in Section 4).
4. **LLM Inference:** The assembled prompt is sent to the active `LLMProvider` (defaulting to `OllamaProvider` running `llama3.2`).
5. **Citation Verification & Response:** The AI service matches referenced files/snippets back to the retrieved chunk metadata, assigns a `confidence` level (`"high"`, `"medium"`, or `"low"` based on retrieval scores and whether context was sufficient), and returns a clean JSON response to the Node.js backend.

---

## 4. Context Construction

Retrieved vector results cannot simply be concatenated blindly into an LLM prompt. Naive concatenation wastes tokens on duplicate overlapping chunks, overflows smaller local model context windows (such as 8k-token local models), and omits the file/line metadata the LLM needs for citations.

### Context Assembly Rules

1. **Score Ranking & Minimum Threshold:**
   - Sort all `top_k=10` Qdrant hits in descending order of cosine similarity score.
   - Drop noise hits below a configurable floor (e.g., `score < 0.20`). If zero chunks remain above threshold, the pipeline short-circuits or flags low confidence so the LLM honestly states it lacks context.
2. **Overlap Deduplication:**
   - Sliding-window fallbacks (50-token overlap) or nested AST chunks (e.g., a class chunk and a method chunk inside the same class) can return overlapping line ranges from the same `filePath`.
   - Before formatting, chunks sharing the same `filePath` are checked for line overlap (`chunkA.startLine <= chunkB.endLine and chunkB.startLine <= chunkA.endLine`). If two chunks overlap by more than 50%, only the higher-scoring chunk (or a merged span) is kept.
3. **Standard Context Chunk Format:**
   Every included chunk is rendered in a uniform, human- and LLM-readable block:

   ```text
   File: {path} (lines {start}-{end})
   ```{lang}
   {code}
   ```
   ```

   **Concrete Example:**

   ```text
   File: backend/src/middleware/auth.js (lines 15-32)
   ```javascript
   export function authenticateJWT(req, res, next) {
     const authHeader = req.headers.authorization;
     if (!authHeader?.startsWith('Bearer ')) {
       return res.status(401).json({ error: 'Missing bearer token' });
     }
     const token = authHeader.split(' ')[1];
     req.user = jwt.verify(token, process.env.JWT_SECRET);
     next();
   }
   ```
   ```

4. **Token Budget Enforcement (Max 4,000 Tokens):**
   - Total code context is capped at **`MAX_CONTEXT_TOKENS = 4000`**.
   - This leaves ample room inside an 8,192-token local LLM window for the system prompt (~450 tokens), repository metadata (~100 tokens), recent conversation history (~1,000 tokens), the user question (~150 tokens), and the generated answer (~2,000+ tokens).
   - Chunks are added greedily in descending score order; if adding the next chunk would exceed 4,000 tokens, it is skipped (or truncated only if zero chunks have been added yet).
5. **Repository Metadata Injection:**
   - Prepending high-level repository metadata (`name`, `primaryLanguage`, `description`, `defaultBranch`) helps the LLM orient itself when answering architectural questions (e.g., knowing whether `src/index.ts` belongs to an Express API or a React SPA).

### Context Builder Implementation Sketch

```python
# app/services/rag_pipeline.py
def format_chunk(chunk: RetrievedChunk) -> str:
    return (
        f"File: {chunk.file_path} (lines {chunk.start_line}-{chunk.end_line})\n"
        f"```{chunk.language}\n"
        f"{chunk.content.rstrip()}\n"
        f"```"
    )

def deduplicate_overlapping_chunks(chunks: list[RetrievedChunk]) -> list[RetrievedChunk]:
    kept: list[RetrievedChunk] = []
    for candidate in chunks:
        overlaps = any(
            existing.file_path == candidate.file_path
            and not (candidate.end_line < existing.start_line or candidate.start_line > existing.end_line)
            for existing in kept
        )
        if not overlaps:
            kept.append(candidate)
    return kept

def build_context(
    chunks: list[RetrievedChunk],
    repo_meta: RepoMetadata,
    max_tokens: int = 4000,
) -> tuple[str, list[RetrievedChunk]]:
    ranked = sorted(chunks, key=lambda c: c.score, reverse=True)
    unique_chunks = deduplicate_overlapping_chunks(ranked)

    header = (
        f"Repository: {repo_meta.full_name}\n"
        f"Primary Language: {repo_meta.language or 'Unknown'}\n"
        f"Description: {repo_meta.description or 'N/A'}\n"
        f"---\n"
    )
    used_tokens = estimate_tokens(header)
    sections = [header]
    selected_chunks: list[RetrievedChunk] = []

    for chunk in unique_chunks:
        block = format_chunk(chunk)
        block_tokens = estimate_tokens(block)
        if used_tokens + block_tokens > max_tokens:
            continue
        sections.append(block)
        selected_chunks.append(chunk)
        used_tokens += block_tokens

    return "\n\n".join(sections), selected_chunks
```

---

## 5. Prompt Engineering

LLMs naturally tend to fill gaps with plausible-sounding code or generic framework advice. For a developer assistant, hallucinated file paths or invented function names destroy trust. Prompt engineering in `app/prompts/qa_prompts.py` enforces strict **retrieval grounding**.

### System Prompt for Code Q&A

```text
You are an expert AI software engineering assistant analyzing a specific GitHub repository.
Your job is to answer the developer's question accurately, clearly, and concisely.

STRICT GROUNDING RULES:
1. Answer based ONLY on the provided repository metadata and code context blocks below. Do NOT rely on outside assumptions about how this project might be implemented.
2. Always reference specific file paths and exact line numbers from the context (for example: `backend/src/middleware/auth.js` lines 15-32).
3. Whenever you show code, use fenced markdown code blocks with the appropriate language tag (e.g., ```javascript or ```python).
4. If the provided code context does not contain enough information to answer the question, explicitly state: "I don't have enough context from the indexed repository files to answer that completely." Then describe what specific files or symbols would be needed.
5. Clearly distinguish between confirmed facts directly observed in the code and any careful inferences you make (prefix inferences with "Based on the observed code, it appears..." or "Inferred:").
6. NEVER fabricate file paths, line numbers, function names, configuration keys, or code snippets that do not appear in the provided context.
7. Explain the code clearly for a developer learning the codebase: trace execution flow step-by-step, explain why key checks or patterns exist, and keep explanations practical.
```

### User Prompt Template

```text
### Repository Context
{formatted_context}

### Recent Conversation History
{formatted_history}

### Developer Question
{question}

Provide a clear explanation grounded strictly in the code blocks above, citing exact file paths and line ranges.
```

### Structured Response Format

The `POST /api/v1/query` endpoint returns a standardized JSON payload consumed by the Node.js backend (which persists it to the MongoDB `messages` collection) and rendered by the React chat UI:

```json
{
  "answer": "The authentication middleware in `backend/src/middleware/auth.js` (lines 15-32) extracts the JWT from the `Authorization: Bearer <token>` header, verifies its signature using `JWT_SECRET`, and attaches the decoded user payload to `req.user` before calling `next()`.\n\n```javascript\nexport function authenticateJWT(req, res, next) {\n  const authHeader = req.headers.authorization;\n  if (!authHeader?.startsWith('Bearer ')) {\n    return res.status(401).json({ error: 'Missing bearer token' });\n  }\n  const token = authHeader.split(' ')[1];\n  req.user = jwt.verify(token, process.env.JWT_SECRET);\n  next();\n}\n```",
  "citations": [
    {
      "filePath": "src/middleware/auth.js",
      "startLine": 15,
      "endLine": 32,
      "snippet": "export function authenticateJWT(req, res, next) {\n  const authHeader = req.headers.authorization;..."
    }
  ],
  "confidence": "high",
  "model": "llama3.2"
}
```

### How Citations & Confidence Are Computed

Rather than trusting the LLM to emit flawless JSON citations on every local model run:

1. **Citation Grounding:** The RAG pipeline records the exact `selected_chunks` passed into the prompt. After the LLM generates its answer, a post-processor checks which retrieved `filePath` values (or line ranges) are referenced in the answer, or attaches the top contributing retrieved chunks as `citations` with their verified `filePath`, `startLine`, `endLine`, and truncated `snippet`.
2. **Confidence Heuristic:**
   - `"high"`: Top retrieval score `>= 0.65`, at least 2 relevant chunks included, and the answer does not trigger the insufficient-context phrase.
   - `"medium"`: Top retrieval score between `0.40` and `0.65`, or only 1 matching chunk.
   - `"low"`: Top retrieval score `< 0.40`, zero chunks retrieved, or the LLM indicates insufficient context.

---

## 6. LLM Provider Abstraction

To support a **free-tier-first** local workflow with Ollama while allowing fast hosted inference on Groq (or future providers like OpenAI/Anthropic) without rewriting RAG or PR logic, all model calls flow through `app/services/llm_provider.py`.

### Interface & Provider Design

```python
# app/services/llm_provider.py
from abc import ABC, abstractmethod
from typing import AsyncIterator
import httpx


class LLMProvider(ABC):
    """Abstract base class for all LLM inference backends."""

    @abstractmethod
    async def generate(self, prompt: str, system_prompt: str, **kwargs) -> str:
        """Generate a complete response string for the given prompt."""
        ...

    @abstractmethod
    async def stream(self, prompt: str, system_prompt: str, **kwargs) -> AsyncIterator[str]:
        """Yield response text chunks asynchronously as tokens are generated."""
        ...


class OllamaProvider(LLMProvider):
    """Local LLM inference via Ollama REST API (/api/chat)."""

    def __init__(self, base_url: str, model: str = "llama3.2", timeout: float = 120.0):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    async def generate(self, prompt: str, system_prompt: str, **kwargs) -> str:
        payload = {
            "model": kwargs.get("model", self.model),
            "stream": False,
            "options": {
                "temperature": kwargs.get("temperature", 0.2),
                "num_ctx": kwargs.get("num_ctx", 8192),
            },
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(f"{self.base_url}/api/chat", json=payload)
            response.raise_for_status()
            return response.json()["message"]["content"]

    async def stream(self, prompt: str, system_prompt: str, **kwargs) -> AsyncIterator[str]:
        import json

        payload = {
            "model": kwargs.get("model", self.model),
            "stream": True,
            "options": {"temperature": kwargs.get("temperature", 0.2)},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            async with client.stream("POST", f"{self.base_url}/api/chat", json=payload) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line:
                        continue
                    data = json.loads(line)
                    content = data.get("message", {}).get("content", "")
                    if content:
                        yield content


class GroqProvider(LLMProvider):
    """Hosted fast inference via Groq's OpenAI-compatible Chat Completions API."""

    BASE_URL = "https://api.groq.com/openai/v1/chat/completions"

    def __init__(
        self,
        api_key: str,
        model: str = "llama-3.1-70b-versatile",
        timeout: float = 60.0,
    ):
        self.api_key = api_key
        self.model = model
        self.timeout = timeout

    async def generate(self, prompt: str, system_prompt: str, **kwargs) -> str:
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": kwargs.get("model", self.model),
            "temperature": kwargs.get("temperature", 0.2),
            "max_tokens": kwargs.get("max_tokens", 2048),
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(self.BASE_URL, headers=headers, json=payload)
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"]

    async def stream(self, prompt: str, system_prompt: str, **kwargs) -> AsyncIterator[str]:
        import json

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": kwargs.get("model", self.model),
            "temperature": kwargs.get("temperature", 0.2),
            "stream": True,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            async with client.stream("POST", self.BASE_URL, headers=headers, json=payload) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line.startswith("data: "):
                        continue
                    raw = line.removeprefix("data: ").strip()
                    if raw == "[DONE]":
                        break
                    delta = json.loads(raw)["choices"][0]["delta"].get("content", "")
                    if delta:
                        yield delta
```

### Configuration & Defaults

The active provider is selected at startup via `app/core/config.py` using environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `LLM_PROVIDER` | `ollama` | Active provider (`ollama` or `groq`). |
| `LLM_MODEL` | `llama3.2` (Ollama) / `llama-3.1-70b-versatile` (Groq) | Model identifier passed to the selected provider. |
| `OLLAMA_BASE_URL` | `http://ollama:11434` (Docker) / `http://localhost:11434` (local) | Base URL of the Ollama server. |
| `GROQ_API_KEY` | `""` | Required only when `LLM_PROVIDER=groq`. |
| `LLM_TIMEOUT_SECONDS` | `120` | HTTP request timeout for inference calls. |

---

## 7. Embedding Model Abstraction

Just like LLM inference, vector embedding generation is hidden behind an abstract interface in `app/services/embeddings.py` so the system starts free and local, while remaining open to higher-accuracy code embedding models later.

### Embedding Provider Design

```python
# app/services/embeddings.py
from abc import ABC, abstractmethod
from sentence_transformers import SentenceTransformer


class EmbeddingProvider(ABC):
    """Abstract interface for text/code embedding generators."""

    @property
    @abstractmethod
    def dimension(self) -> int:
        """Vector dimensionality produced by this model."""
        ...

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Human-readable identifier of the loaded embedding model."""
        ...

    @abstractmethod
    def embed_documents(self, texts: list[str], batch_size: int = 32) -> list[list[float]]:
        """Embed a batch of code/document chunks."""
        ...

    @abstractmethod
    def embed_query(self, text: str) -> list[float]:
        """Embed a single search query."""
        ...


class SentenceTransformerProvider(EmbeddingProvider):
    """Local, zero-cost embedding provider using sentence-transformers."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2", device: str = "cpu"):
        self._model_name = model_name
        self._model = SentenceTransformer(model_name, device=device)
        self._dimension = self._model.get_sentence_embedding_dimension()

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def model_name(self) -> str:
        return self._model_name

    def embed_documents(self, texts: list[str], batch_size: int = 32) -> list[list[float]]:
        if not texts:
            return []
        vectors = self._model.encode(
            texts,
            batch_size=batch_size,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return vectors.tolist()

    def embed_query(self, text: str) -> list[float]:
        vector = self._model.encode(
            text,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        return vector.tolist()
```

### Supported & Planned Embedding Models

| Model | Provider Class | Vector Dim | Cost | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`all-MiniLM-L6-v2` (MVP Default)** | `SentenceTransformerProvider` | `384` | Free (Local) | Fast (~80MB download), low RAM footprint, strong baseline for mixed English + code. |
| **CodeBERT (`microsoft/codebert-base`)** | `SentenceTransformerProvider` / HF | `768` | Free (Local) | Pre-trained on CodeSearchNet across 6 languages; stronger on code syntax patterns. |
| **Nomic (`nomic-embed-text` / `nomic-embed-code`)** | `NomicEmbeddingProvider` (Future) | `768` | Free (Ollama/Local) or API | Long context window (8192 tokens) ideal for large functions and classes. |
| **OpenAI (`text-embedding-ada-002` / `3-small`)** | `OpenAIEmbeddingProvider` (Future) | `1536` | Paid API | High retrieval quality when hosted API keys are permitted. |

> [!WARNING]
> **Vector Dimension Coupling:** Qdrant collections require a fixed vector dimension at creation time (`384` for `all-MiniLM-L6-v2`). Switching `EMBEDDING_MODEL` to a 768-dim or 1536-dim model requires recreating the `code_embeddings` collection and re-indexing all repositories.

---

## 8. PR Analysis Pipeline

Automated Pull Request analysis goes beyond reading a raw git diff in isolation: by querying Qdrant for the surrounding repository context, the AI service understands *callers, interfaces, and existing conventions* affected by the change. *(For full severity rubrics, GitHub inline comment posting, and MongoDB `reviews` schemas, see `08-PULL-REQUEST-ANALYSIS.md`.)*

### PR Analysis Flow

```mermaid
flowchart LR
    A["Receive PR Payload<br/>(POST /api/v1/analyze-pr)"] --> B["Parse Unified Diff<br/>(Extract changed files, hunks, symbols)"]
    B --> C["For each changed file:<br/>Query Qdrant for related repo context"]
    C --> D["Build PR Review Prompt<br/>(PR metadata + diff hunks + Qdrant context)"]
    D --> E["LLM Inference<br/>(Structured JSON findings + summary)"]
    E --> F["Validate & Normalize Findings<br/>(Pydantic schema + line bounds check)"]
    F --> G["Return Review Payload to Backend Worker"]
```

### Pipeline Stages

1. **Receive Diff Data:** The BullMQ `pr-analysis` worker calls `POST /api/v1/analyze-pr` with `repositoryId`, `prNumber`, `title`, `description`, `baseBranch`, `headBranch`, and either a unified `diff` string or per-file `changedFiles[]` patches fetched from GitHub.
2. **Parse Changed Files & Hunks:** `app/services/pr_analyzer.py` splits the unified diff into structured file patches (`old_path`, `new_path`, `status` [`added`, `modified`, `deleted`, `renamed`], and line-numbered hunks `@@ -a,b +c,d @@`). Modified function/class names and newly added `import` statements are extracted as search hints.
3. **Retrieve Existing Context from Qdrant:** For each changed file (skipping deleted or lock/binary files):
   - Query `code_embeddings` filtered by `repositoryId` using the changed diff hunk and modified symbol names as the query text (`top_k=5` per file).
   - This retrieves existing definitions, callers, validation helpers, or test patterns in the codebase that the diff interacts with.
4. **Construct Analysis Prompt:** `app/prompts/pr_prompts.py` combines:
   - System instructions acting as a senior code reviewer focused on **bugs, security vulnerabilities, performance regressions, edge cases, and missing error handling** (avoiding nitpicky formatting comments).
   - PR title and description (to check whether the implementation matches stated intent).
   - Numbered diff hunks alongside retrieved Qdrant context snippets.
   - Explicit JSON output schema instructions.
5. **LLM Generates Structured Findings:** The active `LLMProvider` generates a structured JSON review containing an executive `summary`, overall `riskLevel` (`"low"`, `"medium"`, `"high"`, `"critical"`), and an array of `findings`.
6. **Parse & Validate Findings:**
   - Extract the JSON object (stripping accidental markdown fences like ` ```json ... ``` ` if emitted by smaller local models).
   - Validate against the `AnalyzePRResponse` Pydantic model.
   - Clamp or validate `line` numbers against actual changed hunk line ranges so the frontend diff viewer and GitHub PR review API never fail on out-of-range lines.
   - If the LLM outputs malformed JSON, retry once with a strict JSON-repair prompt before returning a structured parse failure or degraded summary-only result.

---

## 9. Retrieval Improvements (Future)

Dense vector similarity (`all-MiniLM-L6-v2` + cosine search) works well for conceptual questions (*"How does authentication work?"*), but pure dense search struggles on exact identifiers (*"Where is `X-Hub-Signature-256` checked?"* or *"Find all callers of `enqueueIndexingJob`"*). Planned retrieval upgrades include:

| Improvement | Problem Solved | Planned Implementation |
| :--- | :--- | :--- |
| **Hybrid Search (BM25 + Vector)** | Dense embeddings blur rare variable names, error codes, and HTTP headers. | Combine Qdrant dense vectors with sparse/BM25 keyword scores using **Reciprocal Rank Fusion (RRF)** (`qdrant-client` native sparse + dense query prefetch). |
| **Cross-Encoder Reranking** | Bi-encoder cosine similarity evaluates query and chunk separately and can rank tangential matches too high. | Fetch `top_k=25` candidates from Qdrant, then score `(question, chunk)` pairs jointly with a local cross-encoder (e.g., `BAAI/bge-reranker-base`) and keep the top 8. |
| **Metadata Filtering** | Questions scoped to one stack layer (e.g., *"In the React frontend..."*) pull backend files with similar names. | Infer optional filters from the query or UI selector (`language`, `chunkType`, or `filePath` prefix such as `frontend/`). |
| **Code Symbol Retrieval** | Searching for an exact function or class name should prioritize its definition over random mentions. | Build an exact/prefix keyword index on `symbolName` in Qdrant payloads and boost exact symbol matches in ranking. |
| **Dependency-Aware Retrieval** | Understanding a controller often requires reading the service or middleware it imports. | Parse `import` / `from ... import` / `require(...)` statements from top retrieved chunks and perform a 1-hop Qdrant lookup on referenced modules. |
| **Multi-File Context Windows** | Matching a single 15-line method may hide class constructor fields or sibling helper methods. | When a method chunk scores highly, optionally expand context to include its parent class header or neighboring lines in the same file. |

---

## 10. FastAPI Endpoints

All endpoints are mounted under `/api/v1` in `app/main.py`. Auto-generated OpenAPI/Swagger documentation is available internally at `/docs` during development.

### 10.1 `POST /api/v1/index` — Start Repository Indexing

Triggers ingestion, filtering, code-aware chunking, embedding generation, and Qdrant upsert for a repository.

**Request Schema (`IndexRequest`):**

```json
{
  "repositoryId": "674a1d108e12ab0012c34001",
  "repoFullName": "octocat/git-analyzer-demo",
  "branch": "main",
  "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "githubToken": "ghs_16C7e42F292c6912E7710c838347Ae178B4a",
  "jobId": "job_idx_98234",
  "callbackUrl": "http://backend:3001/api/internal/jobs/job_idx_98234/progress"
}
```

**Response (`200 OK` when synchronous to worker, or `202 Accepted` when async background task):**

```json
{
  "jobId": "job_idx_98234",
  "repositoryId": "674a1d108e12ab0012c34001",
  "status": "completed",
  "commitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "filesScanned": 142,
  "filesIndexed": 84,
  "filesSkipped": 58,
  "chunksIndexed": 612,
  "embeddingModel": "all-MiniLM-L6-v2",
  "durationMs": 14820
}
```

---

### 10.2 `POST /api/v1/query` — Execute RAG Query

Answers a natural-language question about an indexed repository using Qdrant vector search and the configured LLM provider.

**Request Schema (`QueryRequest`):**

```json
{
  "repositoryId": "674a1d108e12ab0012c34001",
  "question": "How is JWT authentication enforced on protected API routes?",
  "topK": 10,
  "maxContextTokens": 4000,
  "repoMetadata": {
    "fullName": "octocat/git-analyzer-demo",
    "language": "TypeScript",
    "description": "AI-powered GitHub repository analyzer"
  },
  "conversationHistory": [
    {
      "role": "user",
      "content": "Where are Express routes registered?"
    },
    {
      "role": "assistant",
      "content": "Routes are registered in `backend/src/app.js` lines 24-40."
    }
  ]
}
```

**Response Schema (`QueryResponse` — `200 OK`):**

```json
{
  "answer": "Protected routes pass through `authenticateJWT` in `src/middleware/auth.js` (lines 15-32), which validates the `Authorization: Bearer` token before invoking route controllers.",
  "citations": [
    {
      "filePath": "src/middleware/auth.js",
      "startLine": 15,
      "endLine": 32,
      "snippet": "export function authenticateJWT(req, res, next) {\n  const authHeader = req.headers.authorization;..."
    }
  ],
  "confidence": "high",
  "model": "llama3.2"
}
```

---

### 10.3 `POST /api/v1/analyze-pr` — Analyze Pull Request Diff

Reviews a PR diff enriched with existing repository context from Qdrant and returns structured findings.

**Request Schema (`AnalyzePRRequest`):**

```json
{
  "repositoryId": "674a1d108e12ab0012c34001",
  "prNumber": 42,
  "title": "Add JWT refresh token rotation endpoint",
  "description": "Implements /api/auth/refresh and invalidates old refresh tokens.",
  "baseBranch": "main",
  "headBranch": "feat/refresh-rotation",
  "diff": "diff --git a/backend/src/controllers/auth.controller.js b/backend/src/controllers/auth.controller.js\n...",
  "changedFiles": [
    {
      "filePath": "backend/src/controllers/auth.controller.js",
      "status": "modified",
      "additions": 28,
      "deletions": 4,
      "patch": "@@ -40,4 +40,28 @@ ..."
    }
  ]
}
```

**Response Schema (`AnalyzePRResponse` — `200 OK`):**

```json
{
  "prNumber": 42,
  "summary": "Adds refresh token rotation in `auth.controller.js`, but does not wrap token invalidation and re-issuance in an atomic update, creating a race condition under concurrent requests.",
  "riskLevel": "high",
  "model": "llama3.2",
  "findings": [
    {
      "filePath": "backend/src/controllers/auth.controller.js",
      "line": 54,
      "severity": "warning",
      "category": "security",
      "title": "Non-atomic refresh token rotation",
      "description": "The existing token is checked and invalidated in two separate queries. Concurrent requests using the same refresh token could both succeed.",
      "suggestion": "Use `findOneAndUpdate` with a status/version filter to invalidate and consume the token atomically."
    }
  ]
}
```

---

### 10.4 `GET /api/v1/health` — Service Health Check

Used by Docker Compose healthchecks and the Node.js backend to verify that the AI service and its downstream dependencies are ready.

**Response (`200 OK` — Healthy, `503 Service Unavailable` — Degraded):**

```json
{
  "status": "healthy",
  "service": "ai-service",
  "embeddingModel": {
    "name": "all-MiniLM-L6-v2",
    "dimension": 384,
    "loaded": true
  },
  "qdrant": {
    "connected": true,
    "collection": "code_embeddings",
    "pointsCount": 14820
  },
  "llm": {
    "provider": "ollama",
    "model": "llama3.2",
    "reachable": true
  }
}
```

---

## 11. Error Handling

Because the AI service coordinates external networks (GitHub, Ollama/Groq) and local ML runtimes (SentenceTransformers, Qdrant, tree-sitter), failures must degrade gracefully and return actionable error codes to the Node.js backend/BullMQ worker.

| Failure Scenario | Detection | Mitigation & Recovery Strategy | HTTP Status Returned |
| :--- | :--- | :--- | :--- |
| **LLM Timeout / Unavailability** | `httpx.TimeoutException` or `httpx.ConnectError` when calling Ollama (`:11434`) or Groq API; HTTP `429`/`503` from Groq. | Apply bounded timeouts (`120s` local, `60s` hosted) and exponential backoff (up to 2 retries on `429`/`503` for Groq). Never hang worker threads indefinitely. Return structured error JSON so BullMQ can retry PR analysis or the UI can suggest checking Ollama/switching providers. | `504 Gateway Timeout` (timeout) or `503 Service Unavailable` (unreachable) |
| **Qdrant Connection Failures** | `UnexpectedResponse` or socket connection errors from `qdrant-client` on `:6333`/`:6334`. | Verify collection existence (`code_embeddings`) during FastAPI `lifespan` startup with retry-with-backoff. On runtime query failure, fail fast with a clear `QDRANT_UNAVAILABLE` error code rather than falling back to ungrounded LLM answers. | `503 Service Unavailable` |
| **Embedding Model Loading Failures** | `OSError`, missing HuggingFace cache offline, or `MemoryError` during startup `SentenceTransformer(...)` load. | Load and warm up the embedding model once during FastAPI `lifespan` startup (not per request) so broken containers fail healthchecks immediately. Pre-bake model weights in the `Dockerfile` or mount a persistent `HF_HOME` volume so offline runs work reliably. | Startup abort / `503` on `/health` |
| **GitHub API Rate Limits During Indexing** | HTTP `403` / `429` from GitHub API or `X-RateLimit-Remaining == "0"`. | Cap concurrent file fetches (`asyncio.Semaphore(10)`), inspect `X-RateLimit-Reset` / `Retry-After` headers, and if reset is within a short window (`<= 60s`) sleep before retrying; otherwise return `GITHUB_RATE_LIMITED` with `retryAfterSeconds` so BullMQ reschedules the job with delayed backoff. | `429 Too Many Requests` |
| **Malformed Code / Unparseable Files** | Syntax errors in source files, `tree-sitter` parse errors, `UnicodeDecodeError`, or null-byte binary files. | **Never fail an entire repository index for a single bad file.** Try UTF-8 decoding with `latin-1` fallback (after rejecting null-byte binaries). If AST parsing fails or encounters syntax errors, log a warning with `filePath` and automatically fall back to the 512-token sliding-window chunker. | Handled internally (logged & skipped/fallback) |

### Standard Error Response Envelope

All non-2xx errors emitted by FastAPI use a consistent JSON envelope so `backend/src/services/ai.service.js` and BullMQ workers can distinguish transient retryable failures from permanent client errors:

```json
{
  "error": {
    "code": "LLM_TIMEOUT",
    "message": "Ollama inference at http://ollama:11434 timed out after 120s for model llama3.2.",
    "retryable": true,
    "details": {
      "provider": "ollama",
      "model": "llama3.2"
    }
  }
}
```
