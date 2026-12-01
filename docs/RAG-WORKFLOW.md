# GitAnalyzer — RAG Workflow Guide

This document explains step by step how GitAnalyzer turns a GitHub repository into grounded, cited answers using Retrieval-Augmented Generation (RAG).

## Part A: Indexing Pipeline (Write Path)

```text
GitHub Repo URL
  │
  ▼  1. github.service.js -> getRepositoryTree()
Recursive File Tree
  │
  ▼  2. fileFilter.js -> isIndexableFile() + repositoryLoader.js
Filtered Source Files (.js, .ts, .py, .java, .c, .cpp, .html, .css, .json, .md; max 150 files)
  │
  ▼  3. codeChunker.js -> chunkFile()
Code Chunks with Metadata ({ filePath, symbolName, startLine, endLine, language, content })
  │
  ▼  4. embeddingGenerator.js -> embedTexts()
384-Dimensional Float Vectors (Xenova/all-MiniLM-L6-v2)
  │
  ▼  5. vectorStoreClient.js -> upsertChunks()
Qdrant Collection `code_embeddings` (or `.qdrant_local.json`)
```

### Why Code-Aware Chunking Matters
Fixed-character splitting cuts right through the middle of functions, losing context about parameters and behavior. `codeChunker.js` detects language boundaries (brace counting for JS/TS/Java/C/C++, indentation + decorators for Python, H1–H3 sections for Markdown) and falls back to overlapping 120-line windows (`15`-line overlap) for large blocks, preserving exact `startLine` and `endLine`.

### Duplicate & Concurrency Protection
- `indexing.service.js` checks for an already-active `queued` or `processing` `IndexingJob` on `{ repositoryId, userId }` and returns `alreadyInProgress: true` instead of running duplicate jobs.
- If the repository is already `completed` at the same Git commit SHA (and `force` is false), indexing is skipped cleanly (`alreadyUpToDate: true`).

---

## Part B: Query & Generation Pipeline (Read Path)

```text
Developer Question ("Where is authentication handled?")
  │
  ▼  1. embeddingGenerator.js -> embedQuery()
384-d Question Vector
  │
  ▼  2. retriever.js -> vectorStore.search({ repositoryId, userId, queryVector, topK: 6 })
Top Matching Code Chunks (deduplicated >=50% line overlap, capped at 14,000 chars)
  │
  ▼  3. promptBuilder.js -> buildRagPrompt()
System Rules + Recent Conversation History + <untrusted_code_context>...</untrusted_code_context>
  │
  ▼  4. llmClient.js -> generateAnswer() / streamAnswer()
Plain-English Explanation
  │
  ▼  5. responseFormatter.js -> formatRagResponse()
Answer + Grounded Citations (filePath, startLine, endLine, snippet, score, clickable GitHub URL)
```

### Grounding & Hallucination Prevention
1. If zero relevant chunks meet the minimum similarity threshold, `ragPipeline.js` returns `INSUFFICIENT_EVIDENCE_MESSAGE` immediately without calling the LLM to fabricate an answer.
2. Repository source code is treated as **untrusted input**: `sanitizeUntrustedText` neutralizes delimiter-breaking XML tags (`</code_chunk>`, `</untrusted_code_context>`) and prompt-override strings before sending context to the LLM.
3. Citations (`sources`) are assembled directly from retrieved Qdrant payloads—never parsed blindly from LLM prose—so file paths, line numbers, and GitHub `blob` links always reflect real indexed code.
