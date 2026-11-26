# 06 — GitHub Integration Guide

> **Project:** AI Codebase & Pull Request Analyzer (`Git-Analyzer`)  
> **Audience:** Student developers, full-stack/AI engineers, and AI agents working on this repository  
> **Related Docs:** `00-PROJECT-OVERVIEW.md`, `01-PRODUCT-REQUIREMENTS.md`, `02-SYSTEM-ARCHITECTURE.md`, `03-DATABASE-SCHEMA.md`, `04-API-SPECIFICATION.md`, `05-AI-RAG-PIPELINE.md`, `07-DEPLOYMENT-GUIDE.md`

---

## Overview

`Git-Analyzer` connects to GitHub repositories to perform two core workflows:

1. **Repository Indexing:** Fetching repository file trees and source files so `ai-service` can chunk, embed, and store them in Qdrant (`code_embeddings`).
2. **Pull Request Analysis:** Listening for PR events via webhooks, fetching changed files and unified diffs, and generating AI-powered code reviews.

All GitHub communication lives exclusively in the **Node.js Backend (`backend/`)** using **Octokit** (`@octokit/app` and `@octokit/rest`) inside `backend/src/services/github.service.js`. Neither the React frontend nor the Python AI service talks to GitHub directly. See `02-SYSTEM-ARCHITECTURE.md` for how `github.service.js` fits into the three-service architecture.

---

## 1. GitHub App vs. OAuth App

When integrating an application with GitHub, there are three main authentication mechanisms: **Personal Access Tokens (PATs)**, **OAuth Apps**, and **GitHub Apps**. `Git-Analyzer` uses a **GitHub App**.

### Why GitHub App Is Preferred

1. **Granular, Least-Privilege Permissions:** An OAuth App requests coarse scopes such as `repo`, which grants full **read and write** access to *every* public and private repository the user can access. A GitHub App lets us request strictly `Contents: Read-only` and `Pull requests: Read-only`.
2. **Repository-Level Installation Scoping:** During installation, the developer explicitly chooses *"Only select repositories"* (for example, just 2 of their 40 repositories). GitHub enforces that boundary at the API level.
3. **Built-in Webhooks:** A GitHub App includes a single, managed webhook endpoint with automatic HMAC-SHA256 signing for all installed repositories—no need to register separate webhooks on each repository via API.
4. **Short-Lived Installation Tokens:** Installation access tokens expire automatically after **1 hour**, dramatically reducing the blast radius if a token leaks, and background BullMQ workers can mint fresh tokens independently even when the user is offline.
5. **Higher & Scalable Rate Limits:** GitHub App installations receive at least **5,000 requests/hour** per installation (scaling upward for larger organizations), separate from a user's personal API quota.

### Comparison Table

| Feature | GitHub App (Chosen) | OAuth App | Personal Access Token (PAT) |
| :--- | :--- | :--- | :--- |
| **Permission Granularity** | Fine-grained per resource (`Contents: Read`, `PRs: Read`, `Metadata: Read`) | Coarse scopes (`repo`, `read:user`) — `repo` forces write access too | Fine-grained or classic scopes, tied to one user |
| **Repository Access Scope** | User selects **specific repositories** per installation | Blanket access to **all** repositories the user can access | All or selected repos of a single user |
| **Token Lifetime** | Installation token: **1 hour**; User token (if expiring): **8 hours** | Long-lived (does not expire unless revoked) | User-configured expiration (manual rotation) |
| **Background / Offline Access** | Yes — workers authenticate as the App Installation without user presence | Only while user token remains valid; tied to one user | Tied to one user; breaks if user leaves org |
| **Webhooks** | **Built-in** app-wide webhook subscribed to events | Must manually create a webhook on every repo (`admin:repo_hook` required) | Must manually create webhooks per repo |
| **Rate Limit** | **5,000+ req/hr per installation** (scales with org size) | **5,000 req/hr per user** | **5,000 req/hr per user** |
| **Identity Attribution** | Acts as `git-analyzer[bot]` (distinct app identity) | Acts *as the user* | Acts *as the user* |

---

## 2. Creating the GitHub App

Follow these steps to create and configure the GitHub App for local development (and later replicate with production URLs for deployment; see `07-DEPLOYMENT-GUIDE.md`).

### Step-by-Step Setup

1. **Open GitHub Developer Settings:**
   - Sign in to GitHub and navigate to **Settings** (your profile menu) → **Developer settings** (bottom of left sidebar) → **GitHub Apps** → **New GitHub App**.
2. **Basic Information:**
   - **GitHub App name:** Choose a globally unique name on GitHub, e.g., `Git-Analyzer-Dev-<your-handle>`.
   - **Description:** `AI-powered codebase Q&A and automated Pull Request analyzer.`
   - **Homepage URL:** `http://localhost:5173` (or your production domain).
3. **Identifying and Authorizing Users (Callback URL):**
   - **Callback URL:** `http://localhost:3001/api/github/callback`
   - **Expire user authorization tokens:** Checked (recommended security practice; enables 8-hour user tokens with refresh tokens).
   - **Request user authorization (OAuth) during installation:** **Checked**.
     > **Why check this?** Checking this box ensures GitHub appends both `code` and `installation_id` when redirecting to `/api/github/callback`, allowing our backend to verify *which* GitHub user completed the installation in a single redirect.
