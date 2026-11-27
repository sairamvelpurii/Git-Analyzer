# Security Audit — Git-Analyzer

**Audit Date:** 2026-11-27  
**Scope:** `frontend/`, `backend/`, `ai-service/`, `mcp-server/`, `docker/`, `.env.example`, and production deployment surfaces.

---

## 1. Executive Summary

`Git-Analyzer` implements strong baseline defenses across authentication, input validation, cross-tenant data isolation (`userId` + `repositoryId` filtering in both MongoDB and Qdrant), webhook signature verification (`HMAC-SHA256` with `crypto.timingSafeEqual`), AES-256-GCM token encryption, zero shell-based repository cloning, and prompt-injection XML boundary escaping.

However, the audit identified **two high-priority cloud deployment security gaps** and **several architectural security gaps** between the original design specifications (`docs/10-SECURITY-AND-PRIVACY.md`) and the actual codebase that must be understood and configured properly before production exposure:

1. **Public AI Service Exposure if `AI_INTERNAL_SECRET` is Unset (CRITICAL in Cloud Deploys):** `ai-service/app/core/security.py` intentionally allows unauthenticated requests when `AI_INTERNAL_SECRET` is empty (to simplify local dev). If `ai-service` is deployed on a public URL (e.g., Render/Fly/Railway) without setting a strong `AI_INTERNAL_SECRET` on both Backend and AI Service, any external caller could query or delete Qdrant vectors or trigger LLM spend.
2. **Client-Side JWT Storage in `localStorage` vs. Spec'd `httpOnly` Refresh Cookies:** While `docs/10-SECURITY-AND-PRIVACY.md` designed a dual-token flow (15-min in-memory access token + 7-day `httpOnly` cookie refresh token), the implemented app issues a single stateless 7-day Bearer JWT stored in browser `localStorage` (`frontend/src/services/apiClient.ts`). Any XSS vulnerability in a frontend dependency could read that token.
3. **In-Memory Security State (Single-Instance Only):** JWT logout revocation (`backend/src/utils/tokenRevocation.js`), GitHub OAuth `state` nonces (`oauthStateStore` in `github.service.js`), webhook replay tracking (`processedDeliveries` in `pullRequests.service.js`), and `express-rate-limit` counters all live in Node process memory. Restarting the backend or scaling horizontally clears revocation/replay state.
4. **Hardcoded Login Pre-Fill Removed (Fixed in Audit):** `frontend/src/pages/public/LoginPage.tsx` previously initialized email and password state with hardcoded demo credentials (`DevPassword2026`). This was cleared to empty strings during this audit.

---

## 2. Detailed Security Control Review

