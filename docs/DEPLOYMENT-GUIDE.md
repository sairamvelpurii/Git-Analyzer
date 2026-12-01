# GitAnalyzer – Beginner-Friendly Production Deployment Guide

This guide walks you step by step through deploying **GitAnalyzer – AI-Powered GitHub Repository Assistant** completely **without Docker**, using free-tier cloud services:

- **Frontend:** Vercel (`frontend/`)
- **Backend API & RAG Engine:** Render (`backend/`)
- **Application Database:** MongoDB Atlas
- **Vector Database:** Qdrant Cloud
- **LLM Provider:** OpenRouter

---

## Local Development (No Docker Required)

Before deploying to the cloud, verify the app locally using standard Node.js commands:

1. **Install & configure backend:**
   ```bash
   cd backend
   npm install
   cp .env.example .env
   ```
   Open `backend/.env` and set:
   - `MONGODB_URI`: your local MongoDB URI or MongoDB Atlas string
   - `OPENROUTER_API_KEY`: your OpenRouter key
   - `QDRANT_URL=local` (stores embeddings in `.qdrant_local.json` locally)

2. **Start backend (`http://localhost:3001`):**
   ```bash
   npm run dev
   ```

3. **Install & start frontend (`http://localhost:5173`):**
   ```bash
   cd ../frontend
   npm install
   cp .env.example .env
   npm run dev
   ```

---

## Step 1: Prepare External Services

### 1A. Create a MongoDB Atlas Database (Free M0 Tier)
1. Sign up at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) and click **Create** -> choose the **M0 Free** shared cluster.
2. Under **Security -> Database Access**, create a database user with a strong password (`Read and write to any database`).
3. Under **Security -> Network Access**, click **Add IP Address**. Since Render's outbound IPs can rotate on free/starter instances, add `0.0.0.0/0` (or your dedicated Render static outbound IPs if using a paid plan).
4. Click **Connect -> Drivers -> Node.js** and copy your connection string:
   ```text
   mongodb+srv://<username>:<password>@<cluster-host>.mongodb.net/gitanalyzer?retryWrites=true&w=majority
   ```
   *(Replace `<username>` and `<password>` with your database user credentials.)*

### 1B. Create a Qdrant Cloud Cluster (Free 1 GB Tier)
> Why not local vector files in production? Render's filesystem is **ephemeral**—any local file is deleted when the server restarts or redeploys. Qdrant Cloud ensures your indexed repository embeddings persist permanently.

