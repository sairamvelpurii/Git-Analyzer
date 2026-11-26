# 08 — Pull Request Analysis

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, full-stack/AI engineers, and AI agents working on this repository  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `02-SYSTEM-ARCHITECTURE.md`, `03-DATABASE-DESIGN.md`, `04-API-SPECIFICATION.md`, `05-AI-RAG-PIPELINE.md`, `06-GITHUB-INTEGRATION.md`, `07-BACKGROUND-JOBS-AND-QUEUES.md`

---

## 1. Overview

Automated Pull Request (PR) analysis gives developers fast, context-aware first-pass feedback whenever a pull request is opened, updated, or manually triggered for review. Instead of waiting for a teammate to skim dozens of changed files, `Git-Analyzer` combines **GitHub diff data** with **semantic codebase context retrieved from Qdrant** and asks a configured LLM (local **Ollama** by default, or **Groq** optionally) to inspect the changes for bugs, security risks, error-handling gaps, performance bottlenecks, and maintainability issues.

### What Automated PR Analysis Provides

- **Immediate First-Pass Triage:** Automatically runs in the background via BullMQ whenever GitHub emits a `pull_request` webhook (`opened`, `synchronize`, `reopened`), or on demand from the React UI (`POST /api/repositories/:repoId/pull-requests/:prId/analyze`).
- **Repository-Grounded Reviews (RAG-Enhanced):** Unlike generic diff-only bots that look solely at +/- lines in isolation, the Python AI service (`ai-service/app/services/pr_analyzer.py`) queries Qdrant (`code_embeddings`) to pull in surrounding definitions, imported modules, callers, and test files from the indexed repository.
- **Structured, Actionable Output:** Returns a consistent JSON review containing a high-level summary, an `overallRisk` rating, severity-tagged findings tied to exact file paths and line numbers, concrete code suggestions, and summary statistics stored in MongoDB (`reviews` collection).
- **Zero-Mandatory-Cost Execution:** Runs locally using open-source models via Ollama and `all-MiniLM-L6-v2` embeddings, while allowing a single config change to switch to Groq for faster hosted inference (see `05-AI-RAG-PIPELINE.md`).

### High-Level Limitations (Preview)

Automated PR analysis is a **developer productivity aid, not an autonomous gatekeeper**. Because LLMs predict probable issues from text patterns rather than executing code or running formal static analysis:

- Findings are **suggestions, not guaranteed bugs**—false positives and missed edge cases are expected.
- Large PRs can exceed model context limits, requiring file filtering and diff truncation.
- Review depth depends heavily on the underlying model's reasoning ability (e.g., a local 8B model vs. a 70B hosted model).

