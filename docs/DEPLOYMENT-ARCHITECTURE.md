# Deployment Architecture — Git-Analyzer

**Last Updated:** 2026-11-27  
**Target:** Free-tier / low-cost cloud deployment architecture grounded in empirical runtime measurements and verified provider pricing/quotas.

---

## 1. Recommended Production Architecture

`Git-Analyzer` is a three-service monorepo (`frontend/`, `backend/`, `ai-service/`) backed by MongoDB, Qdrant, optional Redis/BullMQ, and an external or self-hosted LLM.

### Why Local Ollama Cannot Serve a Cloud Deployment Directly

**Important:** Running Ollama (`http://localhost:11434`) on your personal laptop or workstation **cannot** serve a cloud-hosted `ai-service` automatically. Inside a cloud container (Render, Railway, Fly.io), `127.0.0.1:11434` refers to that remote Linux container—not your home computer. Connecting cloud containers to a home Ollama GPU requires configuring an authenticated encrypted tunnel (such as Tailscale, Cloudflare Tunnel with Access policies, or SSH reverse tunneling) while keeping your personal machine powered on continuously.

For cloud deployments, use a **hosted OpenAI-compatible API** (`OPENROUTER_API_KEY` or `GROQ_API_KEY`) for zero-maintenance inference, and reserve `ollama` for private local/self-hosted Docker deployments.

### Production Architecture Diagram

```mermaid
flowchart LR
    User["User Browser"] -->|"HTTPS (443)"| Vercel["Frontend SPA\n(Vercel Hobby/Pro)"]
    Vercel -->|"REST + SSE + Bearer JWT\n(HTTPS)"| RenderBE["Node.js / Express Backend\n(Render / Railway / Fly.io)"]
    GH["GitHub (Repos, OAuth, PRs)"] -->|"Webhooks POST /api/webhooks/github\n(HMAC-SHA256)"| RenderBE
    RenderBE <-->|"Octokit REST + raw.githubusercontent.com"| GH

    RenderBE <-->|"Mongoose TLS (mongodb+srv://)"| Atlas[("MongoDB Atlas\n(M0 Free / Flex)")]
    RenderBE <-->|"Optional BullMQ (rediss://)\n(or In-Process Fallback)"| Upstash[("Upstash Redis\n(Free 250MB / 500k cmds)")]

    RenderBE -->|"HTTPS + X-Internal-Secret"| AISvc["Python FastAPI AI Service\n(>=1 GB RAM recommended)"]
    AISvc <-->|"HTTPS + Qdrant API Key"| QdrantCloud[("Qdrant Cloud\n(Free 1GB RAM / 4GB Disk)")]
    AISvc -->|"HTTPS Bearer API Key"| LLM["Hosted LLM API\n(OpenRouter / Groq)"]
```

---

## 2. Service-by-Service Deployment Choices & Empirical Resource Fit