| Control Area | Implementation Status | Verified Mechanism & Evidence | Risk / Gap |
| :--- | :--- | :--- | :--- |
| **Authentication & Session Handling** | **IMPLEMENTED (Deviation from Spec)** | Stateless HS256 JWT (`jsonwebtoken`) with UUID `jti`; checked by `requireAuth` in `backend/src/middleware/authenticate.js`. | Stored in `localStorage` (`git_analyzer_jwt_token`); 7-day lifetime without silent `httpOnly` cookie rotation. Logout `jti` denylist (`tokenRevocation.js`) is in-memory and lost on restart. |
| **Password Hashing** | **PASS** | `bcryptjs` with **12 salt rounds** (`backend/src/services/auth.service.js`); `passwordHash` marked `select: false` in `User.js`; identical 401 error message for invalid email or password prevents user enumeration. Strong password regex enforced via Zod (min 8 chars, upper, lower, digit). | None. |
| **JWT & Encryption Secret Management** | **PASS (Prod Fail-Closed)** | `backend/src/config/config.js` throws at startup in `NODE_ENV=production` if `JWT_SECRET < 32 chars` or `TOKEN_ENCRYPTION_KEY` is not 64 hex chars. Dev defaults exist only when `NODE_ENV !== 'production'`. | Deployers must explicitly set both secrets in production environment settings. |
| **CORS Configuration** | **PASS (Enhanced)** | `cors` middleware in `backend/src/app.js` restricts origins to `CORS_ORIGIN`. Updated in this audit to support comma-separated multiple origins (e.g., production frontend + preview URL) with `credentials: true`. | Do not set `CORS_ORIGIN=*` in production. |
| **CSRF Protection** | **PASS** | API authentication uses explicit `Authorization: Bearer <token>` headers rather than ambient cookies, making standard cross-origin form/fetch CSRF ineffective against API endpoints. GitHub App OAuth flow uses single-use 24-byte cryptographic `state` tokens (`issueOAuthState` / `consumeOAuthState`) with 10-minute TTL and `/app*` redirect allowlist. | `oauthStateStore` is in-memory; multi-instance backend deploys require sticky sessions or Redis-backed state. |
| **Rate Limiting** | **PASS** | `express-rate-limit` in `backend/src/middleware/rateLimiter.js`: `authRateLimiter` (10 req / 15m), `apiRateLimiter` (150 req / 15m), `aiRateLimiter` (20 req / 1m). `app.set('trust proxy', 1)` enabled for proxy IP forwarding. | In-memory store; counters reset on restart and are per-instance unless backed by Redis store. |
| **Input Validation** | **PASS** | Zod schemas (`backend/src/middleware/validate.js`) validate `params` (strict 24-char hex ObjectId), `query`, and `body` across all routes; `2mb` JSON body limit in `app.js`. FastAPI validates all internal payloads with Pydantic v2 constraints (`min_length`, `max_length`, `ge`, `le`). | None. |
| **MongoDB Injection & ReDoS** | **PASS** | `mongoose.set('strictQuery', true)` in `db.js`; Zod validates types before query construction; `escapeRegex()` in `repository.service.js` neutralizes regex metacharacters in `search`/`language` filters. | None. |
| **Command Injection** | **PASS** | Inspected all JS/TS/Python files: zero invocations of `child_process`, `exec`, `spawn`, `subprocess`, `os.system`, or `eval` in application runtime paths (`e2e/` test runner spawns uvicorn for tests only). Repository files are fetched via HTTPS (`Octokit` / `raw.githubusercontent.com`), never cloned with `git` CLI. | None. |
| **GitHub Webhook HMAC Verification** | **PASS** | Raw body `Buffer` captured prior to JSON parsing in `backend/src/app.js` for `/api/webhooks/github`; `verifyWebhook.js` verifies `X-Hub-Signature-256` with `crypto.createHmac('sha256', secret)` and constant-time `crypto.timingSafeEqual`. | Delivery replay cache (`processedDeliveries`, max 1,000 IDs) is in-memory and resets on server restart. |
| **GitHub Token Permissions & Storage** | **PASS** | Uses least-privilege GitHub App installation tokens (1-hour expiry, repo-scoped). Optional OAuth user access token encrypted with **AES-256-GCM** (`v1:<iv>:<tag>:<cipher>` in `crypto.js`) and `select: false` on `User.githubAccessToken`. | `GITHUB_PUBLIC_TOKEN` (if configured for higher public repo rate limits) should have minimal `public_repo` read-only scope. |
| **Secret Leakage in Frontend & Logs** | **PASS** | `logger.js` recursively redacts sensitive keys (`password`, `passwordhash`, `token`, `accesstoken`, `githubaccesstoken`, `authorization`, `secret`, `privatekey`). `frontend/dist/` bundle scan confirmed zero backend/AI secrets present. Removed hardcoded `DevPassword2026` from `LoginPage.tsx`. | `morgan('combined')` logs request URL paths; ensure no sensitive tokens are ever passed in query strings (OAuth uses short-lived `code`/`state` only). |
| **Internal Service Boundary (`ai-service`)** | **CONDITIONAL PASS** | Express proxies all AI calls via `backend/src/services/ai.service.js`, attaching `X-Internal-Secret` when configured; FastAPI `verify_internal_secret` verifies it using `hmac.compare_digest`. | **HIGH RISK if misconfigured:** Leaving `AI_INTERNAL_SECRET` blank on a public cloud deployment leaves FastAPI endpoints open to the internet. Must be set in all cloud deployments. |
| **Repository Parsing Security** | **PASS** | No file upload endpoint exists. `backend/src/utils/fileFilter.js` enforces 200 KB max file size, `isSafeRepoPath()` rejects `..` traversal and leading slashes, and skips binaries/lockfiles/minified bundles. Python AST chunker uses read-only `ast.parse()` without executing code. | Public repos with >150 indexable files are truncated at `MAX_FILES_PER_INDEX_RUN = 150`. |
| **Prompt Injection Defense** | **PASS (Hardened)** | Retrieved code chunks (`rag_qa.py`, `rag_pipeline.py`) and PR diffs/titles/descriptions (`pr_review.py`) are wrapped in `<untrusted_code_context>`, `<code_chunk>`, `<untrusted_pr_diff>`, and `<changed_file>` tags with explicit system instructions treating them as passive untrusted data. Upgraded `sanitize_untrusted_text()` and `sanitize_pr_text()` in this audit to escape closing tags **case-insensitively** (`re.IGNORECASE`). LLM has zero tool/shell/secret access. | Attribute-quote characters (`"`) inside anomalous filenames are not HTML-escaped in `<changed_file path="...">`, though GitHub filenames are bounded and passive. Note that developer chat `question` text itself is passed directly as the prompt question. |
| **Cross-User & Cross-Repo Isolation** | **PASS** | Every MongoDB query for `Repository`, `Conversation`, `IndexingJob`, `PullRequest`, and `Review` filters by `userId: req.user._id`. Every Qdrant search, symbol lookup, insight aggregation, and deletion enforces `FieldCondition` on **both** `repositoryId` and `userId`. Verified by automated IDOR tests (`github-repos.test.js`, `indexing.test.js`, `conversations.test.js`, `pull-requests-webhooks.test.js`, `test_indexing.py`, `test_rag.py`). | None. |
| **SSRF & Open Redirect Prevention** | **PASS** | `parseRepoInput()` in `github.service.js` only accepts `github.com/<owner>/<repo>` (`[A-Za-z0-9_.-]+`) or `owner/repo` slugs — arbitrary URLs (`http://169.254.169.254/...`, `localhost`, internal IPs) are rejected with HTTP 400. `issueOAuthState()` restricts `redirectTo` strictly to paths starting with `/app`. | None. |

