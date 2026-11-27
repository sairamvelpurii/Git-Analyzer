# Git-Analyzer Full-Stack End-to-End Verification (`e2e/`)

Executes the complete multi-service developer workflow over real HTTP sockets without mocking internal Express <-> FastAPI <-> Qdrant or MongoDB boundaries:

1. Spawns the real Python FastAPI AI Service (`uvicorn app.main:app` with `:memory:` Qdrant, `hash_fallback` embedder, and `MockLLMProvider`).
2. Boots the real Node.js Express Backend connected to `MongoMemoryServer` and configured to call the live Python FastAPI URL over HTTP with `X-Internal-Secret`.
3. Registers a user via `POST /api/auth/register` and creates a repository.
4. Indexes multi-branch repository source files through `indexingService.processIndexingJob` -> live `POST /api/v1/index` -> Qdrant vector store.
5. Verifies `GET /api/repositories/:id/symbols`, `GET /api/repositories/:id/insights`, and `GET /api/repositories/:id/branches` over live HTTP.
6. Streams a RAG question via `POST /api/conversations/:id/messages/stream` (SSE) hitting live FastAPI Agentic RAG + symbol tracer + Qdrant and verifies persisted MongoDB messages, citations, and `agentTrace`.
7. Analyzes a Pull Request via live FastAPI `POST /api/v1/analyze-pr` using Qdrant context and verifies structured `Review` findings in MongoDB via `GET /api/pulls/:id`.
8. Validates HMAC-SHA256 webhook signature enforcement over `POST /api/webhooks/github`.
9. Connects `git-analyzer-mcp-server` directly to the live Express API and verifies `list_repositories`, `search_symbols`, `search_codebase`, and `get_pull_request_reviews` tool execution.

## Run

```bash
cd e2e
npm test
```