| Component | Recommended Free / Low-Cost Host | Measured Runtime Footprint | Free-Tier Suitability & Caveats |
| :--- | :--- | :--- | :--- |
| **Frontend (`frontend/`)** | **Vercel** (Hobby Plan, \$0) | Static bundle (~464 kB initial JS + lazy chunks) | **Ideal.** 100 GB/mo Fast Data Transfer, 1M CDN requests. **Constraint:** Hobby plan is strictly non-commercial; commercial SaaS requires Pro (\$20/user/mo). |
| **Backend (`backend/`)** | **Render Web Service** (Free \$0 or Starter \$7/mo) or **Railway** | ~108–144 MB Working Set RAM | **Works on Free tier** for demos (fits easily in 512 MB RAM), but Render Free spins down after **15 min idle** (~60s cold start, breaking GitHub 10s webhook timeouts unless Starter \$7/mo always-on). Set `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` if deploying without Redis. |
| **AI Service (`ai-service/`)** | **Railway Hobby (\$5/mo credit)** or **Fly.io (1 GB VM ~\$5.92–\$8.78/mo)**; *Render Free (512 MB) only with caution* | **135 MB idle / 293 MB Working Set / 525 MB Pagefile commit** during 100-chunk `fastembed` CPU batch | **Critical Bottleneck:** `fastembed` (`all-MiniLM-L6-v2` ONNX) + FastAPI spikes right at ~525 MB commit memory during indexing. Strict 512 MB cgroups (Render Free, Railway Free \$1 cap) risk OOM kills on large repos. A **1 GB RAM** container is strongly recommended. Never use `QDRANT_URL=local` on Render Free because spin-downs wipe local disk! |
| **Primary DB (`users`, `repositories`, etc.)** | **MongoDB Atlas** (M0 Free \$0) | Verified live connection works via `mongodb+srv://` | **Good for MVP / Demo.** 512 MB storage (data + indexes), ~500 max connections, ~100 ops/sec throttle. Upgrade to Flex (~\$8–\$30/mo capped) as repositories grow. |
| **Vector DB (`code_embeddings`)** | **Qdrant Cloud** (Free Cluster \$0) | ~1 KB payload + 1.5 KB vector per chunk (~2.5 KB/chunk; 1,000 chunks ≈ 2.5–4 MB) | **Good for MVP / Demo.** 1 GB RAM, 4 GB disk, 0.5 vCPU, no credit card. **Caveat:** Auto-suspends after **1 week of inactivity** and deletes after **4 weeks** of total inactivity; single-node (no HA). |
| **Queue (`BullMQ`)** | **Upstash Redis** (Free \$0) OR `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` | Lightweight job payloads (<10 KB per job) | **Free up to 250 MB / 500k commands/mo.** Note: BullMQ worker polling generates continuous Redis commands (`BZPOPMIN`/health checks); idle always-on workers can exhaust 500k commands/mo if multiple queues poll aggressively, so for single-instance free demos `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` is simpler and \$0. |
| **Hosted LLM** | **OpenRouter** (`openrouter/free` or paid models) or **Groq** | ~1,500–4,500 tokens per RAG turn / PR review | **OpenRouter Free:** 20 RPM, **50 RPD** (<\$10 lifetime credit) or **1,000 RPD** (>=\$10 all-time credit); upstream free providers may return 429 during peak load. **Groq Free:** 30 RPM, 1,000 RPD, **8,000 TPM / 200,000 TPD**; verify active model IDs (e.g., `openai/gpt-oss-20b` / `openai/gpt-oss-120b`, as `llama-3.1-8b-instant` was phased out of self-serve free tiers). |

---

## 3. Frontend-to-Backend Communication

- **Protocol:** HTTPS REST (`application/json`) + Server-Sent Events (`text/event-stream` on `POST /api/conversations/:id/messages/stream`).
- **Configuration:** Build `frontend/` with `VITE_API_URL=https://<backend-domain>/api`.
- **CORS:** Set `CORS_ORIGIN=https://<your-vercel-app>.vercel.app` on `backend/`. Supports comma-separated origins if supporting both custom domain and staging preview URLs.
- **Auth Header:** `Authorization: Bearer <jwt_token>` stored in `localStorage`.
- **SSE Reverse Proxy Warning:** Vercel frontend talks directly to the Backend URL (`VITE_API_URL`) over HTTPS, avoiding Vercel Serverless Function buffering timeouts on SSE streams.

---

## 4. Backend-to-AI-Service Communication

- **Protocol:** HTTPS REST over public/private service URL (`AI_SERVICE_URL=https://<ai-service-host>` or Railway private networking `http://ai-service.railway.internal:8000`).
- **Mandatory Security Header:** Set an identical 32+ character `AI_INTERNAL_SECRET` in **both** `backend` and `ai-service`. FastAPI verifies `X-Internal-Secret` using `hmac.compare_digest()`. Never deploy `ai-service` publicly with an empty `AI_INTERNAL_SECRET`.
- **Timeouts:** Backend `ai.service.js` configures 120s for RAG/incremental indexing and 180s for full `/api/v1/index` and `/api/v1/analyze-pr`. Note that some proxies (e.g., Render) impose ~100s–300s idle HTTP response timeouts; large repo indexing pushes close to 100s on slow CPUs.

---

## 5. Database & Vector Database Connections