1. Sign up at [Qdrant Cloud](https://cloud.qdrant.io/) and create a **Free Tier** cluster.
2. Copy the **Cluster URL** (for example: `https://xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.us-east4-0.gcp.cloud.qdrant.io:6333`).
3. Generate and copy an **API Key** under **Data Access Control**.

### 1C. Obtain an OpenRouter API Key
1. Sign in at [OpenRouter](https://openrouter.ai/) and create a key under **Keys**.
2. Keep `OPENROUTER_MODEL=openrouter/free` to automatically route to available zero-cost models, or pick any free model listed on OpenRouter.

*(Optional)* Create a classic GitHub Personal Access Token (`public_repo` read-only or zero-scope token) at GitHub -> Settings -> Developer settings to set `GITHUB_PUBLIC_TOKEN`. This raises GitHub's public REST API limit from 60 requests/hour to 5,000 requests/hour.

---

## Step 2: Push the Project to GitHub

Make sure all changes are committed on your deployment branch (e.g. `main` or `gitmind-mvp`) and pushed to GitHub so both Render and Vercel can pull it:

```bash
git status
git add .
git commit -m "Prepare GitAnalyzer for Vercel and Render deployment"
git push origin <your-branch-name>
```

Never commit `backend/.env` or `frontend/.env` (they are ignored by `.gitignore`).

---

## Step 3: Deploy Backend to Render

1. Log in to [Render](https://render.com/) and click **New + -> Web Service**.
2. Connect your GitHub repository and select your deployment branch.
3. Configure the service settings:
   - **Name:** `gitanalyzer-api` (or any unique name)
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free (512 MB RAM) or Starter
4. Add **Environment Variables** in Render:
   | Key | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `JWT_SECRET` | Random 32+ character secret string |
   | `MONGODB_URI` | Your MongoDB Atlas `mongodb+srv://...` URI |
   | `QDRANT_URL` | Your Qdrant Cloud URL (`https://...:6333`) |
   | `QDRANT_API_KEY` | Your Qdrant Cloud API key |
   | `QDRANT_COLLECTION_NAME` | `code_embeddings` |
   | `EMBEDDING_PROVIDER` | `transformers` |
   | `EMBEDDING_MODEL` | `Xenova/all-MiniLM-L6-v2` |
   | `EMBEDDING_DIMENSION` | `384` |
   | `LLM_PROVIDER` | `openrouter` |
   | `OPENROUTER_MODEL` | `openrouter/free` |
   | `OPENROUTER_API_KEY` | Your OpenRouter API key |
   | `CORS_ORIGIN` | Temporary placeholder `http://localhost:5173` (update in Step 5 after Vercel deploy) |
   | `GITHUB_PUBLIC_TOKEN` | *(Optional)* Your GitHub token |
5. Under **Advanced -> Health Check Path**, set:
   ```text
   /api/health
   ```
6. Click **Create Web Service** and wait for the build to go live.
7. Verify your backend URL by visiting:
   ```text
   https://<your-render-service>.onrender.com/api/health
   ```
   You should see JSON with `"database": "connected"` and `"vectorStoreOk": true`.

---

## Step 4: Deploy Frontend to Vercel

1. Log in to [Vercel](https://vercel.com/) and click **Add New -> Project**.
2. Import the same GitHub repository.
3. Configure the build settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add the **Environment Variable**:
   - **Name:** `VITE_API_BASE_URL`
   - **Value:** `https://<your-render-service>.onrender.com/api`
   *(Never add `OPENROUTER_API_KEY`, `JWT_SECRET`, or `MONGODB_URI` to Vercel!)*
5. `frontend/vercel.json` is already configured to rewrite nested routes (`/app`, `/app/repos/:id`, `/app/chat`) back to `/index.html` so browser refreshes never return 404.
6. Click **Deploy** and copy your live Vercel URL (e.g., `https://gitanalyzer-ui.vercel.app`).

---

## Step 5: Connect Frontend and Backend

1. Go back to your **Render Dashboard -> gitanalyzer-api -> Environment**.
2. Update `CORS_ORIGIN` and `FRONTEND_URL` to your exact Vercel URL (without trailing slash):
   ```text
   https://gitanalyzer-ui.vercel.app
   ```
3. Save changes and let Render restart cleanly.
4. Open your Vercel URL in the browser, open DevTools -> Network tab, and verify registration/login requests go to `https://<your-render-service>.onrender.com/api/auth/...` with `200`/`201` responses.

### Troubleshooting CORS Errors
- Check that `CORS_ORIGIN` in Render matches your exact Vercel origin (`https://...vercel.app`, no trailing `/`).
- If you also use Vercel Preview URLs, separate multiple origins by commas in `CORS_ORIGIN`.
- Wait ~30 seconds if Render's free instance is waking from sleep; free-tier cold starts can briefly look like network timeouts before the backend finishes booting.

---

## Step 6: Test the Deployed Application End to End

Walk through this complete 10-step checklist on your live URL:

1. Open **GitAnalyzer** at your Vercel URL and create an account.
2. Enter a public GitHub repository URL (e.g. `https://github.com/expressjs/cors`).
3. Click **Preview Info** to verify repository metadata (stars, language, default branch).
4. Click **Connect & Index Repository** to start indexing.
5. Wait for the progress card / status badge to reach **Completed** (`indexed`).
6. Open **Ask AI About Code** and ask a question (e.g. *"How does cors handle allowed origins and OPTIONS preflight requests?"*).
7. Confirm the AI returns a clear, structured explanation grounded in the repo's code.
8. Verify **Retrieved Code Sources** show real file paths, line ranges (`#L...-L...`), expandable code snippets, and clickable GitHub links.
9. Refresh the browser page (`F5`) on `/app/repos/:id/chat` and confirm SPA routing works without 404 and conversation history reloads from MongoDB Atlas.
10. Trigger a manual restart of the Render service, refresh again, and ask another question to verify both MongoDB Atlas and Qdrant Cloud persistence survive restarts.

---

## Common Deployment Errors & Solutions

| Error | Cause | Fix |
|---|---|---|
| `QDRANT_URL must point to Qdrant Cloud in production` | Backend started with `NODE_ENV=production` and `QDRANT_URL=local` | Set `QDRANT_URL=https://...` and `QDRANT_API_KEY` from Qdrant Cloud |
| `MongoDB connection failed` | Wrong password, unencoded special chars, or Atlas IP block | Allow `0.0.0.0/0` in Atlas Network Access and URL-encode special password characters |
| `404 NOT_FOUND` on page refresh in Vercel | Missing SPA rewrite rules | Ensure Root Directory is `frontend` so `frontend/vercel.json` is picked up |
| `CORS policy blocked request` | `CORS_ORIGIN` missing Vercel URL | Set `CORS_ORIGIN=https://your-app.vercel.app` in Render |
| Render out-of-memory during indexing large repos | Free tier 512 MB RAM limit exceeded by ONNX model + large repo | Keep `MAX_FILES_PER_INDEX_RUN=150` (already built-in), or switch `EMBEDDING_PROVIDER=openai_compatible` on paid/external embedding APIs |
| `GitHub public API rate limit reached` | Shared Render IP hit unauthenticated 60 req/hr limit | Add `GITHUB_PUBLIC_TOKEN` in Render env vars |
