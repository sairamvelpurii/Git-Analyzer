# 13 — Deployment Guide

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers learning full-stack + AI engineering, contributors, and AI agents  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `01-PRODUCT-REQUIREMENTS.md`, `02-SYSTEM-ARCHITECTURE.md`

---

## Overview

The **AI Codebase & Pull Request Analyzer** runs as a **three-service application** (React SPA frontend, Node.js/Express API + BullMQ workers, and Python/FastAPI AI service) backed by **three stateful infrastructure services** (MongoDB, Redis, and Qdrant) plus an **LLM provider** (Ollama locally or Groq in the cloud).

Because coordinating six processes manually can feel overwhelming, this guide walks through two clean paths:

1. **Local Development Setup (Hybrid):** Run MongoDB, Redis, and Qdrant in Docker via `docker/docker-compose.dev.yml`, run Ollama natively on your machine (for direct GPU/Apple Silicon acceleration), and run `frontend`, `backend`, and `ai-service` with hot-reload in separate terminals.
2. **Containerized Production Setup:** Run the entire stack — including Nginx reverse proxy, built React static assets, Node.js API, Python AI service, and all databases — via `docker/docker-compose.yml`.

See `02-SYSTEM-ARCHITECTURE.md` for a detailed breakdown of how each service communicates across ports and internal networks.

```mermaid
flowchart LR
    User["Developer / Browser"] -->|":80 / :443"| Nginx["Nginx Reverse Proxy"]
    GitHub["GitHub Webhooks"] -->|":443 /api/webhooks/github"| Nginx

    subgraph DockerNetwork["Docker Network: git-analyzer-net"]
        Nginx -->|"/"| Frontend["Frontend (Nginx SPA :80)"]
        Nginx -->|"/api/*"| Backend["Backend (Node.js/Express :3001)"]
        Backend -->|"Mongoose"| MongoDB[("MongoDB :27017")]
        Backend -->|"BullMQ"| Redis[("Redis :6379")]
        Backend -->|"Internal HTTP"| AIService["AI Service (FastAPI :8000)"]
        AIService -->|"gRPC/HTTP"| Qdrant[("Qdrant :6333")]
    end

    AIService -->|"Local (host.docker.internal:11434)"| Ollama["Ollama (llama3.2)"]
    AIService -.->|"Optional Cloud HTTPS"| Groq["Groq API"]
    Backend <-->|"Octokit / GitHub App API"| GitHub
```

---

## 1. Local Development Setup

### Prerequisites

Install the following tools before starting:

| Tool | Minimum Version | Why It Is Needed | Verification Command |
| :--- | :--- | :--- | :--- |
| **Node.js (LTS)** | `18.x` (recommended `20.x`) | Runs the Express backend, BullMQ workers, and Vite frontend build | `node -v && npm -v` |
| **Python** | `3.10+` (recommended `3.11`) | Runs the FastAPI AI service, LangChain, and embedding models | `python --version` |
| **Docker & Docker Compose** | Docker `24+` / Compose `v2+` | Runs MongoDB, Redis, and Qdrant cleanly without host installation | `docker --version && docker compose version` |
| **Git** | `2.35+` | Clones the repository and manages branches | `git --version` |
| **Ollama** | Latest | Runs open-weight LLMs (e.g., `llama3.2`) locally for free | `ollama --version` |

> **Windows Note:** On Windows, install **Docker Desktop** with the WSL 2 backend enabled. All `docker compose` commands work identically in PowerShell and WSL terminals.

---

### Quick Start

Follow these eight steps in order to boot the entire stack locally.

#### Step 1: Clone the Repository

```bash
git clone https://github.com/<your-username>/Git-Analyzer.git
cd Git-Analyzer
```

#### Step 2: Configure Environment Variables

Copy the example environment file at the repository root (and service directories if present) and fill in your secrets and GitHub App credentials:

```bash
# macOS / Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

If your local setup uses per-service `.env` files during development (when running outside Docker), copy or symlink the relevant keys into `backend/.env`, `ai-service/.env`, and `frontend/.env` as well:

```bash
cp backend/.env.example backend/.env
cp ai-service/.env.example ai-service/.env
```

Generate a strong random `JWT_SECRET` (at least 32 characters):

```bash
# macOS / Linux / Git Bash
openssl rand -hex 32

