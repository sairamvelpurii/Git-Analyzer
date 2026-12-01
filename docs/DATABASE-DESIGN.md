# GitAnalyzer — Database & Vector Store Design

GitAnalyzer uses **MongoDB** (relational/document application state via Mongoose) and **Qdrant / LocalVectorStore** (semantic vector search).

## 1. MongoDB Collections

Every user-owned document is strictly scoped by `userId` on every query.

### `users`
- `_id`: ObjectId
- `name`: String
- `email`: String (unique lowercase index)
- `passwordHash`: String (bcrypt cost 12, stripped from API JSON)
- `role`: `'user' | 'admin'`
- `defaultLlmProvider`, `defaultLlmModel`: Optional preference overrides

### `repositories`
- `_id`: ObjectId
- `userId`: ObjectId (indexed, ref `User`)
- `githubId`: Number (`{ userId, githubId }` compound unique index)
- `owner`, `name`, `fullName`: Strings (`owner/name`)
- `description`, `htmlUrl`, `defaultBranch`, `language`, `stars`, `isPrivate`
- `indexingStatus`: `'pending' | 'queued' | 'indexing' | 'completed' | 'failed' | 'stale'`
- `indexingError`: String | null
- `lastIndexedCommit`: 40-char SHA | null
- `lastIndexedAt`: Date | null
- `totalFiles`, `totalChunks`: Numbers

### `indexing_jobs`
- `_id`: ObjectId
- `repositoryId`: ObjectId (indexed, ref `Repository`)
- `userId`: ObjectId (ref `User`)
- `status`: `'queued' | 'processing' | 'completed' | 'failed'`
- `stage`: `'queued' | 'fetching_files' | 'chunking_and_embedding' | 'completed' | 'failed'`
- `progress`: `{ totalFiles, processedFiles, totalChunks }`
- `commitSha`: String (40-hex SHA)
- `branch`: String
- `error`: String | null
- `startedAt`, `completedAt`, `createdAt`: Dates

### `conversations`
- `_id`: ObjectId
- `userId`: ObjectId (indexed, ref `User`)
- `repositoryId`: ObjectId (indexed, ref `Repository`)
- `title`: String (auto-derived from the first developer question)
- `messageCount`: Number
- `lastMessageAt`: Date

### `messages`
- `_id`: ObjectId
- `conversationId`: ObjectId (indexed, ref `Conversation`)
- `role`: `'user' | 'assistant'`
- `content`: String
- `citations`: Array of `{ filePath, symbolName, language, startLine, endLine, snippet, score, githubUrl }`
- `metadata`: `{ model, provider, latencyMs, tokenCount }`
- `createdAt`: Date

---

## 2. Qdrant Collection (`code_embeddings`)

- **Vector Dimensions:** `384` (Cosine similarity via `Xenova/all-MiniLM-L6-v2` — the exact same model runs for both indexing chunks and embedding user queries)
- **Production Persistence:** Production deploys (`NODE_ENV=production` on Render) require Qdrant Cloud (`QDRANT_URL=https://...` + `QDRANT_API_KEY`) so indexed embeddings persist across server restarts. Local development supports `QDRANT_URL=local` (`.qdrant_local.json`).
- **Point ID:** Deterministic UUIDv5 generated from `repositoryId:filePath:chunkId` so re-indexing updates cleanly
- **Payload Fields:**
  ```json
  {
    "repositoryId": "674...",
    "userId": "673...",
    "commitSha": "a1b2c3...",
    "branch": "main",
    "chunkId": "src/auth.js:1-34",
    "filePath": "src/auth.js",
    "language": "javascript",
    "chunkType": "function",
    "symbolName": "requireAuth",
    "startLine": 1,
    "endLine": 34,
    "content": "export async function requireAuth(req, res, next) { ... }"
  }
  ```
- **Tenant & Repo Filter:** Every similarity query in `vectorStoreClient.js` filters with `must: [{ key: "repositoryId", match }, { key: "userId", match }]` so one repository's vectors can never leak into another repository's chat.
