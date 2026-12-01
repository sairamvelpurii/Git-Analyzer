# GitAnalyzer — Interview Preparation Guide

Use this guide to explain **GitAnalyzer** clearly and confidently in B.Tech / fresher full-stack and GenAI technical interviews.

---

## 1. 60-Second Elevator Pitch

> "I built **GitAnalyzer**, an AI-powered GitHub repository assistant using React, TypeScript, Node.js, Express, MongoDB, Qdrant, and Retrieval-Augmented Generation. A developer can paste any public GitHub repository URL, GitAnalyzer fetches and filters the source files, splits functions and classes into code chunks with line numbers, generates 384-dimensional vector embeddings locally using Hugging Face Transformers, and stores them in Qdrant. When the user asks a question like *'Where is JWT authentication verified?'*, GitAnalyzer embeds the question, retrieves the most relevant code chunks scoped strictly to that repository, sends them with prompt-injection guards to an LLM, and returns a plain-English answer along with expandable snippets and clickable GitHub line links."

---

## 2. Common Interview Questions & Model Answers

### Q1: Why did you use RAG instead of pasting the entire repo into the LLM prompt?
- **Answer:** Repositories often contain hundreds of files, exceeding LLM context limits and increasing latency and cost. RAG retrieves only the top-K semantically relevant functions/classes (`topK = 6`, bounded by `MAX_CONTEXT_CHARS = 14000`), keeping prompts focused, fast, and grounded in verifiable files.

### Q2: How do you split source code into chunks?
- **Answer:** In `backend/src/services/rag/codeChunker.js`, we parse structural boundaries first (classes/functions in Python via indentation and decorators, brace blocks in JS/TS/Java/C/C++, H1–H3 sections in Markdown) and only fall back to overlapping sliding windows (`120` lines, `15`-line overlap) if a block is oversized. Every chunk retains `filePath`, `symbolName`, `startLine`, and `endLine`.

### Q3: How do you handle embeddings without paying for OpenAI APIs?
- **Answer:** We run `Xenova/all-MiniLM-L6-v2` (quantized ONNX) directly inside Node.js via `@huggingface/transformers` (`embeddingGenerator.js`), processing chunks in small batches of 8 to stay memory-safe on free-tier servers. We also abstract providers so an external OpenAI-compatible endpoint or `hash_fallback` (for fast unit tests) can be swapped via `.env`.

### Q4: How do you prevent hallucinations and fake citations?
- **Answer:**
  1. If `vectorStore.search()` returns no chunks above our relevance threshold, `ragPipeline.js` returns an insufficient-evidence message immediately without calling the LLM.
  2. `sources` / `citations` (including `githubUrl`) are built directly from the retrieved Qdrant metadata (`responseFormatter.js`), never parsed from free-form LLM text.
  3. Retrieved code is wrapped inside `<untrusted_code_context>` XML tags and stripped of delimiter breakouts (`sanitizeUntrustedText` in `promptBuilder.js`) to defend against prompt injection hidden inside repository comments.

### Q5: How do you keep GitHub API rate limits and noisy files under control?
- **Answer:** `fileFilter.js` excludes `node_modules/`, `dist/`, `build/`, lockfiles, binaries, and files >200 KB, while `repositoryLoader.js` caps indexing at 150 source files per repo and downloads raw files via `raw.githubusercontent.com` before falling back to Octokit REST. Users can optionally set `GITHUB_PUBLIC_TOKEN` to raise GitHub's quota from 60 to 5,000 req/hr.

### Q6: How do you ensure one user cannot access another user's repositories or chat history?
- **Answer:** Every protected route uses `requireAuth` (`authenticate.js`) to verify the JWT and check revocation. Every Mongoose query (`Repository.findOne({ _id, userId })`, `Conversation.findOne({ _id, userId })`) and every Qdrant vector query (`filter.must` matching both `repositoryId` and `userId`) enforces tenant ownership on the server.

### Q7: What happens if a user clicks "Index" twice at the same time?
- **Answer:** `triggerIndexing` in `indexing.service.js` checks MongoDB for any `IndexingJob` with `status` in `['queued', 'processing']` for `{ repositoryId, userId }`. If one is active, it returns `{ alreadyInProgress: true, job }` instead of starting duplicate work.

### Q8: Why did you choose a 2-service architecture (React + Express) instead of splitting a separate Python microservice?
- **Answer:** Consolidating the RAG pipeline into modular ES modules inside `backend/src/services/rag/` removes inter-service networking overhead, avoids managing Redis/BullMQ and multiple deployments on free tiers, and lets a small team deploy cleanly on Vercel + Render + MongoDB Atlas.