- **MongoDB Atlas (`backend`):** Set `MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/git-analyzer?retryWrites=true&w=majority`. Ensure Atlas **Network Access** allows your cloud host outbound IPs (or `0.0.0.0/0` with strong credentials if dynamic PaaS egress IPs are used, as Render/Railway dynamic IPs change unless paying for static IPs).
- **Qdrant Cloud (`ai-service`):** Set `QDRANT_URL=https://<cluster-id>.cloud.qdrant.io:6333` and `QDRANT_API_KEY=<qdrant-api-key>`. `QdrantVectorStore.ensure_collection()` automatically creates `code_embeddings` (384 dimensions, Cosine distance) and keyword payload indexes on `repositoryId`, `userId`, `filePath`, `language`, `branch`, `symbolName`, `chunkType`.

---

## 6. GitHub App & Public Repo Configuration

`Git-Analyzer` supports **two modes** simultaneously:
1. **Public GitHub URLs (Zero App Setup):** Users paste `https://github.com/owner/repo`. Works with zero GitHub App credentials. Optional `GITHUB_PUBLIC_TOKEN` increases GitHub REST API rate limit from **60 req/hr** (shared IP quota!) to **5,000 req/hr**. *(In shared PaaS IPs like Render/Railway, unauthenticated 60 req/hr is shared across neighbors and will fail quickly without `GITHUB_PUBLIC_TOKEN`!)*
2. **GitHub App (Private Repos, Webhooks, PR Comment Publishing):**
   - Set **Homepage URL:** `https://<vercel-frontend-domain>`
   - Set **Callback URL:** `https://<backend-domain>/api/github/callback`
   - Set **Setup URL:** `https://<backend-domain>/api/github/callback`
   - Enable **Request user authorization (OAuth) during installation**
   - Permissions: Repository **Contents: Read-only**, **Pull requests: Read & write** (or Read-only if not publishing comments), **Metadata: Read-only**
   - Events: Subscribe to `Pull request` and `Push`
   - Generate and convert `.pem` key to single-line `\n`-escaped `GITHUB_PRIVATE_KEY` env var (do NOT commit `.pem` files or rely on local file paths in ephemeral containers).

---

## 7. Webhook Configuration

- **Webhook URL:** `https://<backend-domain>/api/webhooks/github`
- **Content type:** `application/json`
- **Secret:** Same 32+ char random string configured as `GITHUB_WEBHOOK_SECRET` on Backend.
- **Note on Cold Starts:** GitHub enforces a strict **10-second webhook delivery timeout**. Free-tier backend hosts that sleep after 15 minutes (~60s cold start) will miss the first webhook after idle unless the Backend runs on an always-on tier (e.g., Render Starter \$7/mo).

---

## 8. Required Environment Variables Summary

| Service | Required Production Variables | Optional / Feature-Specific |
| :--- | :--- | :--- |
| **Frontend (Vercel)** | `VITE_API_URL` | — |
| **Backend (Render/Railway)** | `NODE_ENV=production`, `PORT`, `CORS_ORIGIN`, `FRONTEND_URL`, `MONGODB_URI`, `JWT_SECRET` (32+ chars), `TOKEN_ENCRYPTION_KEY` (64 hex chars), `AI_SERVICE_URL`, `AI_INTERNAL_SECRET` | `REDIS_URL` OR `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true`, `GITHUB_PUBLIC_TOKEN`, `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CALLBACK_URL`, `GITHUB_PRIVATE_KEY`, `JWT_EXPIRES_IN` |
| **AI Service (Railway/Fly/Render)** | `AI_PORT`, `AI_INTERNAL_SECRET`, `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION_NAME=code_embeddings`, `EMBEDDING_PROVIDER=fastembed`, `EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2`, `EMBEDDING_DIMENSION=384`, `LLM_PROVIDER` (`openrouter` or `groq`), `LLM_MODEL`, `OPENROUTER_API_KEY` or `GROQ_API_KEY` | `OPENROUTER_APP_URL`, `OPENROUTER_APP_NAME`, `LLM_TIMEOUT_SECONDS` |

---

## 9. Build & Start Commands

| Service | Root Directory | Build Command | Start Command |
| :--- | :--- | :--- | :--- |
| **Frontend** | `frontend` | `npm ci && npm run build` | Static output `dist/` (SPA rewrite `/* -> /index.html`) |
| **Backend API** | `backend` | `npm ci --omit=dev` | `npm start` (`node src/server.js`) |
| **Standalone Worker (if using Redis in dedicated process)** | `backend` | `npm ci --omit=dev` | `npm run worker` (`node src/workers/index.js`) |
| **AI Service** | `ai-service` | `pip install --no-cache-dir -r requirements.txt` | `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}` |

