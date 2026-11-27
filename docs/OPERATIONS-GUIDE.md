# Operations Guide — Git-Analyzer

**Last Updated:** 2026-11-27

---

## 1. Service Topology & Ports

| Component | Dev Port | Prod Entry | Health Check |
| :--- | :--- | :--- | :--- |
| **Frontend (React + Vite / Nginx)** | `5173` | Vercel HTTPS / Nginx `:80` | `GET /` (HTTP 200) |
| **Backend API (Node.js + Express 5)** | `3001` | Render/Railway HTTPS / `:3001` | `GET /api/health` (`database: "connected"`) |
| **AI Service (Python + FastAPI)** | `8000` | Private/Protected HTTPS `:8000` | `GET /health` & `GET /api/v1/health` (`qdrant_connected: true`) |
| **MongoDB** | `27017` | MongoDB Atlas (`mongodb+srv://`) | Mongoose connection state `1` |
| **Qdrant** | `6333` / `local` | Qdrant Cloud (`:6333` HTTPS) | `client.get_collections()` |
| **Redis (Optional)** | `6379` | Upstash Redis (`rediss://`) | `pingRedis()` (`PONG`) |

---

## 2. Starting & Stopping Services

### Local Development (No Docker / Hybrid Mode)

1. Start **AI Service** (`ai-service/.env` configured with `QDRANT_URL=local` and `OPENROUTER_API_KEY` or `OLLAMA_BASE_URL`):
   ```powershell
   cd ai-service
   .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
2. Start **Backend API** (`backend/.env` configured with `MONGODB_URI`, `JWT_SECRET`, `AI_SERVICE_URL`):
   ```powershell
   cd backend
   npm run dev
   ```
3. Start **Frontend SPA**:
   ```powershell
   cd frontend
   npm run dev
   ```

### Full Docker Compose Production Stack

```bash
cp .env.example .env
# Edit .env with strong JWT_SECRET (32+ chars), TOKEN_ENCRYPTION_KEY (64 hex chars),
# AI_INTERNAL_SECRET, LLM_PROVIDER, and optional GitHub App secrets.
docker compose -f docker/docker-compose.yml up --build -d
docker compose -f docker/docker-compose.yml ps
docker compose -f docker/docker-compose.yml logs -f backend worker ai-service
```

---

## 3. Monitoring & Routine Health Verification

1. **API & DB Liveness:**
   ```bash
   curl -fsS https://<backend-host>/api/health
   # Expected: {"success":true,"data":{"status":"ok","database":"connected",...}}
   ```
2. **AI Service & Qdrant Liveness:**
   ```bash
   curl -fsS https://<ai-service-host>/health
   # Expected: {"status":"ok","qdrant_connected":true,"embedding_provider":"fastembed",...}
   ```
3. **Prevent Qdrant Cloud Free-Tier Auto-Suspension:** Free Qdrant Cloud clusters suspend after **7 days of zero activity** (and delete after 28 days). Schedule a lightweight external uptime ping (e.g., UptimeRobot every 1–6 hours against `GET /health`, or periodic weekly activity) if keeping a persistent demo online.

---

## 4. Incident Playbooks & Common Failures

| Symptom | Likely Cause | Diagnostic / Resolution |
| :--- | :--- | :--- |
| **Indexing stuck in `queued` or `indexing` indefinitely** | Backend crashed mid-job in in-process fallback mode, or BullMQ worker offline | Check backend logs; ensure Redis is up (or `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` in single-node deploy). Re-trigger indexing from UI (**Index `<branch>`** button, which passes `force: true`). |
| **`503 Redis job queue is unavailable`** | `NODE_ENV=production` without reachable `REDIS_URL` | Provide valid `REDIS_URL` (e.g., Upstash `rediss://...`) OR set `ALLOW_IN_PROCESS_QUEUE_FALLBACK=true` on a single backend instance. |
| **`503` / `403` from AI Service** | Missing/mismatched `AI_INTERNAL_SECRET` or Qdrant unreachable | Verify `AI_INTERNAL_SECRET` matches identically in `backend` and `ai-service`; check `GET /health` (`qdrant_connected`). |
| **OpenRouter returns 429 or empty response** | OpenRouter free-tier 50 RPD limit hit, upstream model rate-limit, or reasoning budget exhaustion | Check AI Service `httpx` logs; wait for daily reset, top up OpenRouter (`>=$10` lifetime raises `:free` RPD to 1,000), or switch `LLM_PROVIDER` / `LLM_MODEL`. |
| **GitHub 403 Rate Limit / 404 on Public Repo** | Unauthenticated `60 req/hr` shared IP quota exhausted | Configure `GITHUB_PUBLIC_TOKEN` (read-only PAT) in `backend` env to raise limit to `5,000 req/hr`. |
| **GitHub OAuth / App Install fails** | Missing `GITHUB_PRIVATE_KEY` formatting or wrong callback URL | In cloud PaaS, paste RSA key into `GITHUB_PRIVATE_KEY` with `\n` escapes and confirm `GITHUB_CALLBACK_URL=https://<backend>/api/github/callback` matches GitHub App settings. |
| **Backend crashes immediately in production** | Missing `JWT_SECRET` (<32 chars) or `TOKEN_ENCRYPTION_KEY` (!=64 hex chars) | Generate both using `openssl rand -hex 32` and add to backend environment variables. |

---

## 5. Secret Rotation Procedure

1. **`JWT_SECRET`:** Update env var and restart Backend. Existing sessions are immediately invalidated (`401`); users simply sign in again.
2. **`AI_INTERNAL_SECRET`:** Update `AI_INTERNAL_SECRET` on AI Service and Backend together during deploy.
3. **`TOKEN_ENCRYPTION_KEY`:** Changing this key makes existing encrypted `User.githubAccessToken` values undecryptable; users must click **Reconnect / Manage Repositories** in Settings to re-authorize OAuth tokens.
4. **`GITHUB_WEBHOOK_SECRET`:** Update simultaneously in GitHub App Settings and Backend env vars.
