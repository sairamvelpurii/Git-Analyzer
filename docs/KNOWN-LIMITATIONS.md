# Known Limitations — Git-Analyzer

**Last Updated:** 2026-11-27

This document records verified architectural, scale, AI, and operational limitations observed during final auditing and testing.

---

## 1. Repository & Indexing Limits

- **Max Files Per Indexing Run (`150` files):** `backend/src/services/indexing.service.js` slices `indexableFiles` to `MAX_FILES_PER_INDEX_RUN = 150`. Repositories exceeding 150 supported source files silently omit files beyond index 150.
- **File Size Cap (`200 KB`):** `backend/src/utils/fileFilter.js` ignores files larger than `200 * 1024` bytes (`200 KB`), plus binaries, lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, etc.), `.min.js`/`.map` bundles, and directories such as `node_modules`, `.git`, `dist`, `build`, `coverage`, `__pycache__`, `.venv`.
- **Supported Language Extensions:** `fileFilter.js` recognizes `.js`, `.mjs`, `.cjs`, `.jsx`, `.ts`, `.tsx`, `.py`, `.java`, `.go`, `.rs`, `.cpp`, `.cc`, `.c`, `.h`, `.hpp`, `.rb`, `.php`, `.cs`, `.swift`, `.kt`, `.scala`, `.sql`, `.md`, `.yml`, `.yaml`, `.json`, `.toml`, `.sh`, and `Dockerfile`. Files without those extensions (such as `.css`, `.html`, `.vue`, `.svelte`, `.mdx`, or extensionless `README`) are skipped during GitHub tree filtering.
- **No AST Parser for Non-Python Languages:** Python uses `ast.parse()` for true AST symbol extraction (`function`, `class`, `method`). JavaScript, TypeScript, Go, Java, Rust, C#, C, and C++ use a regex + brace-counting heuristic (`_chunk_brace_language` in `ai-service/app/services/chunker.py`), which can miss non-standard multi-line signatures, template literals containing unmatched `{}` inside strings, or complex nested structures. Markdown splits on H1–H3 headings; JSON/YAML/TOML/SQL/Shell use 120-line sliding windows with 15-line overlap.
- **Qdrant Scroll Cap on Symbols & Insights:** `search_symbols` scrolls up to 3,000 points (`12 * 250`), `get_chunks_by_symbol_or_path` up to 2,000 points, and `get_repository_insights` up to 4,000 points.

---

## 2. GitHub Integration & Rate-Limit Constraints

- **Unauthenticated Public Repo Rate Limit (`60 req/hr`):** Connecting repositories by public URL works without GitHub App credentials, and file downloads use `raw.githubusercontent.com` to conserve REST quota. However, metadata, branch listing, Git tree fetching, and PR syncing/diff retrieval use GitHub REST API (`60 req/hr` per IP without `GITHUB_PUBLIC_TOKEN`). In multi-tenant cloud hosts (Render/Railway shared outbound IPs), unauthenticated quota exhausts rapidly unless `GITHUB_PUBLIC_TOKEN` is configured.
- **Public URLs Are Read-Only on GitHub:** Repositories connected solely by URL (`installationId: null`) support indexing, file browsing, RAG Q&A, PR syncing, and AI PR analysis, **but cannot** publish AI review comments back to GitHub (`POST /api/pull-requests/:id/publish`) or receive automated GitHub webhooks (`push` / `pull_request`), both of which require a GitHub App installation.
- **Very Large PR Diffs on GitHub:** GitHub's REST `pulls.listFiles` endpoint may return HTTP 500 (`diff temporarily unavailable`) on massive legacy PRs, and `pr_analyzer.py` caps analysis to the top `MAX_ANALYZABLE_FILES = 12` non-binary changed files (and `240` annotated lines per patch).

---

## 3. AI, Embedding & LLM Limitations

- **OpenRouter Free-Tier Reasoning Models (`openrouter/free`):** Free routing on OpenRouter rotates across community/free endpoints (including reasoning models that may exhaust token budgets on internal thinking or hit upstream 429 rate limits). Accounts with `<$10` lifetime OpenRouter credits are limited to **50 requests/day** (20 RPM); accounts with `>=$10` lifetime credit get **1,000 free-model requests/day**.
- **Groq Free-Tier Model & Token Caps:** `GroqProvider` defaults to `llama-3.1-8b-instant` when `LLM_MODEL` is omitted, which has been deprecated/phased out on self-serve Groq tiers; configure an active Groq model ID (e.g., `openai/gpt-oss-20b` or `openai/gpt-oss-120b`). Groq free tier caps TPM at `8,000` tokens/min, which large RAG/PR prompts (`~3,500–4,500` tokens) can trigger quickly under rapid queries.
- **Local Ollama Cannot Serve Cloud Deploys Automatically:** Using `LLM_PROVIDER=ollama` works locally on your workstation/GPU, not from public cloud containers (Render/Railway/Fly) without a custom encrypted tunnel back to an always-on host.
- **No Global Cross-Repository Reasoning or Live Execution:** RAG answers only see the top deduplicated chunks (`MAX_CONTEXT_CHARS = 14,000`) retrieved for one repository at a time. The AI cannot run tests, execute code, build call-graphs statically across imports beyond symbol/file matching, or verify runtime behavior—meaning flagged PR findings are **potential issues**, not guaranteed defects.
- **CPU Embedding Memory & Throughput:** `fastembed` (`sentence-transformers/all-MiniLM-L6-v2`) required ~`293 MB` WorkingSet RAM (`~525 MB` OS commit) and took ~`102 seconds` on CPU to chunk, embed, and upsert `646` chunks (`13` files from `sindresorhus/is`). Containers limited to `512 MB` RAM risk OOM kills on large repositories.

---

## 4. Infrastructure, Auth & Concurrency Limitations

- **In-Memory Session/Security State (`tokenRevocation`, `oauthStateStore`, `processedDeliveries`, `rateLimiter`):** These four backend maps/sets live inside a single Node.js process. Restarting the backend clears revoked logout `jti` entries, pending OAuth nonces, webhook delivery dedup IDs, and rate-limit buckets. Multi-instance horizontal scaling requires backing these with Redis/MongoDB.
- **JWT Stored in `localStorage`:** Instead of the `httpOnly` cookie refresh flow originally envisioned in `docs/10-SECURITY-AND-PRIVACY.md`, the frontend persists a single 7-day Bearer JWT in `localStorage`, which increases exposure if an XSS flaw ever occurred.
- **Redis-Optional Mode Trade-Off:** Without Redis (`ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` or `NODE_ENV=development`), background indexing and PR jobs run via `setImmediate` inside Express. If Express restarts or crashes mid-job, the job remains stuck in `indexing`/`analyzing` until manually re-triggered with `force: true`.
- **Docker / GitHub App / Redis Not Verified Live on This Host:** Docker Engine, Redis server, and live GitHub App `.pem` credentials were not present on the audit workstation; container startup (`docker compose up`) and live GitHub App OAuth/webhook round-trips remain unverified outside mocked tests.