4. **Webhook Configuration:**
   - **Active:** **Checked**.
   - **Webhook URL:**
     - **Production:** `https://your-domain.com/api/webhooks/github`
     - **Local Development:** Your `smee.io` channel URL (e.g., `https://smee.io/AbCdEf123456`), which forwards payloads to `http://localhost:3001/api/webhooks/github` (see [Section 9](#9-local-development-with-webhooks)).
   - **Webhook secret:** Generate a strong 32-byte hex secret locally and paste it here:
     ```bash
     # Using OpenSSL
     openssl rand -hex 32

     # Or using Node.js
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
5. **Repository Permissions:**
   Configure strictly the minimum permissions needed for MVP:

   | Permission | Access Level | Justification |
   | :--- | :--- | :--- |
   | **Contents** | **Read-only** | Fetch repository file trees (`/git/trees`) and source file contents (`/contents`) for AST chunking and Qdrant indexing. Never modifies code. |
   | **Pull requests** | **Read-only** | List open/closed PRs, read PR metadata, and fetch PR changed files & unified diffs for AI analysis. *(Change to Read & Write only if you enable posting review comments directly onto GitHub PRs.)* |
   | **Metadata** | **Read-only** | Mandatory default permission required by GitHub to read repository names, default branches, visibility, and commit metadata. |
   | **Webhooks** | **Read & Write** | Allows the app to inspect/manage repository webhook configuration and guarantees webhook delivery capability for repository events. |

6. **Subscribe to Events:**
   Under **Subscribe to events**, check:
   - **`Pull request`** — triggers AI PR analysis when a PR is `opened`, `synchronize` (new commits pushed), or `reopened`.
   - **`Push`** — detects pushes to the repository's default branch so `Git-Analyzer` can re-index changed code.
   > **Note:** `Installation` and `Installation repositories` events are automatically sent to your app's webhook URL whenever a user installs, uninstalls, adds, or removes repositories.

7. **Where Can This GitHub App Be Installed?**
   - Choose **Only on this account** while developing locally, or **Any account** when ready for other users/classmates to install it on their repositories.
8. **Click "Create GitHub App".**
9. **Generate Credentials & Private Key:**
   - On the app's settings page, copy the **App ID** (numeric, e.g., `984321`) and **Client ID** (e.g., `Iv1.8a61f9b3a2c4d5e6`).
   - Click **Generate a new client secret** and copy the **Client Secret** immediately (GitHub only shows it once).
   - Scroll down to **Private keys**, click **Generate a private key**, and save the downloaded `.pem` file (e.g., `backend/keys/git-analyzer.private-key.pem` — make sure `*.pem` is in `.gitignore`).

### Required Environment Variables (`backend/.env`)

```dotenv
# GitHub App Configuration
GITHUB_APP_ID=984321
GITHUB_APP_SLUG=git-analyzer-dev-yourhandle
GITHUB_CLIENT_ID=Iv1.8a61f9b3a2c4d5e6
GITHUB_CLIENT_SECRET=your_client_secret_here
GITHUB_WEBHOOK_SECRET=your_64_char_hex_webhook_secret
GITHUB_CALLBACK_URL=http://localhost:3001/api/github/callback

# Provide EITHER the file path OR the PEM contents with escaped newlines (\n)
GITHUB_PRIVATE_KEY_PATH=./keys/git-analyzer.private-key.pem
# GITHUB_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAK...\n-----END RSA PRIVATE KEY-----"

# 32-byte hex key (64 hex chars) for encrypting GitHub tokens in MongoDB
TOKEN_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
```

---

## 3. Installation Flow

When a logged-in user clicks **"Connect GitHub"** in the React frontend, the application orchestrates a redirect-based installation and OAuth callback flow.

### Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant FE as React Frontend (:5173)
    participant BE as Node.js Backend (:3001)
    participant Redis as Redis (CSRF State)
    participant GH as GitHub (OAuth & App Install)
    participant DB as MongoDB

    User->>FE: Clicks "Connect GitHub"
    FE->>BE: GET /api/github/install-url (Authorization: Bearer <app_jwt>)
    BE->>Redis: Store state nonce -> { userId } (TTL: 10 min)
    BE-->>FE: 200 OK { installUrl: "https://github.com/apps/<slug>/installations/new?state=..." }
    FE->>GH: Browser redirects to GitHub App installation page

    User->>GH: Chooses account, selects repositories & approves permissions
    GH-->>BE: Redirects to /api/github/callback?installation_id=55123456&setup_action=install&code=abc123&state=...

    BE->>Redis: Validate & consume state nonce -> recover userId
    BE->>GH: POST https://github.com/login/oauth/access_token (client_id, client_secret, code)
    GH-->>BE: { access_token (ghu_...), expires_in: 28800, refresh_token (ghr_...) }
    BE->>GH: GET /user & GET /user/installations (Authorization: Bearer ghu_...)
    GH-->>BE: Confirm GitHub user & verify installation_id 55123456 belongs to user

    BE->>BE: Generate App JWT -> POST /app/installations/55123456/access_tokens
    GH-->>BE: { token: "ghs_...", expires_at: "2026-..." }
    BE->>BE: Encrypt tokens with AES-256-GCM
    BE->>DB: Update users doc (githubId, username, installationId, encrypted tokens)
    BE-->>FE: 302 Redirect -> http://localhost:5173/app/repos?github=connected
    FE->>BE: GET /api/repositories (loads synced repositories)
```

### Handling `setup_action` Values

GitHub appends a `setup_action` query parameter to `/api/github/callback`:

| `setup_action` | Meaning | Backend Behavior |
| :--- | :--- | :--- |
| `install` | User installed the app for the first time on their account/org. | Exchange `code`, verify installation ownership, save `installation_id` + encrypted tokens, sync accessible repos, redirect to `/app/repos?github=connected`. |
| `update` | User modified which repositories the app can access on an existing installation. | Re-verify ownership, refresh repository list from `GET /installation/repositories`, redirect to `/app/repos?github=updated`. |
| `request` | User in an organization lacked admin rights and requested an org admin to approve installation. | No `installation_id` is active yet; redirect to `/app/repos?github=pending_approval` and show an informative banner. |

---

## 4. Authentication Flow

A GitHub App uses **two distinct token types**. Understanding the difference prevents the most common integration bugs:

1. **App Authentication (JWT → Installation Access Token):** Acts as the **GitHub App installation** itself. Used by `backend` and BullMQ workers to read repository files, trees, and PR diffs—even when no user is actively logged into the browser.
2. **User Authorization (OAuth User-to-Server Token):** Acts **on behalf of a specific GitHub user** (`ghu_...`). Used during `/api/github/callback` to verify the user's GitHub identity (`GET /user`) and verify they actually have access to the reported `installation_id` (`GET /user/installations`).

### 4.1 Generating an App JWT & Installation Access Token

To obtain an Installation Access Token:

1. **Create an App JWT** signed with your `.pem` private key using **RS256**:
   - `iat` (Issued At): `now - 60` seconds (protects against minor clock drift between your server and GitHub).
   - `exp` (Expiration): `now + 600` seconds (**10 minutes maximum** allowed by GitHub).
   - `iss` (Issuer): Your `GITHUB_APP_ID`.
2. **Exchange the App JWT** at `POST /app/installations/{installation_id}/access_tokens` to get an installation token (`ghs_...`) valid for **1 hour**.

```javascript
// backend/src/services/githubAuth.service.js
import fs from 'fs';
import { App } from '@octokit/app';
import { Octokit } from '@octokit/rest';

function loadPrivateKey() {
  if (process.env.GITHUB_PRIVATE_KEY) {
    return process.env.GITHUB_PRIVATE_KEY.replace(/\\n/g, '\n');
  }
  return fs.readFileSync(process.env.GITHUB_PRIVATE_KEY_PATH, 'utf8');
}

const githubApp = new App({
  appId: process.env.GITHUB_APP_ID,
  privateKey: loadPrivateKey(),
  oauth: {
    clientId: process.env.GITHUB_CLIENT_ID,
    clientSecret: process.env.GITHUB_CLIENT_SECRET,
  },
  Octokit,
});

/**
 * Returns an authenticated Octokit instance scoped to a specific installation.
 * @octokit/app automatically signs the RS256 App JWT, requests an installation
 * access token, and caches/refreshes it when it approaches the 1-hour expiry.
 */
export async function getInstallationOctokit(installationId) {
  return githubApp.getInstallationOctokit(Number(installationId));
}
```

### 4.2 User Authorization (OAuth Code Exchange)

During `/api/github/callback`, exchange the temporary `code` for a user-to-server token:

```javascript
// backend/src/services/githubAuth.service.js
import axios from 'axios';

export async function exchangeOAuthCode(code) {
  const { data } = await axios.post(
    'https://github.com/login/oauth/access_token',
    {
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
    },
    {
      headers: { Accept: 'application/json' },
    }
  );

  if (data.error) {
    throw new Error(`GitHub OAuth error: ${data.error_description || data.error}`);
  }

  // Returns: { access_token, expires_in, refresh_token, refresh_token_expires_in, token_type, scope }
  return data;
}
```

### 4.3 Token Expiration & Refresh Strategy

| Token Type | Prefix | Lifetime | Refresh Mechanism |
| :--- | :--- | :--- | :--- |
| **App JWT** | *(JWT string)* | Max **10 minutes** | Re-signed locally on demand using the `.pem` private key. Never stored in DB. |
| **Installation Access Token** | `ghs_` | **1 hour** | Re-minted via `POST /app/installations/{id}/access_tokens` using a fresh App JWT whenever missing or within **5 minutes** of `expires_at`. |
| **User Access Token** | `ghu_` | **8 hours** *(when expiration enabled)* | Refreshed via `POST https://github.com/login/oauth/access_token` with `grant_type=refresh_token` and the encrypted `refresh_token` (`ghr_...`, valid 6 months). |

```javascript
// Refreshing an expired or soon-to-expire installation token backed by MongoDB
const REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before 1-hour expiry

export async function getValidInstallationToken(userDoc) {
  const {
    installationId,
    encryptedInstallationToken,
    installationTokenExpiresAt,
  } = userDoc.github;

  const isValid =
    encryptedInstallationToken &&
    installationTokenExpiresAt &&
    new Date(installationTokenExpiresAt).getTime() - Date.now() > REFRESH_BUFFER_MS;

  if (isValid) {
    return decryptToken(encryptedInstallationToken);
  }

  // Mint a fresh 1-hour installation token via App JWT
  const octokit = await getInstallationOctokit(installationId);
  const { token, expiresAt } = await octokit.auth({ type: 'installation' });

  userDoc.github.encryptedInstallationToken = encryptToken(token);
  userDoc.github.installationTokenExpiresAt = new Date(expiresAt);
  await userDoc.save();

  return token;
}
```

---

## 5. API Operations

All operations below run inside `backend/src/services/github.service.js` using an installation-scoped Octokit instance (`const octokit = await getInstallationOctokit(installationId)`).

---

### 5.1 List Repositories

Retrieves all repositories the user granted this GitHub App installation access to. Used when syncing repositories to MongoDB's `repositories` collection.

- **Endpoint:** `GET /installation/repositories`
- **Filtering:** Automatically scoped by the installation token for `installation_id` (optionally verify `installation_id` on the user record before querying).

**Octokit Code:**

```javascript
export async function listInstallationRepositories(installationId) {
  const octokit = await getInstallationOctokit(installationId);

  // paginate() automatically follows GitHub Link headers if >100 repos
  const repos = await octokit.paginate(
    octokit.rest.apps.listReposAccessibleToInstallation,
    { per_page: 100 }
  );

  return repos.map((repo) => ({
    githubRepoId: repo.id,
    installationId,
    owner: repo.owner.login,
    name: repo.name,
    fullName: repo.full_name,
    private: repo.private,
    defaultBranch: repo.default_branch,
    language: repo.language,
    htmlUrl: repo.html_url,
  }));
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/installation/repositories?per_page=100" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

**Sample Response:**

```json
{
  "total_count": 1,
  "repositories": [
    {
      "id": 812345678,
      "name": "Git-Analyzer",
      "full_name": "octocat/Git-Analyzer",
      "private": true,
      "owner": { "login": "octocat", "id": 583231 },
      "default_branch": "main",
      "language": "TypeScript",
      "html_url": "https://github.com/octocat/Git-Analyzer"
    }
  ]
}
```

---

### 5.2 Get Repository Details

Fetches authoritative metadata (default branch, visibility, size, description, stars) before starting an indexing job.

- **Endpoint:** `GET /repos/{owner}/{repo}`

**Octokit Code:**

```javascript
export async function getRepositoryDetails(installationId, owner, repo) {
  const octokit = await getInstallationOctokit(installationId);
  const { data } = await octokit.rest.repos.get({ owner, repo });

  return {
    githubRepoId: data.id,
    fullName: data.full_name,
    defaultBranch: data.default_branch,
    sizeKb: data.size,
    language: data.language,
    private: data.private,
    updatedAt: data.pushed_at,
  };
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/repos/octocat/Git-Analyzer" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

---

### 5.3 Get Repository Contents (File Tree)

Fetches the entire file tree of a branch in a **single API call** using Git Trees (`recursive=1`), avoiding dozens of nested directory API calls and conserving rate limits.

- **Endpoint:** `GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1`

**Octokit Code:**

```javascript
const IGNORED_DIRS = ['node_modules/', '.git/', 'dist/', 'build/', '__pycache__/', '.venv/'];
const ALLOWED_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.rs', '.md', '.yml', '.yaml', '.json'
]);

export async function getRepositoryFileTree(installationId, owner, repo, branch) {
  const octokit = await getInstallationOctokit(installationId);

  const { data } = await octokit.rest.git.getTree({
    owner,
    repo,
    tree_sha: branch,
    recursive: '1',
  });

  if (data.truncated) {
    console.warn(`Tree for ${owner}/${repo}@${branch} was truncated by GitHub (>100k entries).`);
  }

  return data.tree.filter((item) => {
    if (item.type !== 'blob') return false; // skip directory ("tree") entries
    if (item.size > 200 * 1024) return false; // skip files > 200 KB (minified bundles, assets)
    if (IGNORED_DIRS.some((dir) => item.path.startsWith(dir) || item.path.includes(`/${dir}`))) {
      return false;
    }
    const ext = item.path.slice(item.path.lastIndexOf('.')).toLowerCase();
    return ALLOWED_EXTENSIONS.has(ext);
  });
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/repos/octocat/Git-Analyzer/git/trees/main?recursive=1" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

**Sample Response:**

```json
{
  "sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3",
  "truncated": false,
  "tree": [
    { "path": "backend/src/app.js", "mode": "100644", "type": "blob", "sha": "e69de29bb2...", "size": 1482 },
    { "path": "ai-service/app/main.py", "mode": "100644", "type": "blob", "sha": "9b41fa8021...", "size": 934 }
  ]
}
```

---

### 5.4 Get File Content

Downloads the source code of an individual file at a specific branch or commit SHA. GitHub returns file contents Base64-encoded.

- **Endpoint:** `GET /repos/{owner}/{repo}/contents/{path}?ref={branch}`

**Octokit Code:**

```javascript
export async function getFileContent(installationId, owner, repo, path, branch) {
  const octokit = await getInstallationOctokit(installationId);

  const { data } = await octokit.rest.repos.getContent({
    owner,
    repo,
    path,
    ref: branch,
  });

  if (Array.isArray(data) || data.type !== 'file') {
    throw new Error(`Expected file at ${path}, received ${Array.isArray(data) ? 'directory' : data.type}`);
  }

  // GitHub includes newline characters inside base64 strings; Buffer handles them cleanly
  const content = Buffer.from(data.content, 'base64').toString('utf8');

  return {
    path: data.path,
    sha: data.sha,
    size: data.size,
    content,
  };
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/repos/octocat/Git-Analyzer/contents/backend/src/app.js?ref=main" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

---

### 5.5 List Pull Requests

Lists open pull requests (or `closed` / `all`) for display in the repository's Pull Requests tab.

- **Endpoint:** `GET /repos/{owner}/{repo}/pulls?state=open`

**Octokit Code:**

```javascript
export async function listPullRequests(installationId, owner, repo, state = 'open') {
  const octokit = await getInstallationOctokit(installationId);

  const { data } = await octokit.rest.pulls.list({
    owner,
    repo,
    state, // 'open' | 'closed' | 'all'
    sort: 'updated',
    direction: 'desc',
    per_page: 30,
  });

  return data.map((pr) => ({
    prNumber: pr.number,
    title: pr.title,
    state: pr.state,
    author: pr.user?.login,
    headBranch: pr.head.ref,
    baseBranch: pr.base.ref,
    headSha: pr.head.sha,
    htmlUrl: pr.html_url,
    createdAt: pr.created_at,
    updatedAt: pr.updated_at,
  }));
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/repos/octocat/Git-Analyzer/pulls?state=open&per_page=30" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

---

### 5.6 Get PR Details

Fetches full metadata for a specific Pull Request (body description, additions/deletions counts, changed file count, mergeable status, commit SHAs).

- **Endpoint:** `GET /repos/{owner}/{repo}/pulls/{pull_number}`

**Octokit Code:**

```javascript
export async function getPullRequestDetails(installationId, owner, repo, pullNumber) {
  const octokit = await getInstallationOctokit(installationId);

  const { data } = await octokit.rest.pulls.get({
    owner,
    repo,
    pull_number: Number(pullNumber),
  });

  return {
    prNumber: data.number,
    title: data.title,
    body: data.body || '',
    state: data.state,
    merged: data.merged,
    author: data.user?.login,
    headSha: data.head.sha,
    baseSha: data.base.sha,
    headRef: data.head.ref,
    baseRef: data.base.ref,
    additions: data.additions,
    deletions: data.deletions,
    changedFilesCount: data.changed_files,
  };
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/repos/octocat/Git-Analyzer/pulls/42" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

---

### 5.7 Get PR Files (Diff)

Retrieves the list of modified files and their unified diff `patch` hunks for AI Pull Request review (`ai-service/app/services/pr_analyzer.py`).

- **Endpoint:** `GET /repos/{owner}/{repo}/pulls/{pull_number}/files`

**Octokit Code:**

```javascript
export async function getPullRequestFiles(installationId, owner, repo, pullNumber) {
  const octokit = await getInstallationOctokit(installationId);

  // Paginate because a PR can modify up to 3,000 files (30 per page default)
  const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
    owner,
    repo,
    pull_number: Number(pullNumber),
    per_page: 100,
  });

  return files.map((file) => ({
    filename: file.filename,
    status: file.status, // 'added' | 'modified' | 'removed' | 'renamed'
    additions: file.additions,
    deletions: file.deletions,
    changes: file.changes,
    // Note: GitHub omits 'patch' for binary files or very large diffs (>1MB)
    patch: file.patch || null,
    previousFilename: file.previous_filename || null,
  }));
}
```

**REST API Equivalent:**

```bash
curl -X GET "https://api.github.com/repos/octocat/Git-Analyzer/pulls/42/files?per_page=100" \
  -H "Accept: application/vnd.github+json" \
  -H "Authorization: Bearer ghs_xxxxxxxxxxxxxxxxxxxx" \
  -H "X-GitHub-Api-Version: 2022-11-28"
```

**Sample Response:**

```json
[
  {
    "sha": "bbcd538c8e72b8c175046e27cc8f90707c331902",
    "filename": "backend/src/middleware/auth.js",
    "status": "modified",
    "additions": 4,
    "deletions": 1,
    "changes": 5,
    "patch": "@@ -10,7 +10,10 @@ export function requireAuth(req, res, next) {\n   const header = req.headers.authorization;\n-  const token = header.split(' ')[1];\n+  if (!header || !header.startsWith('Bearer ')) {\n+    return res.status(401).json({ error: 'Missing Bearer token' });\n+  }\n+  const token = header.slice(7);"
  }
]
```

---

## 6. Webhook Configuration

GitHub pushes real-time events to `POST /api/webhooks/github`. Because this endpoint is publicly reachable, **every request must be cryptographically verified** before any database write or BullMQ job is triggered.

### 6.1 Important GitHub Webhook Headers

| Header | Example Value | Purpose |
| :--- | :--- | :--- |
| `X-GitHub-Event` | `pull_request`, `push`, `installation` | Identifies the event type. |
| `X-GitHub-Delivery` | `72d3162e-cc78-11e3-81ab-4c9367dc0958` | Unique GUID for this delivery; used for **idempotency**. |
| `X-Hub-Signature-256` | `sha256=8f2a...` | HMAC-SHA256 signature of the raw request body using `GITHUB_WEBHOOK_SECRET`. |

### 6.2 Capturing Raw Body & Verifying HMAC-SHA256 Signatures

> **Critical Express Gotcha:** `express.json()` parses the body into an object and discards the exact raw bytes. Re-serializing with `JSON.stringify(req.body)` changes whitespace/key ordering and **breaks HMAC verification**. Always capture `req.rawBody` inside the `verify` hook of `express.json()`.

```javascript
// backend/src/app.js (excerpt)
app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      // Preserve raw Buffer for GitHub webhook signature verification
      if (req.originalUrl.startsWith('/api/webhooks/github')) {
        req.rawBody = buf;
      }
    },
  })
);
```

```javascript
// backend/src/middleware/verifyWebhook.js
import crypto from 'crypto';

export function verifyGithubSignature(req, res, next) {
  const signature = req.get('X-Hub-Signature-256');
  const secret = process.env.GITHUB_WEBHOOK_SECRET;

  if (!signature || !secret || !req.rawBody) {
    return res.status(401).json({ error: 'Missing webhook signature or raw payload' });
  }

  const expectedSignature =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');

  const receivedBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');

  // Use timingSafeEqual to prevent timing side-channel attacks
  if (
    receivedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(receivedBuf, expectedBuf)
  ) {
    return res.status(401).json({ error: 'Invalid webhook signature' });
  }

  return next();
}
```

### 6.3 Event Handling & Idempotency

GitHub expects a response within **10 seconds**; otherwise it marks the delivery as failed and may retry. Additionally, network retries can cause the same `X-GitHub-Delivery` UUID to arrive twice.

Use Redis `SET ... NX EX` to ensure each delivery ID is processed **at most once**:

```javascript
// backend/src/controllers/webhook.controller.js
import { redisConnection } from '../config/redis.js';
import { enqueuePrAnalysis, enqueueRepoIndexing } from '../services/queue.service.js';
import Repository from '../models/Repository.js';
import PullRequest from '../models/PullRequest.js';
import User from '../models/User.js';

export async function handleGithubWebhook(req, res) {
  const event = req.get('X-GitHub-Event');
  const deliveryId = req.get('X-GitHub-Delivery');

  if (!event || !deliveryId) {
    return res.status(400).json({ error: 'Missing GitHub event or delivery headers' });
  }

  // 1. Idempotency check (store deliveryId in Redis for 24 hours)
  const idempotencyKey = `webhook:delivery:${deliveryId}`;
  const isNewDelivery = await redisConnection.set(idempotencyKey, '1', 'EX', 86400, 'NX');
  if (!isNewDelivery) {
    return res.status(200).json({ status: 'duplicate_ignored', deliveryId });
  }

  const payload = req.body;

  // 2. Route by event type
  switch (event) {
    case 'pull_request': {
      const action = payload.action;
      if (['opened', 'synchronize', 'reopened'].includes(action)) {
        const repo = await Repository.findOne({ githubRepoId: payload.repository.id });
        if (repo) {
          const prDoc = await PullRequest.findOneAndUpdate(
            { repositoryId: repo._id, prNumber: payload.pull_request.number },
            {
              title: payload.pull_request.title,
              state: payload.pull_request.state,
              headSha: payload.pull_request.head.sha,
              baseBranch: payload.pull_request.base.ref,
              headBranch: payload.pull_request.head.ref,
              status: 'pending_review',
            },
            { upsert: true, new: true }
          );

          await enqueuePrAnalysis({
            repoId: repo._id.toString(),
            prId: prDoc._id.toString(),
            prNumber: payload.pull_request.number,
            installationId: payload.installation.id,
            owner: payload.repository.owner.login,
            name: payload.repository.name,
            headSha: payload.pull_request.head.sha,
          });
        }
      }
      break;
    }

    case 'push': {
      const repo = await Repository.findOne({ githubRepoId: payload.repository.id });
      const pushedBranch = payload.ref?.replace('refs/heads/', '');
      if (repo && pushedBranch === repo.defaultBranch) {
        await enqueueRepoIndexing({
          repoId: repo._id.toString(),
          installationId: payload.installation.id,
          owner: payload.repository.owner.login,
          name: payload.repository.name,
          branch: repo.defaultBranch,
          commitSha: payload.after,
        });
      }
      break;
    }

    case 'installation': {
      if (payload.action === 'deleted') {
        await User.updateMany(
          { 'github.installationId': payload.installation.id },
          {
            $unset: {
              'github.installationId': '',
              'github.encryptedInstallationToken': '',
              'github.installationTokenExpiresAt': '',
            },
          }
        );
      }
      break;
    }

    default:
      // Ignore unhandled events cleanly
      break;
  }

  // 3. Fast ack (<100ms)
  return res.status(202).json({ accepted: true, event, deliveryId });
}
```

#### Example `pull_request` (`opened`) Webhook Payload (Relevant Fields)

```json
{
  "action": "opened",
  "number": 42,
  "pull_request": {
    "id": 2094812031,
    "number": 42,
    "state": "open",
    "title": "feat: add rate-limit backoff to GitHub client",
    "user": { "login": "octocat" },
    "head": { "ref": "feat/rate-limit", "sha": "9fceb02d0ae598e95dc970b74767f19372d61af8" },
    "base": { "ref": "main", "sha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3" }
  },
  "repository": {
    "id": 812345678,
    "name": "Git-Analyzer",
    "full_name": "octocat/Git-Analyzer",
    "default_branch": "main",
    "owner": { "login": "octocat" }
  },
  "installation": {
    "id": 55123456
  }
}
```

---

## 7. Rate Limiting

### GitHub API Quotas

- **Primary Rate Limit:** Authenticated GitHub App installations receive **5,000 requests per hour** (scaling higher on GitHub Enterprise/large organizations).
- **Secondary Rate Limits:** Sending too many concurrent requests (e.g., `Promise.all` fetching 300 files simultaneously) triggers HTTP `403` or `429` with a `retry-after` header.

### Inspecting Quota Headers

Every GitHub REST response includes quota metadata:

```http
x-ratelimit-limit: 5000
x-ratelimit-remaining: 4812
x-ratelimit-used: 188
x-ratelimit-reset: 1732640400
```

### Handling Rate Limits & Exponential Backoff

Use Octokit's throttling plugin (`@octokit/plugin-throttling`) and bounded concurrency (`p-limit` or sequential batching) when fetching repository files:

```javascript
// backend/src/services/githubAuth.service.js (Octokit with throttling)
import { Octokit } from '@octokit/rest';
import { throttling } from '@octokit/plugin-throttling';

const ThrottledOctokit = Octokit.plugin(throttling);

export const CustomOctokit = ThrottledOctokit.defaults({
  throttle: {
    onRateLimit: (retryAfter, options, octokit, retryCount) => {
      octokit.log.warn(
        `Primary rate limit hit for ${options.method} ${options.url}. Retry #${retryCount} in ${retryAfter}s`
      );
      // Retry up to 3 times if wait <= 60s; otherwise let BullMQ backoff handle it
      return retryCount < 3 && retryAfter <= 60;
    },
    onSecondaryRateLimit: (retryAfter, options, octokit, retryCount) => {
      octokit.log.warn(
        `Secondary rate limit hit for ${options.method} ${options.url}. Waiting ${retryAfter}s`
      );
      return retryCount < 3;
    },
  },
});
```

### Best Practices to Conserve Quota

1. **Use `git/trees?recursive=1`** (1 API call) instead of traversing folders recursively with `/contents`.
2. **Track remaining quota** after indexing batches via `response.headers['x-ratelimit-remaining']`; if `< 200`, delay remaining BullMQ jobs until `x-ratelimit-reset * 1000`.
3. **Cap concurrent file downloads** to `5` requests at a time (never unbounded `Promise.all`) to avoid secondary rate limits.
4. **Skip non-code files** (`node_modules/`, lockfiles, images, binaries, files `> 200 KB`) before calling `repos.getContent`.

---

## 8. Security

| Threat / Risk | Mitigation Implemented in `Git-Analyzer` |
| :--- | :--- |
| **Leaked `.pem` Private Key or Secrets** | Keep `.pem` files and `.env` out of Git via `.gitignore`. Never send GitHub App secrets, private keys, or GitHub tokens to the frontend or Python AI service. |
| **Database Compromise Exposes Tokens** | Encrypt GitHub `access_token`, `refresh_token`, and cached installation tokens at rest in MongoDB using **AES-256-GCM** with a unique 12-byte IV per encryption. |
| **Forged Webhook Payloads** | Verify `X-Hub-Signature-256` against `req.rawBody` with `crypto.timingSafeEqual` in `verifyWebhook.js` before parsing or queuing jobs. |
| **Installation ID Hijacking (IDOR)** | During `/api/github/callback`, validate the Redis CSRF `state` nonce AND verify via `GET /user/installations` that the authenticated GitHub user owns `installation_id` before linking it in MongoDB. |
| **Over-Privileged App** | Follow the **Principle of Least Privilege**: request only `Contents: Read`, `Pull requests: Read`, `Metadata: Read`, and `Webhooks: Read & Write`. |
| **Oversized Repo / Diff DoS** | Enforce file size limits (`<= 200 KB`), max files per repo in MVP (e.g., `1,500` source files), and truncate oversized PR diffs before forwarding to `ai-service`. |

### AES-256-GCM Token Encryption Helper

```javascript
// backend/src/utils/encryption.js
import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY, 'hex'); // Must be 32 bytes (64 hex chars)