# PowerShell
-join ((48..57) + (97..102) | Get-Random -Count 64 | ForEach-Object {[char]$_})
```

Place your GitHub App private key `.pem` file (downloaded from **GitHub Settings → Developer settings → GitHub Apps**) inside `backend/` (e.g., `backend/github-private-key.pem`) and make sure `*.pem` is listed in `.gitignore`.

#### Step 3: Start Infrastructure Services (MongoDB, Redis, Qdrant)

Start only the stateful databases in Docker while keeping app code local for fast hot-reloading:

```bash
docker compose -f docker/docker-compose.dev.yml up -d
```

*(If you are using legacy Docker Compose v1, run `docker-compose -f docker/docker-compose.dev.yml up -d`.)*

Verify all three containers are healthy:

```bash
docker compose -f docker/docker-compose.dev.yml ps
```

Expected output shows `mongodb`, `redis`, and `qdrant` with status `Up (healthy)`.

#### Step 4: Install Ollama and Pull the Primary Model

Download Ollama from [https://ollama.com](https://ollama.com), ensure the Ollama daemon is running, and pull the default model (`llama3.2`):

```bash
ollama pull llama3.2
```

Test that Ollama responds on port `11434`:

```bash
curl http://localhost:11434/api/tags
```

You should see `llama3.2` listed in the JSON `models` array.

#### Step 5: Start the Backend (Node.js + Express + BullMQ Workers)

Open **Terminal 1**:

```bash
cd backend
npm install
npm run dev
```

Verify the API server is listening on `http://localhost:3001`:

```bash
curl http://localhost:3001/health
```

> **Note on Workers:** In development, `npm run dev` starts the Express server (`src/app.js`) and registers BullMQ workers (`src/workers/`) either in-process or via `concurrently`. Check `backend/package.json` — if your setup runs workers as a separate script, open an extra terminal and run `npm run worker:dev`.

#### Step 6: Start the AI Service (Python + FastAPI)

Open **Terminal 2** and create an isolated Python virtual environment so dependencies do not conflict with your global Python packages:

```bash
cd ai-service

# Create and activate virtual environment
python -m venv .venv

# macOS / Linux
source .venv/bin/activate

# Windows (PowerShell)
.venv\Scripts\Activate.ps1

# Install Python dependencies
pip install -r requirements.txt

# Start FastAPI with auto-reload
uvicorn app.main:app --reload --port 8000
```

> **First-Boot Model Download:** The first time `ai-service` starts (or runs its first embedding call), `sentence-transformers` downloads `all-MiniLM-L6-v2` (~90 MB) into your local Hugging Face cache (`~/.cache/huggingface`). Subsequent startups take only a couple of seconds.

Verify the AI service is healthy and inspect interactive OpenAPI docs at `http://localhost:8000/docs`:

```bash
curl http://localhost:8000/health
```

#### Step 7: Start the Frontend (React + Vite)

Open **Terminal 3**:

```bash
cd frontend
npm install
npm run dev
```

#### Step 8: Open the Application