See [Section 9: Limitations & Disclaimers](#9-limitations--disclaimers) for full operational caveats.

---

## 2. Analysis Workflow

PR analysis spans all three services in the monorepo (`frontend/`, `backend/`, and `ai-service/`) plus MongoDB, Redis/BullMQ, Qdrant, GitHub, and the LLM provider. Because fetching diffs, querying vectors, and running LLM inference can take **10–60+ seconds**, the workflow is strictly **asynchronous** so GitHub webhooks never time out (GitHub expects a webhook response within 10 seconds).

### End-to-End Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer
    participant GH as GitHub (App & Webhooks)
    participant BE as Node.js API (:3001)
    participant DB as MongoDB
    participant Q as Redis / BullMQ
    participant WK as BullMQ Worker
    participant AI as FastAPI AI Service (:8000)
    participant QD as Qdrant (code_embeddings)
    participant LLM as Ollama / Groq
    participant FE as React Frontend (:5173/:80)

    Dev->>GH: Open or push commits to Pull Request
    GH->>BE: POST /api/webhooks/github (event: pull_request)
    BE->>BE: Verify X-Hub-Signature-256 (HMAC-SHA256)
    BE->>DB: Upsert pull_requests doc (analysisStatus: "queued")
    BE->>Q: Add job to "pr-analysis" queue
    BE-->>GH: 202 Accepted { received: true }

    Q->>WK: Worker picks up "pr-analysis" job
    WK->>DB: Update pull_requests.analysisStatus = "processing"
    WK->>GH: Get installation token & fetch PR metadata (Octokit)
    GH-->>WK: PR title, body, head/base SHA, author
    WK->>GH: GET /repos/{owner}/{repo}/pulls/{number}/files
    GH-->>WK: Changed files array (filename, status, patch, additions, deletions)

    WK->>AI: POST /internal/pr/analyze { repoId, prNumber, title, description, files[] }

    loop For each analyzable changed file
        AI->>AI: Parse unified diff hunks & extract modified symbols/imports
        AI->>QD: Query "code_embeddings" (filter: repo_id == repoId)
        QD-->>AI: Existing file chunks, imported symbols, callers & related tests
    end

    AI->>AI: Assemble PR analysis prompt within token budget
    AI->>LLM: Request structured JSON review (temperature: 0.1)
    LLM-->>AI: Raw JSON / markdown-wrapped JSON response
    AI->>AI: Parse, validate schema (retry once if malformed) & map diff line numbers
    AI-->>WK: 200 OK { summary, overallRisk, findings[], stats }

    WK->>DB: Insert document in "reviews" collection
    WK->>DB: Update pull_requests (analysisStatus: "completed", latestReviewId)
    Note over WK,DB: On unrecoverable error: set analysisStatus = "failed" and save errorMessage

    FE->>BE: GET /api/repositories/:repoId/pull-requests/:prId (TanStack Query polling/fetch)
    BE->>DB: Query pull_requests + populated latest review
    DB-->>BE: PR metadata + structured review
    BE-->>FE: 200 OK { pullRequest, review }
    FE-->>Dev: Render risk badge, summary, severity counts & line-referenced findings
```

### Step-by-Step Breakdown

1. **Webhook Delivery (`GitHub -> Node.js`):** When a PR is opened, synchronized (new commits pushed), or reopened, GitHub sends a `POST /api/webhooks/github` request with `X-GitHub-Event: pull_request` and `X-Hub-Signature-256`.
2. **Signature Validation (`backend/src/middleware/`):** Express verifies the raw request body using `crypto.timingSafeEqual` against an HMAC-SHA256 digest computed with `GITHUB_WEBHOOK_SECRET` (see `06-GITHUB-INTEGRATION.md`). Invalid signatures are rejected with `401 Unauthorized`.
3. **Job Enqueueing (`backend/src/services/queue.service.js`):** The backend upserts the PR record in MongoDB (`pull_requests` collection) with `analysisStatus: "queued"`, pushes a job onto the BullMQ `pr-analysis` queue in Redis, and immediately replies `202 Accepted`.
   - *Idempotency / Deduplication:* Jobs use a deterministic job ID or deduplication key such as `pr-${repoId}-${prNumber}-${headSha}` so duplicate webhook deliveries for the same commit SHA do not run redundant analyses (see `07-BACKGROUND-JOBS-AND-QUEUES.md`).
4. **Worker Execution (`backend/src/workers/prAnalysis.worker.js`):** A BullMQ worker pops the job, sets `analysisStatus: "processing"`, authenticates as the repository's GitHub App installation via Octokit, and fetches:
   - PR metadata (`pulls.get`) for the latest title, description, base/head branches, and `head.sha`.
   - Changed file list and patches (`pulls.listFiles`, paginated).
5. **Internal AI Call (`Node.js Worker -> Python AI Service`):** The worker posts the normalized PR payload to `POST http://ai-service:8000/internal/pr/analyze` over the internal Docker network (see `02-SYSTEM-ARCHITECTURE.md` and `04-API-SPECIFICATION.md`).
6. **Context Retrieval & Inference (`ai-service/app/services/pr_analyzer.py`):**
   - Filters out binary, deleted, or generated lock files from deep diff review (while still noting deletions/renames in the PR summary context).
   - Parses unified diff hunks into structured line mappings.
   - Queries Qdrant (`code_embeddings`) per changed file to gather surrounding code context.
   - Calls the configured LLM provider (`llm_provider.py`: Ollama or Groq) using the PR review system prompt.
   - Parses, validates, repairs (if needed), and line-maps the JSON output.
7. **Persistence (`Node.js Worker -> MongoDB`):** The worker saves the full structured result into the `reviews` collection and updates `pull_requests.analysisStatus` to `"completed"` (or `"failed"` after BullMQ retries are exhausted).
8. **UI Presentation (`React Frontend`):** While `analysisStatus` is `"queued"` or `"processing"`, TanStack Query polls the backend endpoint (e.g., every 3–5 seconds) and automatically stops polling once `analysisStatus` becomes `"completed"` or `"failed"`, rendering the review summary, risk badge, and categorized findings.

---

## 3. Diff Parsing

GitHub's REST API returns PR changes as an array of file objects containing unified diff strings (`patch`), rather than full file contents. Parsing this response cleanly is critical because unified diffs use a compact header format (`@@ ... @@`) that LLMs frequently misread if passed raw without line annotations.

### 3.1 GitHub PR Files API Response

When the worker calls `octokit.paginate(octokit.rest.pulls.listFiles, { owner, repo, pull_number, per_page: 100 })`, GitHub returns items shaped like this:

```json
[
  {
    "sha": "bbcd538c8e72b8c175046e27cc3f90708943119f",
    "filename": "backend/src/controllers/auth.controller.js",
    "status": "modified",
    "additions": 6,
    "deletions": 2,
    "changes": 8,
    "blob_url": "https://github.com/org/repo/blob/abc123/backend/src/controllers/auth.controller.js",
    "raw_url": "https://github.com/org/repo/raw/abc123/backend/src/controllers/auth.controller.js",
    "contents_url": "https://api.github.com/repos/org/repo/contents/backend/src/controllers/auth.controller.js?ref=abc123",
    "patch": "@@ -40,6 +40,10 @@ export async function login(req, res) {\n   const { email, password } = req.body;\n-  const user = await User.findOne({ email });\n+  if (!email || !password) {\n+    return res.status(400).json({ error: 'Email and password required' });\n+  }\n+  const user = await User.findOne({ email: String(email) });\n   if (!user) return res.status(401).json({ error: 'Invalid credentials' });"
  },
  {
    "sha": "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391",
    "filename": "backend/src/services/token.service.js",
    "previous_filename": "backend/src/utils/jwt.js",
    "status": "renamed",
    "additions": 3,
    "deletions": 1,
    "changes": 4,
    "patch": "@@ -1,4 +1,6 @@\n-import jwt from 'jsonwebtoken';\n+import jwt from 'jsonwebtoken';\n+import { config } from '../config/env.js';\n \n export function signToken(payload) {\n-  return jwt.sign(payload, process.env.JWT_SECRET);\n+  return jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });\n }"
  }
]
```

> **GitHub API Limit Note:** GitHub's `pulls.listFiles` endpoint returns at most **3,000 files** per PR, and omits the `patch` field when a file is binary or when a single file's diff exceeds GitHub's internal size threshold. Your parser must always treat `patch` as optional (`patch?: string`).

### 3.2 Handling Special File Cases

Before sending diffs to Qdrant or the LLM, classify every file returned by GitHub according to its `status`, `patch`, and extension:

| File Case | How to Detect in GitHub Payload | How `Git-Analyzer` Handles It |
| :--- | :--- | :--- |
| **Added file** | `status === "added"` | Analyze the full `patch`. Query Qdrant for sibling files, imported modules, or similar patterns in the same directory to check convention consistency. |
| **Modified file** | `status === "modified"` | Parse unified diff hunks, extract modified line numbers and symbols, and retrieve existing chunks for `filename` plus callers/tests from Qdrant. |
| **Renamed file** | `status === "renamed"` (has `previous_filename`) | If `patch` is empty (`changes === 0`), skip LLM code inspection and note the rename in PR metadata. If `patch` is present, analyze the diff **and** query Qdrant using `previous_filename` (because the vector index reflects the base branch before the rename!). Also check Qdrant for old import paths referencing `previous_filename` that may break. |
| **Deleted file** | `status === "removed"` | **Do not** run bug/security line analysis on deleted lines. Instead, include the deleted filename in the prompt summary and query Qdrant for any remaining imports referencing that file so the LLM can flag dangling imports. |
| **Binary file** | `patch` is `undefined`/`null` and extension matches binary types (`.png`, `.jpg`, `.pdf`, `.woff2`, `.zip`, `.exe`, `.wasm`) | Skip diff parsing and LLM review entirely. Record in PR metadata (`skippedFiles: [{ file, reason: "binary" }]`). |
| **Lockfiles / generated assets** | Matches ignore list (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `poetry.lock`, `*.min.js`, `dist/*`) | Skip line-level LLM review to preserve token budget; optionally list the filename in a short "Dependency / generated files changed" metadata header. |
| **Truncated / huge patch** | `patch` is missing on a text file or exceeds per-file limit (e.g., `> 400` changed lines or `> 12,000` chars) | Truncate at a clean hunk boundary (`@@ ... @@`) and attach a note (`[TRUNCATED: showing first 300 lines of 920]`) so the LLM knows it is seeing a partial diff and does not invent missing code. |

### 3.3 Parsing Unified Diff Hunks

A unified diff contains one or more **hunks**, each starting with a header:

```text
@@ -old_start,old_count +new_start,new_count @@ optional_function_context
```

- `-old_start,old_count`: Starting line and line count in the **base (before)** file.
- `+new_start,new_count`: Starting line and line count in the **head (after)** file. (If `,count` is omitted, the count defaults to `1`.)
- Lines starting with `' '` (space) exist in both versions (context lines) and advance **both** `old_line` and `new_line`.
- Lines starting with `'-'` were deleted and advance **only** `old_line`.
- Lines starting with `'+'` were added and advance **only** `new_line`.
- Lines like `\ No newline at end of file` advance neither counter.

Annotating every diff line with its exact **new-file line number** before sending it to the LLM dramatically reduces line-number hallucinations:

```python
# ai-service/app/services/diff_parser.py
import re
from dataclasses import dataclass, field
from typing import Optional

HUNK_HEADER_RE = re.compile(
    r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$"
)

BINARY_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".svg",
    ".pdf", ".zip", ".tar", ".gz", ".woff", ".woff2", ".ttf",
    ".eot", ".wasm", ".exe", ".dll", ".so", ".dylib", ".pyc",
}

IGNORED_FILES = {
    "package-lock.json", "yarn.lock", "pnpm-lock.yaml",
    "poetry.lock", "Cargo.lock", "go.sum",
}


@dataclass
class DiffLine:
    kind: str  # "add" | "delete" | "context"
    content: str
    old_line: Optional[int]
    new_line: Optional[int]


@dataclass
class DiffHunk:
    old_start: int
    old_count: int
    new_start: int
    new_count: int
    header_context: str
    lines: list[DiffLine] = field(default_factory=list)


def should_skip_file(filename: str, status: str, patch: Optional[str]) -> Optional[str]:
    """Return a skip reason string if the file should not undergo line-level LLM review."""
    basename = filename.rsplit("/", 1)[-1]
    if basename in IGNORED_FILES or filename.endswith(".min.js"):
        return "generated_or_lockfile"
    if any(filename.lower().endswith(ext) for ext in BINARY_EXTENSIONS):
        return "binary"
    if status == "removed":
        return "deleted"
    if patch is None or not patch.strip():
        return "no_patch_available"
    return None


def parse_unified_patch(patch: str) -> list[DiffHunk]:
    """Parse a GitHub unified diff patch into structured hunks with exact line numbers."""
    hunks: list[DiffHunk] = []
    current_hunk: Optional[DiffHunk] = None
    old_line = 0
    new_line = 0

    for raw_line in patch.splitlines():
        match = HUNK_HEADER_RE.match(raw_line)
        if match:
            old_start = int(match.group(1))
            old_count = int(match.group(2) or 1)
            new_start = int(match.group(3))
            new_count = int(match.group(4) or 1)
            header_context = match.group(5).strip()

            current_hunk = DiffHunk(
                old_start=old_start,
                old_count=old_count,
                new_start=new_start,
                new_count=new_count,
                header_context=header_context,
            )
            hunks.append(current_hunk)
            old_line = old_start
            new_line = new_start
            continue

        if current_hunk is None:
            continue

        if raw_line.startswith("\\"):
            # e.g. "\ No newline at end of file"
            continue
        elif raw_line.startswith("+"):
            current_hunk.lines.append(
                DiffLine(kind="add", content=raw_line[1:], old_line=None, new_line=new_line)
            )
            new_line += 1
        elif raw_line.startswith("-"):
            current_hunk.lines.append(
                DiffLine(kind="delete", content=raw_line[1:], old_line=old_line, new_line=None)
            )
            old_line += 1
        else:
            # Context line (starts with " " or empty line inside hunk)
            text = raw_line[1:] if raw_line.startswith(" ") else raw_line
            current_hunk.lines.append(
                DiffLine(kind="context", content=text, old_line=old_line, new_line=new_line)
            )
            old_line += 1
            new_line += 1

    return hunks
```

When formatted for the LLM prompt, each hunk line can be prefixed with its explicit new-file line number (e.g., `L43 + |   if (!email || !password) {`), giving the model unambiguous anchors for `line` and `endLine`.

---

## 4. Context Enhancement

Reviewing a diff without knowing the rest of the codebase is like proofreading one paragraph of a novel without knowing the plot. Unified diffs typically include only **3 lines of surrounding context** above and below each change.

### 4.1 Why Context Matters

Consider this 2-line diff in a PR:

```diff
-  const token = signAccessToken(user.id);
+  const token = signAccessToken(user.id, { role: user.role });
```

Without repository context, an LLM cannot answer critical questions:
1. **Signature compatibility:** Does `signAccessToken` in `token.service.js` even accept a second `options` parameter, or is the second argument silently ignored (or overwriting `expiresIn`)?
2. **Caller impact:** Do other callers across the repo invoke `signAccessToken`, and if `signAccessToken` itself changed, did all callers update?
3. **Middleware/security assumptions:** Does the JWT verification middleware read `decoded.role`, or does it query MongoDB?
4. **Test coverage:** Do existing unit tests in `auth.test.js` mock `signAccessToken` with a single argument?

### 4.2 Two-Tier Qdrant Retrieval Strategy

During repository indexing (see `05-AI-RAG-PIPELINE.md`), `ai-service` chunks files by AST/syntactic boundaries (functions, classes, methods) and stores 384-dimensional vectors (`all-MiniLM-L6-v2`) in Qdrant's `code_embeddings` collection with payload metadata:
`repo_id`, `file_path`, `language`, `symbol_name`, `symbol_type`, `start_line`, `end_line`, `commit_sha`, and `content`.

For each changed file in a PR, `pr_analyzer.py` executes two complementary retrieval steps against Qdrant (always strictly filtered by `repo_id` so repositories never leak across tenants):

```mermaid
flowchart LR
    Diff["Changed File + Parsed Hunks"] --> A["1. Same-File Context Lookup"]
    Diff --> B["2. Related-Code Semantic Search"]

    A -->|"Qdrant scroll/filter: repo_id + file_path (or previous_filename)"| Q1[("Qdrant: code_embeddings")]
    B -->|"Extract imports, symbol names & hunk header -> Embed -> top_k search"| Q1

    Q1 --> Merge["Deduplicate by (file_path, start_line, end_line) & Rank by Priority"]
    Merge --> Budget["Trim to Token Budget (e.g. 3,000 tokens of context)"]
    Budget --> Prompt["PR Analysis Prompt"]
```

1. **The File Being Changed (Exact Payload Filter):**
   - Query Qdrant with a metadata filter matching `repo_id == repo_id` and `file_path == target_path` (using `previous_filename` if `status == "renamed"`).
   - Prioritize chunks whose `[start_line, end_line]` overlap or sit adjacent to the modified hunk line ranges, plus module-level imports/class headers so the LLM sees the entire enclosing function/class.
2. **Related Files — Imports, Callers, and Tests (Semantic + Filtered Search):**
   - Build a focused retrieval query combining:
     - The changed file path and hunk header function/class names (e.g., `header_context`).
     - Extracted `import` / `require` identifiers and modified function/variable names from the diff.
     - Added/modified code lines themselves.
   - Embed this query with `all-MiniLM-L6-v2` and query Qdrant (`top_k=6`, `score_threshold=0.45`) excluding chunks already fetched from the same file.
   - Optionally run a lightweight second filter for test files (`file_path` containing `test` or `spec`) matching the modified module/symbol name so the LLM knows if tests exist or if a breaking change lacks test updates.

### 4.3 Example Context Retrieval Implementation

```python
# ai-service/app/services/pr_analyzer.py (context retrieval excerpt)
from qdrant_client.models import Filter, FieldCondition, MatchValue

async def gather_file_context(
    qdrant_client,
    embedder,
    collection_name: str,
    repo_id: str,
    file_path: str,
    previous_filename: str | None,
    hunks: list,
    max_chunks: int = 8,
) -> list[dict]:
    """Retrieve same-file chunks and related cross-file chunks from Qdrant."""
    lookup_path = previous_filename or file_path
    seen_keys: set[tuple[str, int, int]] = set()
    collected: list[dict] = []

    # 1. Fetch existing chunks for the file being changed
    same_file_points, _ = qdrant_client.scroll(
        collection_name=collection_name,
        scroll_filter=Filter(
            must=[
                FieldCondition(key="repo_id", match=MatchValue(value=repo_id)),
                FieldCondition(key="file_path", match=MatchValue(value=lookup_path)),
            ]
        ),
        limit=12,
        with_payload=True,
    )

    for pt in same_file_points:
        p = pt.payload
        key = (p["file_path"], p["start_line"], p["end_line"])
        if key not in seen_keys and _overlaps_or_is_header(p, hunks):
            seen_keys.add(key)
            collected.append({**p, "relation": "same_file"})

    # 2. Semantic search for related callers, imported helpers, and tests
    query_text = _build_context_query(file_path, hunks)
    query_vector = embedder.embed_query(query_text)

    related_hits = qdrant_client.search(
        collection_name=collection_name,
        query_vector=query_vector,
        query_filter=Filter(
            must=[FieldCondition(key="repo_id", match=MatchValue(value=repo_id))],
            must_not=[FieldCondition(key="file_path", match=MatchValue(value=lookup_path))],
        ),
        limit=6,
        score_threshold=0.45,
        with_payload=True,
    )

    for hit in related_hits:
        p = hit.payload
        key = (p["file_path"], p["start_line"], p["end_line"])
        if key not in seen_keys:
            seen_keys.add(key)
            collected.append({**p, "relation": "related_code", "score": hit.score})

    return collected[:max_chunks]
```

> **Stale Index Consideration:** Because Qdrant holds the codebase indexed from the repository's default branch (e.g., `main`), retrieved chunks represent the **pre-PR state** of the codebase. The prompt explicitly tells the LLM that Qdrant context shows existing base-branch code while the diff shows the proposed PR changes.

---

## 5. Analysis Prompt

The PR analysis prompt (`ai-service/app/prompts/pr_review.py`) uses low temperature (`0.1`–`0.2`) and explicit structural constraints so both local Ollama models (e.g., `llama3.1:8b`, `qwen2.5-coder:7b`) and Groq models produce reliable, machine-parseable JSON without excessive false-positive nitpicking.

### 5.1 Complete System Prompt

```text
You are a senior software engineer and application security reviewer performing an automated pull request review for the Git-Analyzer platform.

Your task is to carefully analyze the provided pull request metadata, unified code diffs (annotated with new-file line numbers), and retrieved repository context from the existing codebase.

### Review Focus Areas
Inspect the changes for:
1. **Bugs & Logic Errors**: Off-by-one errors, null/undefined dereferences, broken edge cases, race conditions, incorrect state transitions, or mismatched function signatures compared to retrieved callers/definitions.
2. **Security Vulnerabilities**: Injection flaws (SQL, NoSQL, command, XSS), missing authentication/authorization checks, hardcoded secrets/tokens, path traversal, insecure cryptography, or unsafe deserialization.
3. **Performance Problems**: N+1 database/network calls inside loops, blocking synchronous I/O on async event loops, unbounded queries without pagination/limits, redundant heavy computations, or memory leaks.
4. **Error Handling Gaps**: Swallowed exceptions, missing try/catch around external calls, misleading HTTP status codes, or leaked internal stack traces.
5. **Code Quality**: Significant duplication, unclear or brittle control flow, or missing validation on external inputs.

### Strict Rules & Constraints
- **Output ONLY valid JSON** matching the exact schema below. Do NOT include markdown prose before or after the JSON object.
- **Ground every finding in the diff and provided context**: Never invent file paths, symbol names, or behaviors you did not observe in the input.
- **Line references**:
  - Every finding MUST include `file`, `line` (1-based integer from the `L<num>` prefix in the new file), and `endLine` (integer >= `line`).
  - Only report findings on lines present in the changed diff (prefer `+` added lines or context lines directly impacted by the change).
- **Confidence & Phrasing**:
  - Distinguish **confirmed bugs** (`confidence: "high"`, direct defect visible in the diff + context) from **potential issues** (`confidence: "medium"` or `"low"`, depends on runtime data or unseen callers). Use phrasing like "Potential..." when uncertain.
- **Signal over Noise**:
  - Do NOT flag every minor style, formatting, whitespace, or subjective naming preference. Only include `style` / `info` findings if they meaningfully hurt readability or violate an obvious repo convention.
  - If the PR is clean and has no meaningful issues, return `"findings": []`, `"overallRisk": "low"`, and a concise positive summary.
- **Actionable Suggestions**:
  - Every finding MUST include a concrete, specific `suggestion` showing how to fix the issue (preferably with a short corrected code snippet).

### Severity & Category Enums
- `severity`: MUST be one of `"critical"`, `"high"`, `"medium"`, `"low"`, `"info"`.
  - `critical`: Exploitable security vulnerability, auth bypass, or severe data loss risk.
  - `high`: Bug likely to cause crashes/failures in production or missing auth/permission check.
  - `medium`: Error-handling gap, potential performance bottleneck, or edge-case bug.
  - `low`: Maintainability issue, minor refactor opportunity, or missing test/validation hardening.
  - `info`: Helpful documentation or minor style note (use sparingly).
- `category`: MUST be one of `"bug"`, `"security"`, `"performance"`, `"error-handling"`, `"code-quality"`, `"style"`.
- `overallRisk`: MUST be one of `"low"`, `"medium"`, `"high"`.
- `confidence`: MUST be one of `"high"`, `"medium"`, `"low"`.

### Required JSON Output Schema
{
  "summary": "2-4 sentence overall summary of what the PR changes and the key review takeaways.",
  "overallRisk": "low | medium | high",
  "findings": [
    {
      "id": "finding-1",
      "severity": "critical | high | medium | low | info",
      "category": "bug | security | performance | error-handling | code-quality | style",
      "file": "path/to/changed/file.ext",
      "line": 42,
      "endLine": 48,
      "title": "Short descriptive title (max 80 chars)",
      "description": "Clear explanation of what is wrong, why it matters, and whether it is confirmed or potential.",
      "suggestion": "Concrete fix instructions with corrected code example.",
      "confidence": "high | medium | low",
      "codeSnippet": "Exact offending line(s) copied from the diff"
    }
  ],
  "stats": {
    "total": 1,
    "critical": 0,
    "high": 1,
    "medium": 0,
    "low": 0
  }
}
```

### 5.2 User Prompt Template

The user message feeds structured, clearly delimited sections to the model:

```text
### Pull Request Metadata
- Title: {{pr_title}}
- Author: {{pr_author}}
- Base Branch: {{base_branch}} <- Head Branch: {{head_branch}}
- Description:
{{pr_description_or_none}}

### Deleted / Skipped Files (for awareness only)
{{skipped_files_summary}}

### Retrieved Repository Context (Base Branch via Qdrant)
{{#each context_chunks}}
--- File: {{file_path}} ({{symbol_type}}: {{symbol_name}}, lines {{start_line}}-{{end_line}}, relation: {{relation}}) ---
```{{language}}
{{content}}
```
{{/each}}

### Pull Request Diffs (Line Numbers Refer to Head / New File)
{{#each parsed_files}}
=== File: {{filename}} (status: {{status}}, +{{additions}} / -{{deletions}}) ===
{{#each hunks}}
@@ -{{old_start}},{{old_count}} +{{new_start}},{{new_count}} @@ {{header_context}}
{{#each lines}}
{{formatted_line}}
{{/each}}
{{/each}}
{{/each}}
```

Where `formatted_line` renders as:
- Added line: `L42 + | const query = \`SELECT * FROM users WHERE id = \${userId}\`;`
- Context line: `L41   | export async function getUser(req, res) {`
- Deleted line: `    - | const query = 'SELECT * FROM users WHERE id = ?';`

---

## 6. Structured Finding Schema

All services agree on one canonical JSON contract for PR review output.

### 6.1 Canonical JSON Output Example

```json
{
  "summary": "Brief overall summary of the PR changes and review",
  "overallRisk": "low|medium|high",
  "findings": [
    {
      "id": "finding-1",
      "severity": "high",
      "category": "security",
      "file": "src/auth/login.js",
      "line": 42,
      "endLine": 48,
      "title": "SQL injection vulnerability",
      "description": "User input is directly interpolated into the query string without sanitization.",
      "suggestion": "Use parameterized queries: db.query('SELECT * FROM users WHERE id = ?', [userId])",
      "confidence": "high",
      "codeSnippet": "const query = `SELECT * FROM users WHERE id = ${userId}`"
    }
  ],
  "stats": {
    "total": 5,
    "critical": 0,
    "high": 1,
    "medium": 2,
    "low": 2
  }
}
```

### 6.2 Field Reference

| Field | Type | Constraints / Notes |
| :--- | :--- | :--- |
| `summary` | `string` | Concise 2–4 sentence overview of what the PR modifies and the overall code health. |
| `overallRisk` | `"low" \| "medium" \| "high"` | Overall risk classification (recomputed deterministically by backend/AI post-processing). |
| `findings` | `Finding[]` | Ordered list of findings (typically sorted by severity descending, then file/line). |
| `findings[].id` | `string` | Sequential identifier (`"finding-1"`, `"finding-2"`, ...), normalized server-side. |
| `findings[].severity` | `"critical" \| "high" \| "medium" \| "low" \| "info"` | Impact severity defined in [Section 7](#7-severity-guidelines). |
| `findings[].category` | `"bug" \| "security" \| "performance" \| "error-handling" \| "code-quality" \| "style"` | Primary classification of the finding. |
| `findings[].file` | `string` | Repository-relative file path matching one of the changed files in the PR. |
| `findings[].line` | `number` | 1-based starting line number in the **new (head)** version of the file. |
| `findings[].endLine` | `number` | 1-based ending line number (`endLine >= line`). |
| `findings[].title` | `string` | Short scannable headline shown in the UI card header. |
| `findings[].description` | `string` | Detailed explanation referencing the code behavior and whether it is confirmed or potential. |
| `findings[].suggestion` | `string` | Actionable remediation steps and/or replacement code snippet. |
| `findings[].confidence` | `"high" \| "medium" \| "low"` | Model's certainty given available diff and Qdrant context. |
| `findings[].codeSnippet` | `string` | Exact offending line(s) from the diff so the UI can highlight and match them even if lines shift. |
| `stats` | `object` | Counts of `total`, `critical`, `high`, `medium`, and `low` findings (`info` findings count toward `total` or are tracked separately if extended; server recalculates `stats` from `findings` so counts are always exact). |

### 6.3 Cross-Service Schemas (Pydantic & Mongoose)

#### Python AI Service (`ai-service/app/models/pr_review.py`)

```python
from typing import Literal
from pydantic import BaseModel, Field, model_validator

Severity = Literal["critical", "high", "medium", "low", "info"]
Category = Literal["bug", "security", "performance", "error-handling", "code-quality", "style"]
Confidence = Literal["high", "medium", "low"]
OverallRisk = Literal["low", "medium", "high"]


class PRFinding(BaseModel):
    id: str = "finding-1"
    severity: Severity
    category: Category
    file: str
    line: int = Field(..., ge=1)
    endLine: int = Field(..., ge=1)
    title: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=5)
    suggestion: str = Field(..., min_length=3)
    confidence: Confidence = "medium"
    codeSnippet: str = ""

    @model_validator(mode="after")
    def ensure_valid_line_range(self) -> "PRFinding":
        if self.endLine < self.line:
            self.endLine = self.line
        return self


class PRReviewStats(BaseModel):
    total: int = 0
    critical: int = 0
    high: int = 0
    medium: int = 0
    low: int = 0


class PRReviewResponse(BaseModel):
    summary: str
    overallRisk: OverallRisk
    findings: list[PRFinding] = Field(default_factory=list)
    stats: PRReviewStats = Field(default_factory=PRReviewStats)
```

#### MongoDB Storage (`backend/src/models/Review.js` & `PullRequest.js`)

The `pull_requests` collection tracks PR metadata and lifecycle state (`analysisStatus`: `"pending" | "queued" | "processing" | "completed" | "failed"`), while the `reviews` collection stores each analysis snapshot (preserving review history across multiple commits/pushes):

```javascript
// backend/src/models/Review.js (excerpt)
const FindingSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low', 'info'],
      required: true,
    },
    category: {
      type: String,
      enum: ['bug', 'security', 'performance', 'error-handling', 'code-quality', 'style'],
      required: true,
    },
    file: { type: String, required: true },
    line: { type: Number, required: true, min: 1 },
    endLine: { type: Number, required: true, min: 1 },
    title: { type: String, required: true },
    description: { type: String, required: true },
    suggestion: { type: String, required: true },
    confidence: { type: String, enum: ['high', 'medium', 'low'], default: 'medium' },
    codeSnippet: { type: String, default: '' },
  },
  { _id: false }
);

const ReviewSchema = new mongoose.Schema(
  {
    repositoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Repository', required: true, index: true },
    pullRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'PullRequest', required: true, index: true },
    headSha: { type: String, required: true },
    summary: { type: String, required: true },
    overallRisk: { type: String, enum: ['low', 'medium', 'high'], required: true },
    findings: { type: [FindingSchema], default: [] },
    stats: {
      total: { type: Number, default: 0 },
      critical: { type: Number, default: 0 },
      high: { type: Number, default: 0 },
      medium: { type: Number, default: 0 },
      low: { type: Number, default: 0 },
    },
    modelUsed: { type: String },       // e.g. "ollama/llama3.1:8b"
    provider: { type: String },        // e.g. "ollama" | "groq"
    parseFallback: { type: Boolean, default: false },
    latencyMs: { type: Number },
  },
  { timestamps: true }
);
```

---

## 7. Severity Guidelines

Consistent severity calibration prevents "alert fatigue," where everything is marked `high` and developers stop reading reviews.

| Severity | Definition | Concrete Examples | Recommended Action |
| :--- | :--- | :--- | :--- |
| **Critical** | Immediate, high-impact **security vulnerability** or **catastrophic data loss risk** that can be exploited or triggered directly. | - SQL/NoSQL injection (`User.findOne(req.body)` or template-string SQL)<br>- Hardcoded API keys, JWT secrets, or GitHub private keys committed to source<br>- Authentication bypass or missing signature check on webhook route<br>- Unguarded `deleteMany({})` or destructive schema drop without filter | Block merge; fix immediately before approval. |
| **High** | **Likely runtime bug** that will cause crashes/incorrect behavior on common paths, or **missing authorization/ownership checks**. | - Accessing `user.profile.email` without null check when `findById` can return `null`<br>- Missing `requireRepoAccess` check allowing any authenticated user to read another user's PRs<br>- Calling an updated helper with wrong argument order (detected via Qdrant context)<br>- Unawaited async DB write before sending success response | Fix before merging unless explicitly justified. |
| **Medium** | **Error-handling gaps**, **potential performance problems**, or edge-case defects under load or failure conditions. | - N+1 database or GitHub API calls inside a `for...of` loop<br>- Empty `catch (err) {}` block swallowing errors and returning `200 OK`<br>- Querying all documents (`Model.find()`) without `.limit()` or pagination<br>- Race condition when two webhook events upsert the same PR concurrently | Fix in this PR or track immediately in a follow-up issue. |
| **Low** | **Code quality improvements**, maintainability debt, or minor refactoring opportunities with no immediate failure risk. | - Duplicated validation logic across two controllers that could share a middleware<br>- Deeply nested `if/else` blocks where early returns simplify control flow<br>- Magic timeout numbers (`60000`) instead of named config constants<br>- Missing edge-case test for an otherwise valid handler | Optional cleanup; improve if convenient. |
| **Info** | **Style suggestions**, documentation improvements, or educational notes. Should be used sparingly. | - Missing JSDoc/docstring on a newly exported public service function<br>- Minor naming clarity improvement (`data2` -> `parsedFindings`)<br>- Suggesting a cleaner language idiom without behavioral change | Informational only; never blocks merge. |

### Deterministic `overallRisk` & `stats` Calculation

Rather than letting an LLM output mismatched counts (e.g., 3 findings in the array but `"total": 5` in `stats`) or declare `"overallRisk": "low"` alongside a `critical` SQL injection finding, `ai-service` always recomputes `stats` and `overallRisk` in Python after validating `findings`:

```python
def compute_stats_and_risk(findings: list[PRFinding]) -> tuple[PRReviewStats, OverallRisk]:
    counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    for f in findings:
        if f.severity in counts:
            counts[f.severity] += 1

    stats = PRReviewStats(
        total=len(findings),
        critical=counts["critical"],
        high=counts["high"],
        medium=counts["medium"],
        low=counts["low"],
    )

    if counts["critical"] > 0 or counts["high"] > 0:
        overall_risk: OverallRisk = "high"
    elif counts["medium"] >= 2 or (counts["medium"] == 1 and len(findings) >= 3):
        overall_risk = "medium"
    elif counts["medium"] == 1:
        overall_risk = "medium"
    else:
        overall_risk = "low"

    return stats, overall_risk
```

---

## 8. Handling LLM Output

Even with strict system prompts, LLMs—especially smaller local models running on Ollama—occasionally wrap JSON in markdown fences, add explanatory text, miss a required field, or miscount diff line numbers. `ai-service` applies a **four-stage defensive post-processing pipeline**.

```mermaid
flowchart TD
    Raw["Raw LLM Text Output"] --> Strip["1. Extract JSON (strip markdown fences & preamble)"]
    Strip --> Validate{"2. Valid against PRReviewResponse?"}
    Validate -->|Yes| MapLines["4. Map & Verify Line Numbers Against Diff Hunks"]
    Validate -->|No| Retry{"3. Already retried?"}
    Retry -->|No| Repair["Send Repair Prompt (error + raw output, temp=0.0)"]
    Repair --> Strip
    Retry -->|Yes| Fallback["Return Degraded Fallback Review (parseFallback=true)"]
    MapLines --> Recompute["Recompute stats, overallRisk & sequential finding IDs"]
    Recompute --> Done["Return Validated PRReviewResponse"]
```

### 8.1 Extracting JSON from Markdown & Prose

LLMs frequently return ```` ```json\n{ ... }\n``` ```` or prepend `"Here is the JSON review:"`. Extraction handles three cases in order:
1. Direct `json.loads(text)` if the model obeyed strictly.
2. Regex extraction inside ```` ```(?:json)?\s*([\s\S]*?)``` ```` code fences.
3. Balanced-brace scan from the first `{` to the last `}` in the string.

### 8.2 Schema Validation & Retry / Fallback Strategy

If JSON extraction or Pydantic `model_validate` raises an exception:
- **Attempt 1 Retry (Repair Pass):** Send a single short follow-up call at `temperature=0.0` containing the exact Pydantic validation error and the malformed output, instructing the model: *"Fix the JSON syntax/schema errors below and return ONLY valid JSON matching the schema."*
- **Graceful Fallback (If Retry Fails):** Never crash the BullMQ job simply because the model produced prose instead of JSON. Return a valid `PRReviewResponse` with:
  - `summary`: A truncated, sanitized version of the model's raw text prefixed with `"[Unstructured review fallback] "`.
  - `overallRisk`: `"medium"` (safe neutral default prompting human inspection).
  - `findings`: `[]`
  - `stats`: all zeroes
  - `parseFallback`: `true` (stored on the MongoDB `reviews` document so the UI displays a banner noting structured parsing failed).

### 8.3 Mapping Line Numbers from Diff to Actual File Lines

One of the most common defects in naive AI PR reviewers is **line drift**:
- An LLM might output a hunk-relative offset (e.g., line `4` instead of line `45`),
- Or reference a deleted (`-`) line number from the old file as if it existed in the new file,
- Or drift by ±1–3 lines when scanning long patches.

Because Section 3.3 built `DiffHunk` objects with exact `new_line` numbers for every `+` and `context` line, we can verify and snap every finding's `line` and `endLine` before returning the response:

```python
# ai-service/app/services/output_parser.py
import json
import re
from typing import Optional
from pydantic import ValidationError
from app.models.pr_review import PRFinding, PRReviewResponse

CODE_FENCE_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)\s*```", re.IGNORECASE)


def extract_json_object(raw_text: str) -> dict:
    """Extract and parse a JSON object from raw LLM output, handling markdown fences."""
    cleaned = raw_text.strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    fence_match = CODE_FENCE_RE.search(cleaned)
    if fence_match:
        try:
            return json.loads(fence_match.group(1).strip())
        except json.JSONDecodeError:
            pass

    first_brace = cleaned.find("{")
    last_brace = cleaned.rfind("}")
    if first_brace != -1 and last_brace > first_brace:
        return json.loads(cleaned[first_brace : last_brace + 1])

    raise ValueError("No valid JSON object found in LLM response")


def build_new_file_line_index(parsed_files: dict[str, list]) -> dict[str, list[tuple[int, str]]]:
    """
    Map each changed file path -> ordered list of (new_line_number, line_text)
    for all added ('+') and context (' ') lines in its diff hunks.
    """
    index: dict[str, list[tuple[int, str]]] = {}
    for file_path, hunks in parsed_files.items():
        entries: list[tuple[int, str]] = []
        for hunk in hunks:
            for diff_line in hunk.lines:
                if diff_line.new_line is not None:
                    entries.append((diff_line.new_line, diff_line.content))
        index[file_path] = entries
    return index


def align_finding_lines(
    finding: PRFinding,
    line_index: dict[str, list[tuple[int, str]]],
) -> Optional[PRFinding]:
    """
    Ensure finding.file exists in the PR and snap line/endLine to real new-file lines
    using codeSnippet matching when possible. Returns None if file is unrecognized.
    """
    file_lines = line_index.get(finding.file)
    if not file_lines:
        return None

    valid_line_nums = {ln for ln, _ in file_lines}
    snippet_first_line = (
        finding.codeSnippet.strip().splitlines()[0].strip()
        if finding.codeSnippet.strip()
        else ""
    )

    # 1. If snippet matches a specific diff line near the reported line, snap to it
    if snippet_first_line:
        candidates = [
            ln for ln, text in file_lines
            if snippet_first_line in text or text.strip() == snippet_first_line
        ]
        if candidates:
            closest_start = min(candidates, key=lambda ln: abs(ln - finding.line))
            span = max(0, finding.endLine - finding.line)
            finding.line = closest_start
            finding.endLine = max(closest_start, closest_start + span)

    # 2. Clamp line & endLine to the nearest valid new-file line inside the diff
    if finding.line not in valid_line_nums:
        nearest = min(valid_line_nums, key=lambda ln: abs(ln - finding.line))
        finding.line = nearest

    if finding.endLine not in valid_line_nums or finding.endLine < finding.line:
        valid_after = [ln for ln in valid_line_nums if ln >= finding.line]
        if valid_after:
            finding.endLine = min(valid_after, key=lambda ln: abs(ln - finding.endLine))
        else:
            finding.endLine = finding.line

    return finding
```

This guarantees that every finding rendered in the React diff viewer or posted to GitHub points to an actual line in the head commit rather than crashing with a `422 Unprocessable Entity` from GitHub's review comment API or highlighting the wrong line in the UI.

---

## 9. Limitations & Disclaimers

When building or using `Git-Analyzer`, both developers and end users must keep the following limitations in mind:

1. **Suggestions, Not Verified Bugs:**
   - The LLM does not compile code, run type checkers (`tsc`, `mypy`), execute test suites, or run taint-analysis engines (like CodeQL or Semgrep). Every finding represents a **heuristic suggestion**, not proof of a runtime defect.
2. **False Positives Are Expected:**
   - Models may flag safe patterns as risky if sanitization, validation, or authentication happens in an upstream middleware or helper chunk that was not retrieved into the prompt window.
3. **Cannot Replace Human Code Review:**
   - AI reviewers cannot reliably evaluate product requirements, architectural direction, UX impact, database migration safety in production traffic, or undocumented business invariants. Human engineers remain responsible for final merge approval.
4. **Context Window Size Constraints:**
   - Local models typically run with an `8,192`–`32,768` token context window. Large PRs modifying dozens of files cannot fit completely into a single prompt, forcing truncation or per-file batching that reduces cross-file visibility.
5. **Model Capability Variance:**
   - Output quality varies significantly by model. A local 7B–8B Ollama model (`llama3.1:8b`, `qwen2.5-coder:7b`) excels at catching localized bugs, missing null checks, and obvious security flaws, whereas deeper multi-file reasoning benefits from larger models (e.g., `llama-3.3-70b-versatile` via Groq).
6. **Base-Branch Vector Lag:**
   - Qdrant reflects the most recently indexed commit of the repository's default branch. If two new files are added within the *same* PR and depend on each other, neither exists in Qdrant yet during that PR's analysis—cross-referencing between them relies on both diffs fitting in the same prompt.

### UI Disclaimer Requirement

In the React frontend (`frontend/src/pages/app/`), every PR review page should display a non-intrusive disclaimer banner:

> *"AI-generated findings are automated suggestions meant to assist code review. They may include false positives and do not replace human review, automated tests, or security scanners."*

---

## 10. Future Improvements

Planned post-MVP enhancements (also tracked in `16-FUTURE-ROADMAP.md`) include:

### 10.1 Multi-Pass Specialized Analysis (LangGraph)

Instead of asking a single prompt to check bugs, security, performance, and style simultaneously, future versions will use **LangGraph** to run focused parallel passes:
1. **Security Pass:** Specialized prompt checking auth, input validation, secrets, and injection vectors.
2. **Correctness & Edge-Case Pass:** Checks types, null handling, async error paths, and caller/callee contract mismatches using Qdrant tools.
3. **Performance & Resource Pass:** Checks DB queries, loops, and memory/network efficiency.
4. **Aggregator / Deduplicator Node:** Merges findings from all passes, removes duplicates, calibrates severities, and filters out low-value noise.

### 10.2 Learning from Dismissed Findings

Add user feedback actions on each finding card in the UI (`Helpful`, `False Positive`, `Already Handled` with optional reason) stored in MongoDB:
- Aggregate per-repository dismissed patterns (e.g., *"ignore missing auth check on `/api/health`"* or *"project uses custom wrapper `safeQuery`"*).
- Inject top repository-specific feedback rules as negative examples in the PR analysis prompt so false-positive rates drop over time.

### 10.3 Integration with GitHub PR Comments

Extend `backend/src/services/github.service.js` to optionally publish review output directly back to GitHub using Octokit (`octokit.rest.pulls.createReview`):
- Post an executive summary comment with the risk badge and severity breakdown table.
- Attach `critical` and `high` findings as inline review comments using `path`, `line`, and `side: "RIGHT"` (using the line-mapped coordinates from Section 8.3).
- Support opt-in repository settings (`autoPostComments: boolean`, `minSeverityToPost: "high"`) so teams are not spammed on WIP PRs.

### 10.4 Incremental Diff Comparison Across Commits

Currently, `synchronize` events (new commits pushed to an open PR) re-analyze the PR's full `base..head` diff:
- Store the previous `headSha` and findings in the `reviews` collection.
- On `synchronize`, fetch the incremental compare diff (`repos.compareCommitsWithBasehead` for `previousHeadSha...newHeadSha`), focus LLM analysis on newly modified hunks, and automatically mark prior findings as **"Likely Resolved"** when their offending lines were modified or removed.