---

## 3. Private Repository Access Controls

- Users **cannot** connect a private repository by pasting a URL without a linked GitHub App installation (`repository.service.js` enforces `if (details.isPrivate && !installationId)` -> HTTP 403).
- When `installationId` is set, `connectRepository()` verifies via `listInstallationRepositories(user.installationId)` that the requested repository is explicitly authorized in that installation (HTTP 403 otherwise).
- All subsequent file reads, RAG queries, symbol searches, insights, and PR analyses verify `userId` ownership in MongoDB and Qdrant before retrieving or sending any private repository data.
- **Third-Party LLM Privacy Consideration:** When using a cloud LLM provider (`openrouter` or `groq`) instead of local `ollama`, retrieved code chunks (`MAX_CONTEXT_CHARS = 14,000`) and PR diffs are transmitted over HTTPS to that third-party inference provider. Teams with strict code-residency policies should use self-hosted `ollama` or enterprise LLM agreements.

---

## 4. Dependency Vulnerability Scan Results

Executed on 2026-11-27:

| Package Manifest | Tool Run | Result | Unresolved Risks / Notes |
| :--- | :--- | :--- | :--- |
| `backend/package-lock.json` | `npm audit --json` | **0 vulnerabilities** (`critical: 0, high: 0, moderate: 0, low: 0`) | Clean at audit date. |
| `frontend/package-lock.json` | `npm audit --json` | **0 vulnerabilities** (`critical: 0, high: 0, moderate: 0, low: 0`) | Clean at audit date. |
| `mcp-server/package.json` | Zero third-party deps | **N/A (0 dependencies)** | Uses only Node 20+ built-in modules (`node:readline`, `node:test`, `fetch`). |
| `ai-service/requirements.txt` | `pip check` | **No broken requirements** | `pip-audit` is not installed in `.venv`; Python CVE database scanning should be added to CI (`pip install pip-audit && pip-audit`) before commercial use. |

---

## 5. Required Pre-Production Security Actions

1. **Generate strong unique secrets** (`>= 32` random characters / 64 hex chars) for `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `AI_INTERNAL_SECRET`, and `GITHUB_WEBHOOK_SECRET` (when GitHub App is enabled).
2. **Always set `AI_INTERNAL_SECRET`** on both `backend` and `ai-service` in cloud deployments so `ai-service` rejects external callers.
3. **Restrict `CORS_ORIGIN`** strictly to the deployed Vercel frontend URL(s).
4. **Enable CI `pip-audit`** and consider migrating JWT storage from `localStorage` to `httpOnly` refresh cookies + Redis-backed JWT revocation before serving multi-tenant commercial users.