Visit **[http://localhost:5173](http://localhost:5173)** in your browser.

If you want to receive live GitHub webhooks on your local machine during development, forward a public tunnel URL (such as [smee.io](https://smee.io) or `ngrok http 3001`) to `http://localhost:3001/api/webhooks/github`.

---

### Environment Variables

Below is the complete `.env` template followed by a detailed reference for every variable.

```dotenv
# =============================================================================
# AI Codebase & Pull Request Analyzer — Environment Configuration
# =============================================================================

# --- JWT Authentication (Backend) ---
JWT_SECRET=your-secret-key-min-32-chars            # Required
JWT_EXPIRY=15m                                      # Optional, default: 15m

# --- MongoDB (Backend) ---
MONGODB_URI=mongodb://localhost:27017/git-analyzer  # Required

# --- Redis / BullMQ (Backend) ---
REDIS_URL=redis://localhost:6379                    # Required

# --- Qdrant Vector Database (AI Service) ---
QDRANT_URL=http://localhost:6333                    # Required

# --- GitHub App Integration (Backend) ---
GITHUB_APP_ID=123456                                # Required
GITHUB_PRIVATE_KEY_PATH=./github-private-key.pem    # Required
GITHUB_CLIENT_ID=Iv1.xxx                            # Required
GITHUB_CLIENT_SECRET=xxx                            # Required
GITHUB_WEBHOOK_SECRET=xxx                           # Required

# --- LLM Configuration (AI Service) ---
LLM_PROVIDER=ollama                                 # Required: ollama | groq
LLM_MODEL=llama3.2                                  # Optional
OLLAMA_BASE_URL=http://localhost:11434              # Required if provider=ollama
GROQ_API_KEY=gsk_xxx                                # Required if provider=groq

# --- Service-to-Service URLs ---
AI_SERVICE_URL=http://localhost:8000                # Required (Backend -> AI Service)

# --- Frontend (Vite Build/Dev) ---
VITE_API_URL=http://localhost:3001                  # Required (Frontend -> Backend)
```

#### Variable-by-Variable Reference

| Variable | Consumed By | Required? | Default / Example | Description |
| :--- | :--- | :--- | :--- | :--- |
| `JWT_SECRET` | `backend` | **Required** | `9f3c...` (min 32 chars) | Secret key used to sign and verify user session JWTs (HS256). Must be long, random, and identical across all backend replicas. |
| `JWT_EXPIRY` | `backend` | Optional | `15m` | Access token lifetime (e.g., `15m`, `1h`, `7d`). Shorter lifetimes limit exposure if a token leaks. |
| `MONGODB_URI` | `backend` | **Required** | `mongodb://localhost:27017/git-analyzer` | MongoDB connection string for Mongoose. In Docker Compose, the host becomes `mongodb`; in Atlas, use `mongodb+srv://...`. |
| `REDIS_URL` | `backend` | **Required** | `redis://localhost:6379` | Redis connection URL used by BullMQ queues and workers (`repo-indexing`, `pr-analysis`). In Docker Compose, use `redis://redis:6379`. |
| `QDRANT_URL` | `ai-service` | **Required** | `http://localhost:6333` | Base HTTP/REST URL for Qdrant vector operations on the `code_embeddings` collection. In Docker Compose, use `http://qdrant:6333`. |
| `GITHUB_APP_ID` | `backend` | **Required** | `123456` | Numeric App ID from your GitHub App settings page. Used by Octokit to authenticate as the GitHub App. |
| `GITHUB_PRIVATE_KEY_PATH` | `backend` | **Required** | `./github-private-key.pem` | Filesystem path (relative to `backend/` or absolute in container) to the RSA `.pem` private key downloaded from GitHub. |
| `GITHUB_CLIENT_ID` | `backend` | **Required** | `Iv1.8a61f9b3a7aba766` | OAuth Client ID of the GitHub App, used during user sign-in / GitHub OAuth callback exchange. |
| `GITHUB_CLIENT_SECRET` | `backend` | **Required** | `a1b2c3d4...` | OAuth Client Secret of the GitHub App, paired with `GITHUB_CLIENT_ID` to exchange authorization codes for user tokens. |
| `GITHUB_WEBHOOK_SECRET` | `backend` | **Required** | `whsec_...` | Shared secret configured in your GitHub App webhook settings; used to verify `X-Hub-Signature-256` HMAC-SHA256 headers on `POST /api/webhooks/github`. |
| `LLM_PROVIDER` | `ai-service` | **Required** | `ollama` | Selects the active LLM backend in `app/services/llm_provider.py`. Supported values: `ollama` (local), `openrouter` (free & cloud models), or `groq` (hosted API). |
| `LLM_MODEL` | `ai-service` | Optional | `llama3.2` | Model identifier passed to the active provider (e.g., `llama3.2` or `qwen2.5-coder:7b` for Ollama; `llama-3.1-8b-instant` or `llama-3.3-70b-versatile` for Groq). |
| `OLLAMA_BASE_URL` | `ai-service` | Conditional | `http://localhost:11434` | **Required when `LLM_PROVIDER=ollama`.** URL where the Ollama server listens. Inside Docker on Mac/Windows/Linux (with `extra_hosts`), use `http://host.docker.internal:11434`. |
| `GROQ_API_KEY` | `ai-service` | Conditional | `gsk_...` | **Required when `LLM_PROVIDER=groq`.** API key created at [console.groq.com](https://console.groq.com). |
| `AI_SERVICE_URL` | `backend` | **Required** | `http://localhost:8000` | Internal HTTP base URL the Node.js backend uses to reach the FastAPI service. In Docker Compose, use `http://ai-service:8000`. |
| `VITE_API_URL` | `frontend` | **Required** | `http://localhost:3001` | Public URL of the Node.js backend API baked into the React bundle at build time by Vite. In production behind Nginx reverse proxy, set to `/api` or `https://yourdomain.com`. |

> **Important Vite Rule:** Variables prefixed with `VITE_` are embedded **at build time** into static JavaScript files, not read at runtime by Nginx. Any value placed in `VITE_*` is visible in the browser — **never** put secrets (`JWT_SECRET`, `GROQ_API_KEY`, `GITHUB_CLIENT_SECRET`) in `VITE_*` variables.

---

## 2. Docker Compose Setup

### Development (`docker/docker-compose.dev.yml`)

The development Compose file runs **only** the stateful databases (`mongodb`, `redis`, `qdrant`) with ports exposed to `localhost` and persistent named volumes so your indexed repositories and chat history survive container restarts.

```yaml
# docker/docker-compose.dev.yml
name: git-analyzer-dev

services:
  mongodb:
    image: mongo:7.0
    container_name: git-analyzer-mongodb-dev
    restart: unless-stopped
    ports:
      - "27017:27017"
    environment:
      MONGO_INITDB_DATABASE: git-analyzer
    volumes:
      - mongo_dev_data:/data/db
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 15s

  redis:
    image: redis:7.2-alpine
    container_name: git-analyzer-redis-dev
    restart: unless-stopped
    ports:
      - "6379:6379"
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redis_dev_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5

  qdrant:
    image: qdrant/qdrant:v1.12.1
    container_name: git-analyzer-qdrant-dev
    restart: unless-stopped
    ports:
      - "6333:6333" # REST API & Web Dashboard (http://localhost:6333/dashboard)
      - "6334:6334" # gRPC API
    volumes:
      - qdrant_dev_data:/qdrant/storage
    healthcheck:
      test: ["CMD-SHELL", "bash -c 'exec 3<>/dev/tcp/127.0.0.1/6333 && echo -e \"GET /healthz HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n\" >&3 && grep -q \"200 OK\" <&3'"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 10s

volumes:
  mongo_dev_data:
  redis_dev_data:
  qdrant_dev_data:
```

Useful development commands:

```bash
# Start all dev databases in background
docker compose -f docker/docker-compose.dev.yml up -d

# Tail logs from all containers
docker compose -f docker/docker-compose.dev.yml logs -f

# Stop containers (preserves data in volumes)
docker compose -f docker/docker-compose.dev.yml down

# Stop containers AND wipe all local database data (fresh reset)
docker compose -f docker/docker-compose.dev.yml down -v
```

---

### Production (`docker/docker-compose.yml`)

The production Compose file builds and runs the full stack on a shared isolated Docker bridge network (`git-analyzer-net`). Notice that **only Nginx** exposes ports (`80` and `443`) to the host; `backend`, `ai-service`, `mongodb`, `redis`, and `qdrant` communicate strictly over the internal Docker network.

```yaml
# docker/docker-compose.yml
name: git-analyzer-prod

services:
  mongodb:
    image: mongo:7.0
    container_name: git-analyzer-mongodb
    restart: unless-stopped
    environment:
      MONGO_INITDB_DATABASE: git-analyzer
    volumes:
      - mongo_data:/data/db
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 20s

  redis:
    image: redis:7.2-alpine
    container_name: git-analyzer-redis
    restart: unless-stopped
    command: ["redis-server", "--appendonly", "yes"]
    volumes:
      - redis_data:/data
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5

  qdrant:
    image: qdrant/qdrant:v1.12.1
    container_name: git-analyzer-qdrant
    restart: unless-stopped
    volumes:
      - qdrant_data:/qdrant/storage
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD-SHELL", "bash -c 'exec 3<>/dev/tcp/127.0.0.1/6333 && echo -e \"GET /healthz HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n\" >&3 && grep -q \"200 OK\" <&3'"]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 15s

  ai-service:
    build:
      context: ../ai-service
      dockerfile: Dockerfile
    container_name: git-analyzer-ai-service
    restart: unless-stopped
    env_file:
      - ../.env
    environment:
      QDRANT_URL: http://qdrant:6333
      LLM_PROVIDER: ${LLM_PROVIDER:-ollama}
      LLM_MODEL: ${LLM_MODEL:-llama3.2}
      OLLAMA_BASE_URL: ${OLLAMA_BASE_URL:-http://host.docker.internal:11434}
      GROQ_API_KEY: ${GROQ_API_KEY:-}
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - hf_cache:/root/.cache/huggingface
    depends_on:
      qdrant:
        condition: service_healthy
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"]
      interval: 20s
      timeout: 5s
      retries: 5
      start_period: 30s

  backend:
    build:
      context: ../backend
      dockerfile: Dockerfile
    container_name: git-analyzer-backend
    restart: unless-stopped
    env_file:
      - ../.env
    environment:
      NODE_ENV: production
      PORT: 3001
      MONGODB_URI: mongodb://mongodb:27017/git-analyzer
      REDIS_URL: redis://redis:6379
      AI_SERVICE_URL: http://ai-service:8000
      GITHUB_PRIVATE_KEY_PATH: /run/secrets/github-private-key.pem
    volumes:
      - ../backend/github-private-key.pem:/run/secrets/github-private-key.pem:ro
    depends_on:
      mongodb:
        condition: service_healthy
      redis:
        condition: service_healthy
      ai-service:
        condition: service_healthy
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:3001/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 15s
      timeout: 5s
      retries: 5
      start_period: 20s

  frontend:
    build:
      context: ../frontend
      dockerfile: Dockerfile
      args:
        VITE_API_URL: ${VITE_API_URL:-}
    container_name: git-analyzer-frontend
    restart: unless-stopped
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:80/ > /dev/null || exit 1"]
      interval: 15s
      timeout: 5s
      retries: 3

  nginx:
    image: nginx:1.27-alpine
    container_name: git-analyzer-nginx
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/conf.d/default.conf:ro
      - ./nginx/certs:/etc/nginx/certs:ro
    depends_on:
      frontend:
        condition: service_healthy
      backend:
        condition: service_healthy
    networks:
      - git-analyzer-net
    healthcheck:
      test: ["CMD-SHELL", "wget -qO- http://127.0.0.1:80/nginx-health > /dev/null || exit 1"]
      interval: 15s
      timeout: 5s
      retries: 3

networks:
  git-analyzer-net:
    driver: bridge

volumes:
  mongo_data:
  redis_data:
  qdrant_data:
  hf_cache:
```

#### Nginx Reverse Proxy Configuration (`docker/nginx/nginx.conf`)

This configuration terminates client HTTP/HTTPS traffic on ports `80`/`443`, routes `/api/*` requests to the Express backend (with extended read timeouts so synchronous RAG queries do not time out at Nginx's 60-second default), and forwards all other routes to the React SPA container.

```nginx
# docker/nginx/nginx.conf

upstream backend_upstream {
    server backend:3001;
}

upstream frontend_upstream {
    server frontend:80;
}

server {
    listen 80;
    server_name _;

    # Health endpoint for Docker Compose healthcheck
    location = /nginx-health {
        access_log off;
        return 200 "healthy\n";
        add_header Content-Type text/plain;
    }

    # Increase body size for large webhook payloads
    client_max_body_size 10m;

    # Proxy API and GitHub webhooks to Node.js backend
    location /api/ {
        proxy_pass http://backend_upstream;
        proxy_http_version 1.1;

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Extended timeout for local Ollama RAG responses
        proxy_connect_timeout 10s;
        proxy_send_timeout 120s;
        proxy_read_timeout 120s;
    }

    # Serve React SPA for all frontend routes
    location / {
        proxy_pass http://frontend_upstream;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

Launch the production stack:

```bash
docker compose -f docker/docker-compose.yml --env-file .env up -d --build
```

---

## 3. Dockerfile for Each Service

### Frontend (`frontend/Dockerfile`)

Uses a **multi-stage build**: Stage 1 compiles TypeScript and bundles Vite assets using Node.js; Stage 2 copies only the static `dist/` output into a tiny `nginx:alpine` image (~45 MB total instead of ~1 GB).

```dockerfile
# frontend/Dockerfile

# ---------- Stage 1: Build React + TypeScript SPA ----------
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency manifests first for Docker layer caching
COPY package*.json ./
RUN npm ci

# Copy source code and build static bundle
COPY . .

# Vite bakes VITE_* variables at build time.
# Empty string / same-origin works cleanly when served behind Nginx reverse proxy.
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build

# ---------- Stage 2: Serve Static Assets via Nginx ----------
FROM nginx:1.27-alpine AS runner

# Configure Nginx for SPA client-side routing (React Router fallback to index.html)
RUN printf 'server {\n\
  listen 80;\n\
  server_name _;\n\
  root /usr/share/nginx/html;\n\
  index index.html;\n\
\n\
  location /assets/ {\n\
    expires 1y;\n\
    add_header Cache-Control "public, immutable";\n\
  }\n\
\n\
  location / {\n\
    try_files $uri $uri/ /index.html;\n\
  }\n\
}\n' > /etc/nginx/conf.d/default.conf

COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
```

---

### Backend (`backend/Dockerfile`)

Installs only production npm dependencies (`npm ci --omit=dev`), runs as a non-root `node` user for container security, and exposes port `3001`.

```dockerfile
# backend/Dockerfile

FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

# Copy dependency manifests and install production-only packages
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source
COPY src ./src

# Drop root privileges
RUN chown -R node:node /app
USER node

EXPOSE 3001

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://localhost:3001/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/app.js"]
```

> **Note:** If your BullMQ workers run in a separate entrypoint (e.g., `node src/workers/index.js`), you can reuse this exact same image in `docker-compose.yml` for a dedicated `worker` service by overriding `command: ["node", "src/workers/index.js"]`.

---

### AI Service (`ai-service/Dockerfile`)

Uses `python:3.11-slim`, installs dependencies without pip cache to keep image size small, **pre-downloads the `all-MiniLM-L6-v2` embedding model** during image build (so cold starts do not stall waiting on Hugging Face), and runs Uvicorn.

```dockerfile
# ai-service/Dockerfile

FROM python:3.11-slim AS runner

WORKDIR /app

# Prevent Python from buffering stdout/stderr or writing .pyc files
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/app/.cache/huggingface

# System dependencies needed by tree-sitter / native Python wheels
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies first for layer caching
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download the default embedding model (384 dimensions) into the image
# so container startup is fast and works offline.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"

# Copy FastAPI application code
COPY app ./app

# Run as non-root user
RUN useradd --create-home --shell /bin/bash appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=20s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

---

## 4. Free-Tier Hosting Options

While the project is designed to run completely locally at zero cost, you can also deploy a live demo using free-tier cloud providers. Keep in mind that free cloud tiers introduce **sleep timers, strict RAM limits, and no GPUs**.

| Service | Free Tier Option | Limitations |
| :--- | :--- | :--- |
| **Frontend** | Vercel, Netlify, Cloudflare Pages | Fine for SPAs; generous bandwidth limits and automatic HTTPS |
| **Backend** | Railway (500hrs), Render (750hrs), Fly.io | Sleep on inactivity (15–50s cold-start wakeup); limited RAM (512 MB); free web services may not allow separate always-on BullMQ worker processes |
| **AI Service** | Railway, Render | May not have GPU, **Ollama won't work** (free containers have 512 MB RAM and no GPU, whereas `llama3.2` needs ~2–4 GB RAM) |
| **MongoDB** | MongoDB Atlas Free (512 MB) | Shared cluster (`M0`), limited concurrent connections, no dedicated backups |
| **Redis** | Redis Cloud Free (30 MB) | Small 30 MB cap — sufficient for BullMQ job metadata if completed jobs are pruned (`removeOnComplete: true`) |
| **Qdrant** | Qdrant Cloud Free (1 GB) | Limited storage (~1 GB cluster), sleeps after extended inactivity on free tier |
| **LLM** | Groq free tier | Rate limited (requests/minute and tokens/minute caps); requires switching `LLM_PROVIDER=groq` and setting `GROQ_API_KEY` |

### Cloud Deployment Caveats & Recommendation

- **Switching LLM for Cloud Deploys:** Because Ollama cannot run inside a 512 MB free-tier container, set `LLM_PROVIDER=groq` and `LLM_MODEL=llama-3.1-8b-instant` (or `llama-3.3-70b-versatile`) with your `GROQ_API_KEY` when deploying `ai-service` to Render or Railway.
- **Embedding Model RAM Budget:** Loading `all-MiniLM-L6-v2` with PyTorch on CPU consumes ~350–450 MB of RAM. On a 512 MB free tier container, set `uvicorn --workers 1` and monitor memory closely to avoid `OOMKilled` crashes.
- **Recommendation:** **Keep everything local via Docker for development.** Local Docker + Ollama gives you unlimited tokens, zero rate limits, zero cold starts, full privacy for your source code, and complete control over all databases. Cloud deployment is optional and best saved for sharing a portfolio demo.

---

## 5. GitHub Actions CI/CD

Create `.github/workflows/ci.yml` to automatically lint, test all three services, and verify that Docker images build cleanly on every push to `main` and every pull request.

```yaml
# .github/workflows/ci.yml
name: CI Pipeline

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  lint:
    name: Lint Frontend, Backend & AI Service
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"
          cache: "npm"
          cache-dependency-path: |
            frontend/package-lock.json
            backend/package-lock.json

      - name: Lint Frontend
        working-directory: frontend
        run: |
          npm ci
          npm run lint

      - name: Typecheck Frontend
        working-directory: frontend
        run: npx tsc --noEmit

      - name: Lint Backend
        working-directory: backend
        run: |
          npm ci
          npm run lint

      - name: Setup Python 3.11
        uses: actions/setup-python@v5
        with:
          python-version: "3.11"
          cache: "pip"
          cache-dependency-path: ai-service/requirements.txt

      - name: Lint AI Service (ruff)
        working-directory: ai-service
        run: |
          pip install ruff
          ruff check app/

  test-frontend:
    name: Test Frontend
    runs-on: ubuntu-latest
    needs: lint
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"
          cache: "npm"
          cache-dependency-path: frontend/package-lock.json

      - name: Install & Test Frontend
        working-directory: frontend
        run: |
          npm ci
          npm test -- --run

      - name: Verify Production Build
        working-directory: frontend
        env:
          VITE_API_URL: http://localhost:3001
        run: npm run build

  test-backend:
    name: Test Backend
    runs-on: ubuntu-latest
    needs: lint
    services:
      mongodb:
        image: mongo:7.0
        ports:
          - 27017:27017
      redis:
        image: redis:7.2-alpine
        ports:
          - 6379:6379
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"
          cache: "npm"
          cache-dependency-path: backend/package-lock.json

      - name: Install & Test Backend
        working-directory: backend
        env:
          NODE_ENV: test
          JWT_SECRET: ci-test-secret-key-minimum-32-characters
          MONGODB_URI: mongodb://localhost:27017/git-analyzer-test
          REDIS_URL: redis://localhost:6379
          AI_SERVICE_URL: http://localhost:8000
          GITHUB_APP_ID: "123456"
          GITHUB_CLIENT_ID: test_client_id
          GITHUB_CLIENT_SECRET: test_client_secret
          GITHUB_WEBHOOK_SECRET: test_webhook_secret
        run: |
          npm ci
          npm test

  test-ai-service:
    name: Test AI Service
    runs-on: ubuntu-latest
    needs: lint
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Python 3.11
        uses: actions/setup-python@v5
        with:
          python-version: "3.11"
          cache: "pip"
          cache-dependency-path: ai-service/requirements.txt

      - name: Install & Test AI Service
        working-directory: ai-service
        env:
          QDRANT_URL: http://localhost:6333
          LLM_PROVIDER: ollama
          OLLAMA_BASE_URL: http://localhost:11434
        run: |
          pip install -r requirements.txt pytest pytest-asyncio httpx
          pytest -v

  build-docker:
    name: Build Docker Images
    runs-on: ubuntu-latest
    needs: [test-frontend, test-backend, test-ai-service]
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Build Frontend, Backend & AI Service Images
        run: |
          docker build -t git-analyzer-frontend:ci ./frontend
          docker build -t git-analyzer-backend:ci ./backend
          docker build -t git-analyzer-ai-service:ci ./ai-service
```

---

## 6. Production Considerations

When moving beyond local development to a real server or VM (e.g., an Ubuntu VPS running Docker Compose), address these six operational areas:

### 1. HTTPS Configuration
- GitHub Apps require an **HTTPS** webhook URL in production and refuse unencrypted HTTP endpoints for OAuth callbacks outside `localhost`.
- Obtain free TLS certificates via **Let's Encrypt (`certbot`)**, mount `/etc/letsencrypt` into `docker/nginx/certs`, and configure Nginx to redirect HTTP (`80`) to HTTPS (`443`) with TLS 1.2/1.3 enabled:

```nginx
server {
    listen 80;
    server_name analyzer.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name analyzer.example.com;

    ssl_certificate     /etc/nginx/certs/fullchain.pem;
    ssl_certificate_key /etc/nginx/certs/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    # ... include /api/ and / location blocks
}
```

### 2. Environment Variable Management
- **Never commit** `.env` files or `github-private-key.pem` to Git (verify both are in `.gitignore`).
- On servers, store secrets with restricted file permissions (`chmod 600 .env github-private-key.pem`) or inject them via a secrets manager (AWS Secrets Manager, Doppler, Infisical, or GitHub Actions encrypted secrets).
- Rotate `JWT_SECRET`, `GITHUB_CLIENT_SECRET`, and `GITHUB_WEBHOOK_SECRET` immediately if a developer leaves or a key is exposed.

### 3. Database Backups
Back up all three stateful stores regularly — losing Qdrant without MongoDB (or vice versa) creates inconsistent repository indexing states:

- **MongoDB:** Schedule daily `mongodump` backups off-server:
  ```bash
  docker exec git-analyzer-mongodb mongodump --db git-analyzer --archive=/tmp/backup-$(date +%F).gz --gzip
  docker cp git-analyzer-mongodb:/tmp/backup-$(date +%F).gz ./backups/
  ```
- **Qdrant:** Use Qdrant's built-in snapshot API for the `code_embeddings` collection:
  ```bash
  curl -X POST http://localhost:6333/collections/code_embeddings/snapshots
  ```
- **Redis:** Enabled with `--appendonly yes` (AOF persistence) in `docker-compose.yml` so queued BullMQ jobs survive container restarts.

### 4. Log Aggregation
- Emit **structured JSON logs** from both `backend` (e.g., `pino` or `winston`) and `ai-service` (Python `logging` with JSON formatter), including a `request_id` or `job_id` so you can trace a single request across Node.js -> BullMQ -> FastAPI.
- Configure Docker log rotation so container logs do not fill the host disk:
  ```yaml
  logging:
    driver: "json-file"
    options:
      max-size: "20m"
      max-file: "5"
  ```
- For multi-host or long-term retention, ship container logs to **Grafana Loki + Promtail** or a hosted log drain.

### 5. Monitoring
Track four key health signals:
- **Liveness / Readiness:** Poll `/health` on `backend` (`:3001/health`) and `ai-service` (`:8000/health`), plus `/nginx-health`.
- **BullMQ Queue Health:** Monitor waiting, active, delayed, and **failed** job counts in `repo-indexing` and `pr-analysis` (using Bull Board or Prometheus metrics).
- **Qdrant Collection Metrics:** Watch vector count, disk usage, and query latency on `code_embeddings`.
- **LLM Latency & Error Rate:** Alert if Ollama/Groq response times spike or rate-limit (`429`) errors increase.

### 6. Scaling Considerations
- **Separate API and Workers:** Under load, split Express (`src/app.js`) from BullMQ workers (`src/workers/`) into separate containers so CPU-heavy repo cloning/chunking never slows down user API requests.
- **Horizontal Scaling:** Both `backend` (JWT is stateless) and `ai-service` (stateless FastAPI) can scale horizontally behind Nginx/load balancers (`docker compose up -d --scale backend=2`).
- **Vector Memory Sizing:** For `all-MiniLM-L6-v2` (384 float32 dimensions ≈ 1.5 KB per vector + HNSW index overhead), 1 million code chunks require roughly **2–3 GB RAM** in Qdrant. Enable Qdrant `on_disk: true` payloads or scalar quantization if indexing dozens of large monorepos.
- **LLM Bottleneck:** Local Ollama processes requests sequentially or with small concurrency (`OLLAMA_NUM_PARALLEL`). Keep BullMQ worker concurrency conservative (e.g., `concurrency: 2`) when using local Ollama, and increase concurrency only when backed by Groq or a GPU inference cluster.

---

## 7. Troubleshooting

### 1. MongoDB Connection Refused (`ECONNREFUSED 127.0.0.1:27017`)

- **Symptom:** Backend crashes on startup with `MongooseServerSelectionError: connect ECONNREFUSED 127.0.0.1:27017`.
- **Causes & Fixes:**
  1. **Docker container is not running:** Start dev databases with `docker compose -f docker/docker-compose.dev.yml up -d` and verify `docker ps` shows `git-analyzer-mongodb-dev`.
  2. **Wrong hostname in `.env`:** Use `mongodb://localhost:27017/git-analyzer` when running Node.js on your host machine, and `mongodb://mongodb:27017/git-analyzer` when running Node.js inside Docker Compose.

---

### 2. Redis Connection Failed (`ECONNREFUSED 127.0.0.1:6379`)

- **Symptom:** Backend logs `[ioredis] Unhandled error event: Error: connect ECONNREFUSED` or BullMQ jobs stay stuck in `waiting`.
- **Causes & Fixes:**
  1. **Redis container stopped or unhealthy:** Run `docker exec -it git-analyzer-redis-dev redis-cli ping` — it should reply `PONG`.
  2. **Wrong `REDIS_URL`:** Verify `REDIS_URL=redis://localhost:6379` locally or `redis://redis:6379` inside Docker Compose.
  3. **Worker not running:** If jobs queue up in `waiting` and never move to `active`, ensure your BullMQ worker process is running (`npm run dev` / `npm run worker:dev`).

---

### 3. Qdrant Not Responding (`ConnectionError` on port `6333`)

- **Symptom:** `ai-service` throws `httpx.ConnectError` or `UnexpectedResponse` when indexing or querying `code_embeddings`.
- **Causes & Fixes:**
  1. **Check Qdrant health:** Run `curl http://localhost:6333/healthz` (should return `healthz check passed`) or open `http://localhost:6333/dashboard` in your browser.
  2. **Collection dimension mismatch:** If you changed the embedding model (e.g., from `all-MiniLM-L6-v2` at `384` dims to a `768`-dim model), Qdrant rejects vectors with the wrong size. Delete and recreate the `code_embeddings` collection or re-index repositories.

---

### 4. Ollama Model Not Found (`404 model 'llama3.2' not found`)

- **Symptom:** `ai-service` returns `500` or `OllamaError: model 'llama3.2' not found, try pulling it first`.
- **Causes & Fixes:**
  1. **Model not pulled:** Run `ollama list` to inspect installed models, then run `ollama pull llama3.2`. Check `LLM_MODEL` in `.env` matches the exact tag in `ollama list`.
  2. **Ollama service not running:** Start the Ollama app or run `ollama serve` in a terminal.
  3. **Running `ai-service` inside Docker Compose:** Inside a Docker container, `localhost:11434` points to the *container itself*, not your host machine. Set `OLLAMA_BASE_URL=http://host.docker.internal:11434` in `.env` and ensure `extra_hosts: ["host.docker.internal:host-gateway"]` is set in `docker-compose.yml`. On Linux, also configure Ollama to listen on `0.0.0.0:11434` (`OLLAMA_HOST=0.0.0.0`).

---

### 5. GitHub Webhook Not Receiving Events

- **Symptom:** Opening or pushing to a PR on GitHub does not trigger `pr-analysis` jobs in the backend.
- **Causes & Fixes:**
  1. **Localhost is unreachable from GitHub:** GitHub cannot deliver webhooks to `http://localhost:3001`. Use a tunnel during local development:
     ```bash
     # Option A: smee.io (recommended by GitHub docs)
     npx smee-client -u https://smee.io/<your-channel> -t http://localhost:3001/api/webhooks/github

     # Option B: ngrok
     ngrok http 3001
     ```
     Update your GitHub App's **Webhook URL** to the tunnel URL.
  2. **Signature verification failure (`401 Invalid signature`):** Ensure `GITHUB_WEBHOOK_SECRET` in `.env` matches the exact Webhook Secret configured in your GitHub App settings, and confirm Express preserves the raw request body (`express.raw`) for HMAC-SHA256 verification on `/api/webhooks/github`.
  3. **Missing event subscriptions:** In GitHub App settings → **Permissions & events**, subscribe to `pull_request` and `push` events and grant Read permissions for **Contents** and **Pull requests**.

---

### 6. CORS Errors in Browser Console

- **Symptom:** Browser shows `Access to fetch at 'http://localhost:3001/api/...' from origin 'http://localhost:5173' has been blocked by CORS policy`.
- **Causes & Fixes:**
  1. **Origin mismatch:** Ensure the backend's Express `cors()` middleware allows `http://localhost:5173` (or `http://127.0.0.1:5173` if you opened the site via IP) with `credentials: true` if sending cookies/Authorization headers.
  2. **Wrong `VITE_API_URL`:** Check `frontend/.env` and restart Vite (`npm run dev`) after changing `VITE_API_URL`, because Vite caches env variables on startup.
  3. **Production Nginx setup:** In production, serve both `/` and `/api/` through the **same origin** via Nginx (`docker/nginx/nginx.conf`) so cross-origin CORS headers are not even required.

---

### 7. Port Conflicts (`EADDRINUSE` or Docker `port is already allocated`)

- **Symptom:** A service or container fails to start because another process already occupies port `5173`, `3001`, `8000`, `27017`, `6379`, `6333`, or `11434`.
- **Diagnostic Commands:**
  ```bash
  # macOS / Linux — find what is using port 3001
  lsof -i :3001

  # Windows (PowerShell) — find PID using port 3001
  Get-NetTCPConnection -LocalPort 3001 | Select-Object LocalPort, OwningProcess
  Get-Process -Id <PID>
  ```
- **Fixes:**
  - Stop the conflicting process (for example, a local MongoDB or Redis system service installed outside Docker: `sudo systemctl stop mongod redis-server` on Linux, or `Stop-Service MongoDB` in elevated PowerShell).
  - Or remap the host-side port in `docker/docker-compose.dev.yml` (e.g., `"27018:27017"`) and update the matching URL in `.env`.