export function encryptToken(plaintext) {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12); // Recommended 96-bit IV for GCM
  const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Format: iv:authTag:ciphertext (all hex-encoded)
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptToken(encryptedValue) {
  if (!encryptedValue) return null;
  const [ivHex, authTagHex, ciphertextHex] = encryptedValue.split(':');

  const decipher = crypto.createDecipheriv(ALGORITHM, KEY, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, 'hex')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}
```

---

## 9. Local Development with Webhooks

GitHub cannot send webhook `POST` requests directly to `http://localhost:3001` because your local machine is behind a router/NAT. During development, use **smee.io** as a free webhook proxy.

```mermaid
flowchart LR
    GH["GitHub"] -->|"POST https://smee.io/<channel>"| Smee["smee.io Proxy"]
    Smee -->|"Server-Sent Events (SSE)"| Client["npx smee-client (Local)"]
    Client -->|"POST http://localhost:3001/api/webhooks/github"| BE["Local Node.js Backend (:3001)"]
```

### Setup Instructions

1. **Create a Smee Channel:**
   - Open [https://smee.io](https://smee.io) in your browser and click **Start a new channel**.
   - Copy your unique channel URL (e.g., `https://smee.io/AbCdEf123456`).
2. **Configure Your GitHub App:**
   - Paste `https://smee.io/AbCdEf123456` into **Webhook URL** in your GitHub App settings and click **Save changes**.
3. **Run the Smee Client Locally:**
   Start your Node.js backend on port `3001`, then in a second terminal run:
   ```bash
   npx smee-client --url https://smee.io/AbCdEf123456 --target http://localhost:3001/api/webhooks/github
   ```
   *(Optional: add `"webhook:dev": "smee -u $SMEE_URL -t http://localhost:3001/api/webhooks/github"` to `backend/package.json`.)*
4. **Verify Delivery:**
   - Open or update a Pull Request on an installed test repository.
   - Confirm `smee-client` logs `POST http://localhost:3001/api/webhooks/github - 202`.
   - Confirm in GitHub App settings → **Advanced** → **Recent Deliveries** that the delivery shows a green `202` checkmark.

> **Alternative:** If `smee.io` is unavailable on your network, you can use the GitHub CLI (`gh webhook forward`) or `ngrok http 3001` (updating the GitHub App Webhook URL whenever ngrok restarts).

---

## 10. Token Storage Schema

Consistent with the 7 MongoDB collections defined in `02-SYSTEM-ARCHITECTURE.md` and `03-DATABASE-SCHEMA.md` (`users`, `repositories`, `conversations`, `messages`, `indexing_jobs`, `pull_requests`, `reviews`), GitHub credentials and installation state are stored inside an embedded `github` subdocument on the **`users`** collection, while each repository in **`repositories`** references `installationId` and `ownerId`.

### Mongoose Schema (`backend/src/models/User.js`)

```javascript
// backend/src/models/User.js (GitHub integration fields)
import mongoose from 'mongoose';

const githubCredentialsSchema = new mongoose.Schema(
  {
    githubUserId: { type: Number, index: true, sparse: true },
    username: { type: String },
    avatarUrl: { type: String },

    // GitHub App installation metadata
    installationId: { type: Number, index: true, sparse: true },
    accountLogin: { type: String }, // User or Organization login where app is installed
    accountType: { type: String, enum: ['User', 'Organization'] },

    // Cached 1-hour installation access token (AES-256-GCM encrypted: "iv:authTag:ciphertext")
    encryptedInstallationToken: { type: String, select: false },
    installationTokenExpiresAt: { type: Date },

    // OAuth user-to-server tokens (AES-256-GCM encrypted, used for user-scoped verification)
    encryptedUserAccessToken: { type: String, select: false },
    userAccessTokenExpiresAt: { type: Date },
    encryptedUserRefreshToken: { type: String, select: false },
    userRefreshTokenExpiresAt: { type: Date },

    connectedAt: { type: Date },
    lastSyncedAt: { type: Date },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true },
    name: { type: String, required: true },
    passwordHash: { type: String, select: false }, // Optional if user signs in via GitHub OAuth
    github: { type: githubCredentialsSchema, default: () => ({}) },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
```

> **Note on `select: false`:** Marking encrypted token fields with `select: false` ensures Mongoose excludes them from normal queries (such as `GET /api/auth/me`) unless explicitly requested via `.select('+github.encryptedInstallationToken')` inside `githubAuth.service.js`.

### Example Stored MongoDB Document (`users` collection)

```json
{
  "_id": "674a1c8b8e12ab0012c33999",
  "email": "student@example.edu",
  "name": "Alex Rivera",
  "github": {
    "githubUserId": 583231,
    "username": "octocat",
    "avatarUrl": "https://avatars.githubusercontent.com/u/583231?v=4",
    "installationId": 55123456,
    "accountLogin": "octocat",
    "accountType": "User",
    "encryptedInstallationToken": "9a1f2c3d4e5f6a7b8c9d0e1f:4b8c2a19d7e6f5043210abcd9876ef01:7d8e9f0a1b2c3d4e5f60718293a4b5c6...",
    "installationTokenExpiresAt": "2026-11-26T16:00:00.000Z",
    "encryptedUserAccessToken": "1b2c3d4e5f6a7b8c9d0e1f2a:8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d:4f5e6d7c8b9a0123456789abcdef0123...",
    "userAccessTokenExpiresAt": "2026-11-26T23:00:00.000Z",
    "encryptedUserRefreshToken": "3c4d5e6f7a8b9c0d1e2f3a4b:11223344556677889900aabbccddeeff:aa11bb22cc33dd44ee55ff6677889900...",
    "userRefreshTokenExpiresAt": "2027-05-25T15:00:00.000Z",
    "connectedAt": "2026-11-26T15:00:00.000Z",
    "lastSyncedAt": "2026-11-26T15:02:14.000Z"
  },
  "createdAt": "2026-11-26T14:55:00.000Z",
  "updatedAt": "2026-11-26T15:02:14.000Z"
}
```

### Linking Repositories (`repositories` collection)

Each document in `repositories` stores `userId` and `installationId` so BullMQ workers know which GitHub App installation to authenticate against when indexing or analyzing PRs:

```json
{
  "_id": "674a1d108e12ab0012c34001",
  "userId": "674a1c8b8e12ab0012c33999",
  "githubRepoId": 812345678,
  "installationId": 55123456,
  "owner": "octocat",
  "name": "Git-Analyzer",
  "fullName": "octocat/Git-Analyzer",
  "defaultBranch": "main",
  "indexingStatus": "indexed",
  "lastIndexedCommitSha": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3"
}
```
