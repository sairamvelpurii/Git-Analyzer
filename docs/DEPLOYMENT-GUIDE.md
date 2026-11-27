# Deployment Guide — Git-Analyzer

**Last Updated:** 2026-11-27  
**See Also:** [DEPLOYMENT-ARCHITECTURE.md](DEPLOYMENT-ARCHITECTURE.md), [OPERATIONS-GUIDE.md](OPERATIONS-GUIDE.md), [13-DEPLOYMENT-GUIDE.md](13-DEPLOYMENT-GUIDE.md) (detailed local Docker Compose & hybrid dev walkthrough).

This guide provides exact, step-by-step instructions for deploying `Git-Analyzer` across free/low-cost cloud providers (**Vercel**, **Render / Railway / Fly.io**, **MongoDB Atlas**, **Qdrant Cloud**, and **OpenRouter / Groq**) as well as self-hosted **Docker Compose**.

---

## Option 1: Cloud Deployment (Vercel + Render/Railway + Atlas + Qdrant Cloud)

### Step 1: Provision Databases & LLM Key

1. **MongoDB Atlas (M0 Free Tier, \$0):**
   - Create a free M0 cluster at [cloud.mongodb.com](https://cloud.mongodb.com).
   - Create a database user with read/write permissions and copy your `mongodb+srv://...` connection string.
   - Under **Network Access**, allow access from your backend host outbound IPs (for dynamic PaaS IPs such as Render/Railway free tiers, allow `0.0.0.0/0` with a strong database password).
2. **Qdrant Cloud (Free Tier, \$0 — 1 GB RAM / 4 GB Disk):**
   - Create a Free cluster at [cloud.qdrant.io](https://cloud.qdrant.io).
   - Copy the HTTPS cluster URL (`https://<cluster-id>.cloud.qdrant.io:6333`) and generate an API key (`QDRANT_API_KEY`).
   - *Note:* Do not use `QDRANT_URL=local` in cloud PaaS containers (ephemeral disks wipe vectors on spin-down).
3. **LLM API Key (Required for Cloud — Local Ollama Cannot Serve Cloud Hosts Directly):**
   - **OpenRouter:** Create an API key at [openrouter.ai](https://openrouter.ai) (`OPENROUTER_API_KEY`). Use `LLM_PROVIDER=openrouter`, `LLM_MODEL=openrouter/free`. *(Free accounts get 50 req/day; \$10+ all-time top-up increases free-model quota to 1,000 req/day.)*
   - **Or Groq:** Create a key at [console.groq.com](https://console.groq.com) (`GROQ_API_KEY`), set `LLM_PROVIDER=groq`, and pick a currently active Groq model (e.g., `openai/gpt-oss-20b`).
4. **(Optional) Upstash Redis (Free Tier, \$0):**
   - Create a Redis database at [console.upstash.com](https://console.upstash.com) and copy its `rediss://...` URL, **OR** set `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` on the Backend for single-instance demos without Redis.
5. **(Recommended) Read-Only GitHub Token for Public Repos:**
   - Generate a fine-grained or classic read-only `public_repo` GitHub token (`GITHUB_PUBLIC_TOKEN`) so shared PaaS outbound IPs are not blocked by GitHub's `60 req/hr` unauthenticated limit.

---

### Step 2: Generate Strong Security Secrets

Run locally in PowerShell or bash (generate separate random values for each):

```bash
openssl rand -hex 32
```

Generate three distinct 64-character hex secrets:
1. `JWT_SECRET`
2. `TOKEN_ENCRYPTION_KEY` (must be **exact 64 hex chars / 32 bytes**)
3. `AI_INTERNAL_SECRET` (shared identically between Backend and AI Service)

---

### Step 3: Deploy AI Service (`ai-service/`)

> **RAM Warning:** Empirical measurements show `fastembed` (`all-MiniLM-L6-v2`) peaks at ~`293 MB` WorkingSet / ~`525 MB` OS commit during embedding batches. Use a **>= 1 GB RAM** container (e.g., Railway Hobby or Fly.io 1 GB VM) for large repositories; 512 MB free containers (Render Free) only work safely on small repos or with `EMBEDDING_PROVIDER=hash_fallback` (for synthetic tests only).

1. Connect the GitHub repo in **Render**, **Railway**, or **Fly.io** (or import root `render.yaml` in Render Blueprints).
2. Configure:
   - **Root Directory:** `ai-service`
   - **Build Command:** `pip install --no-cache-dir -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/health`
3. Set environment variables:
   - `AI_INTERNAL_SECRET` = `<your-generated-internal-secret>`
   - `QDRANT_URL` = `https://<cluster-id>.cloud.qdrant.io:6333`
   - `QDRANT_API_KEY` = `<your-qdrant-api-key>`
   - `QDRANT_COLLECTION_NAME` = `code_embeddings`
   - `EMBEDDING_PROVIDER` = `fastembed`
   - `EMBEDDING_MODEL` = `sentence-transformers/all-MiniLM-L6-v2`
   - `EMBEDDING_DIMENSION` = `384`
   - `LLM_PROVIDER` = `openrouter`
   - `LLM_MODEL` = `openrouter/free`
   - `OPENROUTER_API_KEY` = `<your-openrouter-key>`
4. Wait for deploy and verify `GET https://<ai-service-domain>/health` returns `"qdrant_connected": true`.

---

### Step 4: Deploy Backend (`backend/`)

1. Create a Web Service on **Render** (Free for demo; Starter \$7/mo for always-on webhooks) or **Railway**:
   - **Root Directory:** `backend`
   - **Build Command:** `npm ci --omit=dev`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
2. Set environment variables:
   - `NODE_ENV` = `production`
   - `PORT` = `3001` (or platform `$PORT`)
   - `MONGODB_URI` = `<atlas-mongodb-srv-uri>`
   - `JWT_SECRET` = `<generated-jwt-secret>`
   - `JWT_EXPIRES_IN` = `7d`
   - `TOKEN_ENCRYPTION_KEY` = `<generated-64-hex-key>`
   - `AI_SERVICE_URL` = `https://<ai-service-domain>`
   - `AI_INTERNAL_SECRET` = `<exact-same-internal-secret>`
   - `ALLOW_IN_PROCESS_QUEUE_FALLBACK` = `true` *(set `false` if providing `REDIS_URL`)*
   - `GITHUB_PUBLIC_TOKEN` = `<optional-readonly-pat>`
   - `CORS_ORIGIN` = `https://<your-vercel-app>.vercel.app` *(update right after Vercel deploy)*
   - `FRONTEND_URL` = `https://<your-vercel-app>.vercel.app`
3. Verify `GET https://<backend-domain>/api/health` returns `"database": "connected"`.

---

### Step 5: Deploy Frontend (`frontend/`) on Vercel

1. Import the GitHub repository in [vercel.com](https://vercel.com).
2. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - `frontend/vercel.json` is already included to rewrite SPA routes (`/* -> /index.html`).
3. Set Environment Variable:
   - `VITE_API_URL` = `https://<backend-domain>/api`
4. Deploy and copy your `https://<your-vercel-app>.vercel.app` URL.
5. **Update Backend `CORS_ORIGIN` and `FRONTEND_URL`** (and AI Service `OPENROUTER_APP_URL`) with the exact Vercel URL, then redeploy/restart Backend.

---

### Step 6: (Optional) Configure GitHub App for Private Repos & Webhooks

1. On GitHub, go to **Settings -> Developer settings -> GitHub Apps -> New GitHub App**.
2. Set:
   - **Homepage URL:** `https://<your-vercel-app>.vercel.app`
   - **Callback URL:** `https://<backend-domain>/api/github/callback`
   - **Setup URL:** `https://<backend-domain>/api/github/callback`
   - **Webhook URL:** `https://<backend-domain>/api/webhooks/github`
   - **Webhook Secret:** `<generated-webhook-secret>`
3. Grant **Repository permissions**: `Contents: Read-only`, `Metadata: Read-only`, `Pull requests: Read & write` (or Read-only if disabling GitHub comment publishing). Subscribe to `Pull request` and `Push` events.
4. Set `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_CALLBACK_URL`, and `GITHUB_PRIVATE_KEY` (with `\n` newlines) in Backend env vars.

---

## Option 2: Self-Hosted Full Stack via Docker Compose

See [13-DEPLOYMENT-GUIDE.md](13-DEPLOYMENT-GUIDE.md) for the full Docker Compose guide (`docker/docker-compose.yml` + Nginx reverse proxy + local Ollama + Redis + Qdrant + MongoDB).

```bash
cp .env.example .env
# Edit .env with strong JWT_SECRET, TOKEN_ENCRYPTION_KEY, AI_INTERNAL_SECRET, etc.
docker compose -f docker/docker-compose.yml up --build -d
```

---

## Post-Deployment Verification Checklist

1. Visit `https://<vercel-app>/` -> confirm landing page loads with 0 console errors.
2. Refresh `https://<vercel-app>/login` -> confirm `vercel.json` SPA rewrite serves 200 OK (not 404).
3. Register a new test account -> confirm `201 Created` in Network tab (MongoDB Atlas write).
4. Paste `https://github.com/sindresorhus/is` in **Connect Repository** -> monitor indexing until `completed`.
5. Ask a question in **AI Chat** -> confirm streamed response, grounded file/line citations, and click a citation to open **File Explorer** at the highlighted line range.
6. Open **Pull Requests**, sync PRs, click **Analyze PR**, and verify structured review findings and `.md` export.
