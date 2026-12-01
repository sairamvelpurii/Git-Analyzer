# GitAnalyzer – AI-Powered GitHub Repository Assistant

> **GitAnalyzer – AI-Powered GitHub Repository Assistant** — Understand any GitHub codebase through natural language.

GitAnalyzer lets developers and students paste any public GitHub repository URL, index its source files into semantic vector embeddings, and ask plain-English questions backed by exact file paths, line numbers, code snippets, and clickable GitHub links.

---

## Core Features

1. **Public GitHub Repository Input:** Validate any public GitHub repository URL, inspect metadata (`owner`, `name`, `description`, `primary language`, `stars`, `default branch`), and handle invalid URLs, missing repos, private repos, or API rate limits clearly.
2. **Code-Aware Repository Indexing:** Automatically skips `node_modules/`, lockfiles, build directories, and binaries; parses functions, classes, and docs into chunks with exact line ranges; computes 384-d ONNX embeddings locally (`@huggingface/transformers`); and stores vectors in Qdrant.
3. **AI Codebase Chat (RAG):** Ask architecture, routing, database, or function-level questions with real-time streaming and honest insufficient-evidence fallbacks.
4. **Clickable Source Code References:** Every response shows grounded citations (`filePath`, `#Lstart-Lend`, match score, expandable code block, and direct `Open on GitHub` link).
5. **Persistent Chat History:** Conversations and cited answers are saved per repository in MongoDB so you can revisit, continue, or delete threads anytime.

---

## Architecture (2 Services, No Docker Required)

```text
React + TypeScript SPA on Vercel (frontend/)
        │  REST + SSE + JWT (VITE_API_BASE_URL)
        ▼
Node.js + Express Backend & RAG Engine on Render (backend/)
   ├── GitHub REST API (@octokit/rest + raw.githubusercontent.com)
   ├── Modular RAG Pipeline (backend/src/services/rag/*)
   ├── Local ONNX Embeddings (Xenova/all-MiniLM-L6-v2)
   ├── MongoDB Atlas (users, repositories, indexing_jobs, conversations, messages)
   ├── Qdrant Cloud (or `local` file store for local development)
   └── LLM Inference (OpenRouter free tier, Groq, or Ollama)
```

---

## Quick Start (Local npm Commands)

```bash
# 1. Backend (http://localhost:3001)
cd backend
npm install
cp .env.example .env
# Add MONGODB_URI and OPENROUTER_API_KEY (keep QDRANT_URL=local for local dev)
npm run dev

# 2. Frontend (http://localhost:5173)
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

---

## Testing

```bash
# Backend Jest integration & RAG unit tests
cd backend && npm test

# Frontend TypeScript check, production build & Vitest suite
cd frontend && npm run typecheck && npm run build && npm test
```

---

## Documentation

- [Project Explanation](docs/PROJECT-EXPLANATION.md)
- [RAG Workflow](docs/RAG-WORKFLOW.md)
- [API Flow & Contracts](docs/API-FLOW.md)
- [Database & Vector Store Design](docs/DATABASE-DESIGN.md)
- [Interview Preparation Guide](docs/INTERVIEW-PREPARATION.md)
- [Production Deployment Guide (Vercel + Render + Atlas + Qdrant Cloud)](docs/DEPLOYMENT-GUIDE.md)