---

## 10. Health Checks

- **Backend:** `GET /api/health` -> returns `200` with `data.database: "connected" | "disconnected"`.
- **AI Service:** `GET /health` or `GET /api/v1/health` -> returns `200` with `"status": "ok" | "degraded"` and `"qdrant_connected": true | false`.

---

## 11. Logging & Monitoring

- Backend uses structured JSON logging (`backend/src/utils/logger.js`) with recursive key redaction + `morgan('combined')` HTTP access logs to `stdout`/`stderr` (captured natively by Render/Railway/Fly log drains).
- AI Service uses Python `logging` to `stdout` (`uvicorn` access + error tracebacks).
- Recommended free external uptime monitoring: UptimeRobot / BetterStack HTTP checks on `GET /api/health` and `GET /health` (note: pinging Render Free keeps it awake within the 750h/mo workspace pool, while Qdrant Cloud requires occasional activity or a health probe once every few days so it does not auto-suspend after 7 days).

---

## 12. Key Deployment Risks

1. **AI Service 512 MB OOM Risk:** `fastembed` ONNX inference peaks around ~525 MB committed memory under batch indexing; 512 MB free containers risk crashes on >50-file repos.
2. **GitHub Unauthenticated Rate Limit on Shared PaaS IPs:** Shared Render/Railway outbound IPs share GitHub's 60 req/hr unauthenticated cap. Setting `GITHUB_PUBLIC_TOKEN` avoids immediate 403 rate-limit failures.
3. **Cold Starts & Webhook Drops:** Free compute sleep (~60s wake-up) breaks GitHub's 10s webhook timeout and degrades first-request UX.
4. **LLM Free-Tier Throttling:** OpenRouter free accounts (<\$10 lifetime credit) hit a **50 RPD** cap; Groq free tier hits **8,000 TPM** (easily exhausted in 2–4 large RAG/PR prompts).

---

## 13. Expected Monthly Cost Ranges

*Assumptions: Single-developer / student portfolio or small team (<10 active users, <20 connected repos, <500 RAG/PR LLM calls per month). Sources: Vercel, Render, Railway, Fly.io, MongoDB Atlas, Qdrant Cloud, Upstash, OpenRouter, and Groq published pricing pages reviewed Nov 2026.*

| Deployment Profile | Infrastructure Choices | Estimated Monthly Cost | Assumptions & Trade-Offs |
| :--- | :--- | :--- | :--- |
| **Tier 1: Free Demo / Portfolio** | Vercel Hobby (\$0) + Render Free Backend (\$0, in-process fallback) + Render Free or Railway \$1 Trial AI Service (\$0, small repos only) + Atlas M0 (\$0) + Qdrant Cloud Free (\$0) + OpenRouter Free (\$0) | **\$0 / month** | Expect ~60s cold starts after 15m idle, 50 RPD OpenRouter limit (1,000 RPD after a one-time \$10 credit), risk of OOM on large repos in 512 MB AI RAM, and no Redis persistence. Non-commercial Vercel Hobby use only. |
| **Tier 2: Reliable Low-Cost Hobby / Team Beta** | Vercel Hobby (\$0) + Render Starter Backend (\$7/mo, always-on) + Railway Hobby 1 GB AI Service (~\$5–\$10/mo usage) or Fly.io 1 GB VM (~\$6–\$9/mo) + Atlas M0 (\$0) + Qdrant Cloud Free (\$0) + Upstash Free (\$0) + Paid OpenRouter/Groq tokens (~\$1–\$5/mo) | **~\$13 – \$25 / month** | Eliminates cold starts (webhooks reliable), eliminates AI service 512 MB OOM risk, lifts free LLM rate-limit stalls. |
| **Tier 3: Production / Commercial SaaS** | Vercel Pro (\$20/user/mo) + Always-on Backend + >=2 GB AI Service (~\$15–\$30/mo) + Atlas Flex/Dedicated (\$10–\$60+/mo) + Qdrant Standard (usage-based ~\$25+/mo) + Upstash Fixed (\$10+/mo) + LLM token billing | **~\$80 – \$150+ / month** | Complies with Vercel commercial ToS, adds DB backups, high concurrency, HA, and predictable latency. |
