# GitAnalyzer — Project Explanation

**GitAnalyzer** ("Understand any GitHub codebase through natural language") is an AI-powered developer assistant designed to help engineers and students quickly understand unfamiliar public GitHub repositories.

## 1. The Problem It Solves

Reading an unfamiliar repository manually means clicking through dozens of folders, tracing imports, and searching for where routes, database connections, or business logic live. Regular AI chatbots cannot see the whole repository at once and often guess non-existent file names.

GitAnalyzer solves this with **Retrieval-Augmented Generation (RAG)**:
1. You paste a public GitHub URL (for example `https://github.com/expressjs/express`).
2. GitAnalyzer fetches and indexes the source code into searchable semantic chunks.
3. You ask plain-English questions and receive beginner-friendly answers backed by exact file paths, line ranges, snippets, and clickable GitHub links.

## 2. Two-Service Architecture

GitAnalyzer uses a clean, fresher-friendly **two-service architecture**:

```text
React + TypeScript SPA on Vercel (frontend/)
        │  HTTP + JWT Bearer Token (VITE_API_BASE_URL)
        ▼
Node.js + Express API & RAG Engine on Render (backend/)
   ├── GitHub REST API (@octokit/rest + raw.githubusercontent.com)
   ├── RAG Pipeline (backend/src/services/rag/*)
   ├── Local ONNX Embeddings (@huggingface/transformers: Xenova/all-MiniLM-L6-v2)
   ├── MongoDB Atlas (users, repositories, indexing_jobs, conversations, messages)
   ├── Qdrant Cloud (or `local` cosine store during local development)
   └── LLM Inference (OpenRouter free tier, Groq, or Ollama)
```

## 3. Core MVP Features

1. **Public GitHub Repository Input:** Validate GitHub URLs (`POST /api/github/validate`), preview metadata (`owner`, `name`, `description`, `language`, `stars`, `defaultBranch`), and connect repositories cleanly.
2. **Repository Code Indexing:** Fetch repository trees via Octokit, ignore `node_modules/`, lockfiles, build outputs, and binaries, cap large scans safely (`150` files / `200 KB` per file), split code by functions/classes, generate 384-dimensional embeddings, and store vectors with line metadata.
3. **AI Codebase Chat:** Ask natural-language questions scoped strictly to the selected repository.
4. **Clickable Source Code References:** Every assistant answer returns grounded `citations` / `sources` with file path, `#Lstart-Lend` line numbers, expandable code snippet preview, and a clickable GitHub `blob` URL.
5. **Chat History:** Conversations and messages are persisted per user and repository in MongoDB, with create, reopen, and delete support.

## 4. Key Code Entry Points

- **Frontend Router & Pages:** `frontend/src/App.tsx`, `frontend/src/pages/app/DashboardPage.tsx`, `RepoListPage.tsx`, `RepoDetailPage.tsx`, `ChatPage.tsx`
- **Backend Entry & Routes:** `backend/src/server.js`, `backend/src/app.js`, `backend/src/routes/index.js`
- **GitHub & Indexing Services:** `backend/src/services/github.service.js`, `backend/src/services/repository.service.js`, `backend/src/services/indexing.service.js`
- **Node RAG Modules (`backend/src/services/rag/`):**
  - `repositoryLoader.js` — Downloads filtered source files in bounded concurrency batches
  - `codeChunker.js` — Splits functions, classes, and Markdown sections with exact line ranges
  - `embeddingGenerator.js` — Generates 384-dim embeddings locally (`@huggingface/transformers`)
  - `vectorStoreClient.js` — Stores and queries vectors in Qdrant or local JSON store
  - `retriever.js` — Embeds user questions, filters by `repositoryId` + `userId`, deduplicates overlaps
  - `promptBuilder.js` — Wraps untrusted repository code in XML boundaries against prompt injection
  - `llmClient.js` — Calls OpenRouter, Groq, or Ollama with streaming and error handling
  - `responseFormatter.js` & `ragPipeline.js` — Orchestrates retrieval, generation, and GitHub links
