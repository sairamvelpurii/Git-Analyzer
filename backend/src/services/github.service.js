import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { App } from '@octokit/app';
import { Octokit } from '@octokit/rest';
import axios from 'axios';
import { config } from '../config/config.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { buildFileTree, isIndexableFile, isSafeRepoPath } from '../utils/fileFilter.js';

/**
 * GitHub App & Octokit Integration Service
 *
 * All GitHub API communication lives in this module. Neither the React frontend
 * nor the Python AI service talks to GitHub directly.
 */

let cachedApp = null;
const oauthStateStore = new Map();
const STATE_TTL_MS = 10 * 60 * 1000;

/**
 * Loads the GitHub App RSA private key from env string or `.pem` file path.
 */
function loadPrivateKey() {
  if (config.github.privateKey) {
    return config.github.privateKey.replace(/\\n/g, '\n');
  }
  if (config.github.privateKeyPath) {
    const resolved = path.resolve(config.github.privateKeyPath);
    if (fs.existsSync(resolved)) {
      return fs.readFileSync(resolved, 'utf8');
    }
  }
  return '';
}

/**
 * Returns whether GitHub App credentials are present in environment variables.
 */
export function isGitHubAppConfigured() {
  return Boolean(
    config.github.appId &&
      config.github.appSlug &&
      config.github.clientId &&
      config.github.clientSecret &&
      loadPrivateKey(),
  );
}

/**
 * Lazily constructs and caches the `@octokit/app` instance.
 */
function getGitHubApp() {
  if (cachedApp) return cachedApp;

  const privateKey = loadPrivateKey();
  if (!config.github.appId || !privateKey) {
    throw new ApiError(
      503,
      ERROR_CODES.GITHUB_NOT_CONFIGURED,
      'GitHub App credentials are not configured yet in backend/.env',
    );
  }

  cachedApp = new App({
    appId: config.github.appId,
    privateKey,
    oauth: {
      clientId: config.github.clientId,
      clientSecret: config.github.clientSecret,
    },
    Octokit,
  });

  return cachedApp;
}

/**
 * Creates a short-lived CSRF state token mapping back to the requesting `userId`
 * before redirecting the user to GitHub's App installation screen.
 */
export function issueOAuthState(userId, redirectTo = '/app/repos') {
  // Restrict redirect targets strictly to internal `/app/...` paths to prevent open redirects
  const safeRedirect =
    typeof redirectTo === 'string' && redirectTo.startsWith('/app')
      ? redirectTo
      : '/app/repos';

  const state = crypto.randomBytes(24).toString('hex');
  oauthStateStore.set(state, {
    userId: userId.toString(),
    redirectTo: safeRedirect,
    expiresAt: Date.now() + STATE_TTL_MS,
  });

  return state;
}

/**
 * Consumes a single-use OAuth state token and returns `{ userId, redirectTo }`.
 */
export function consumeOAuthState(state) {
  if (!state || typeof state !== 'string') {
    throw new ApiError(400, ERROR_CODES.INVALID_OAUTH_STATE, 'Missing OAuth state token');
  }

  const record = oauthStateStore.get(state);
  oauthStateStore.delete(state);

  if (!record || Date.now() > record.expiresAt) {
    throw new ApiError(
      400,
      ERROR_CODES.INVALID_OAUTH_STATE,
      'GitHub authorization state expired or invalid. Please retry.',
    );
  }

  return {
    userId: record.userId,
    redirectTo: record.redirectTo,
  };
}

/**
 * Builds the GitHub App installation URL with CSRF state protection.
 */
export function buildInstallUrl(userId, redirectTo) {
  if (!config.github.appSlug) {
    throw new ApiError(
      503,
      ERROR_CODES.GITHUB_NOT_CONFIGURED,
      'GITHUB_APP_SLUG is not configured in backend/.env',
    );
  }

  const state = issueOAuthState(userId, redirectTo);
  return `https://github.com/apps/${encodeURIComponent(config.github.appSlug)}/installations/new?state=${encodeURIComponent(state)}`;
}

/**
 * Exchanges a temporary GitHub OAuth `code` for a user access token and profile.
 */
export async function exchangeOAuthCode(code) {
  if (!config.github.clientId || !config.github.clientSecret) {
    throw new ApiError(
      503,
      ERROR_CODES.GITHUB_NOT_CONFIGURED,
      'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET are not configured',
    );
  }

  const tokenResp = await axios.post(
    'https://github.com/login/oauth/access_token',
    {
      client_id: config.github.clientId,
      client_secret: config.github.clientSecret,
      code,
    },
    {
      headers: { Accept: 'application/json' },
      timeout: 15000,
    },
  );

  if (tokenResp.data?.error || !tokenResp.data?.access_token) {
    throw new ApiError(
      502,
      ERROR_CODES.GITHUB_API_ERROR,
      tokenResp.data?.error_description || 'Failed to exchange GitHub OAuth code',
    );
  }

  const userOctokit = new Octokit({ auth: tokenResp.data.access_token });
  const { data: ghUser } = await userOctokit.rest.users.getAuthenticated();

  return {
    accessToken: tokenResp.data.access_token,
    githubId: String(ghUser.id),
    githubUsername: ghUser.login,
    avatarUrl: ghUser.avatar_url || null,
  };
}

/**
 * Parses a GitHub repository input (`https://github.com/owner/repo` or `owner/repo`)
 * into normalized `{ owner, repo, fullName }`.
 */
export function parseRepoInput(input) {
  const trimmed = String(input || '').trim().replace(/\/+$/, '');
  const urlMatch = trimmed.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/.*)?$/i,
  );
  if (urlMatch) {
    const [, owner, repo] = urlMatch;
    return { owner, repo, fullName: `${owner}/${repo}` };
  }

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    const [, owner, repo] = slugMatch;
    return { owner, repo, fullName: `${owner}/${repo}` };
  }

  throw new ApiError(
    400,
    ERROR_CODES.VALIDATION_ERROR,
    'Please enter a valid GitHub repository URL (e.g. https://github.com/owner/repo) or owner/repo.',
  );
}

/**
 * Obtains an installation-scoped Octokit instance (minting 1-hour installation tokens).
 */
export async function getInstallationOctokit(installationId) {
  const app = getGitHubApp();
  return app.getInstallationOctokit(Number(installationId));
}

/**
 * Resolves either an installation-authenticated Octokit client (for private repos & writes)
 * or an unauthenticated/public Octokit client (for public repositories connected by URL).
 */
async function getOctokitForRepo(installationId) {
  if (installationId) {
    return getInstallationOctokit(installationId);
  }
  const publicToken = process.env.GITHUB_PUBLIC_TOKEN || '';
  return new Octokit(publicToken ? { auth: publicToken } : {});
}

/**
 * Lists all GitHub repositories granted to the given GitHub App installation.
 */
export async function listInstallationRepositories(installationId) {
  const octokit = await getInstallationOctokit(installationId);

  const repos = await octokit.paginate(
    octokit.rest.apps.listReposAccessibleToInstallation,
    { per_page: 100 },
  );

  return repos.map((repo) => ({
    githubId: repo.id,
    name: repo.name,
    owner: repo.owner.login,
    fullName: repo.full_name,
    description: repo.description || '',
    defaultBranch: repo.default_branch,
    language: repo.language || null,
    isPrivate: Boolean(repo.private),
    installationId: Number(installationId),
    htmlUrl: repo.html_url,
  }));
}

/**
 * Fetches authoritative repository metadata and latest commit SHA on `branch`.
 */
export async function getRepositoryDetails(installationId, owner, repo, targetBranch = null) {
  const octokit = await getOctokitForRepo(installationId);
  let data;
  try {
    ({ data } = await octokit.rest.repos.get({ owner, repo }));
  } catch (err) {
    if (err.status === 404) {
      throw new ApiError(
        404,
        ERROR_CODES.NOT_FOUND,
        `GitHub repository "${owner}/${repo}" was not found or is private. Connect the GitHub App for private repositories.`,
      );
    }
    throw new ApiError(
      502,
      ERROR_CODES.GITHUB_API_ERROR,
      err.message || `Failed to load repository metadata for ${owner}/${repo}`,
    );
  }
  const branch = targetBranch || data.default_branch;

  let headCommitSha = null;
  try {
    const { data: commitData } = await octokit.rest.repos.getCommit({
      owner,
      repo,
      ref: branch,
    });
    headCommitSha = commitData.sha;
  } catch {
    headCommitSha = null;
  }

  let langMap = {};
  try {
    ({ data: langMap } = await octokit.rest.repos.listLanguages({ owner, repo }));
  } catch {
    langMap = {};
  }

  return {
    githubId: data.id,
    fullName: data.full_name,
    name: data.name,
    owner: data.owner.login,
    description: data.description || '',
    defaultBranch: data.default_branch,
    language: data.language || null,
    languages: Object.keys(langMap || {}),
    isPrivate: Boolean(data.private),
    headCommitSha,
  };
}

/**
 * Lists Git branches available in a connected GitHub repository.
 */
export async function listBranches(installationId, owner, repo) {
  const octokit = await getOctokitForRepo(installationId);
  const { data } = await octokit.rest.repos.listBranches({
    owner,
    repo,
    per_page: 100,
  });
  return (data || []).map((branch) => ({
    name: branch.name,
    commitSha: branch.commit?.sha || '',
    isProtected: Boolean(branch.protected),
  }));
}

/**
 * Fetches the recursive Git tree for a repository branch and returns both:
 * - nested `tree` nodes for the UI File Explorer
 * - flat `indexableFiles` list for RAG indexing
 */
export async function getRepositoryTree(installationId, owner, repo, branch) {
  const octokit = await getOctokitForRepo(installationId);
  const { data } = await octokit.rest.git.getTree({
    owner,
    repo,
    tree_sha: branch,
    recursive: '1',
  });

  const filteredEntries = (data.tree || []).filter(
    (item) => item.type === 'blob' && isIndexableFile(item.path, item.size || 0),
  );

  return {
    commitSha: data.sha,
    truncated: Boolean(data.truncated),
    tree: buildFileTree(filteredEntries),
    indexableFiles: filteredEntries.map((item) => ({
      path: item.path,
      size: item.size || 0,
      sha: item.sha,
    })),
  };
}

/**
 * Downloads UTF-8 file content from GitHub for a specific path and branch.
 */
export async function getFileContent(installationId, owner, repo, filePath, branch) {
  if (!isSafeRepoPath(filePath)) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid file path');
  }

  // Fast unauthenticated download path for public repos without consuming REST API rate quota
  if (!installationId && !process.env.GITHUB_PUBLIC_TOKEN) {
    try {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
      const rawRes = await axios.get(rawUrl, {
        responseType: 'text',
        transformResponse: [(v) => v],
        timeout: 15000,
      });
      const content = typeof rawRes.data === 'string' ? rawRes.data : String(rawRes.data ?? '');
      return {
        path: filePath,
        sha: null,
        size: Buffer.byteLength(content, 'utf8'),
        content,
      };
    } catch {
      // Fallback transparently to Octokit REST API below
    }
  }

  const octokit = await getOctokitForRepo(installationId);
  const { data } = await octokit.rest.repos.getContent({
    owner,
    repo,
    path: filePath,
    ref: branch,
  });

  if (Array.isArray(data) || data.type !== 'file') {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Requested path is not a file');
  }

  const content = Buffer.from(data.content || '', 'base64').toString('utf8');

  return {
    path: data.path,
    sha: data.sha,
    size: data.size,
    content,
  };
}

/**
 * Lists pull requests from GitHub for a connected repository.
 */
export async function listPullRequests(installationId, owner, repo, state = 'all') {
  const octokit = await getOctokitForRepo(installationId);
  const { data } = await octokit.rest.pulls.list({
    owner,
    repo,
    state,
    sort: 'updated',
    direction: 'desc',
    per_page: 30,
  });

  return data.map((pr) => ({
    githubPrNumber: pr.number,
    title: pr.title,
    description: pr.body || '',
    author: pr.user?.login || 'unknown',
    baseBranch: pr.base.ref,
    headBranch: pr.head.ref,
    headSha: pr.head.sha,
    state: pr.merged_at ? 'merged' : pr.state,
    url: pr.html_url,
  }));
}

/**
 * Fetches detailed PR counts + changed files with unified diff patches.
 */
export async function getPullRequestDetailsAndFiles(
  installationId,
  owner,
  repo,
  pullNumber,
) {
  const octokit = await getOctokitForRepo(installationId);

  const [{ data: pr }, files] = await Promise.all([
    octokit.rest.pulls.get({ owner, repo, pull_number: Number(pullNumber) }),
    octokit.paginate(octokit.rest.pulls.listFiles, {
      owner,
      repo,
      pull_number: Number(pullNumber),
      per_page: 100,
    }),
  ]);

  return {
    pullRequest: {
      githubPrNumber: pr.number,
      title: pr.title,
      description: pr.body || '',
      author: pr.user?.login || 'unknown',
      baseBranch: pr.base.ref,
      headBranch: pr.head.ref,
      headSha: pr.head.sha,
      state: pr.merged ? 'merged' : pr.state,
      changedFiles: pr.changed_files,
      additions: pr.additions,
      deletions: pr.deletions,
      url: pr.html_url,
    },
    files: files.map((file) => ({
      filename: file.filename,
      status: file.status,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch || null,
    })),
  };
}

/**
 * Publishes an AI code review summary comment directly onto a GitHub Pull Request.
 */
export async function createPullRequestReview(
  installationId,
  owner,
  repo,
  pullNumber,
  { body, event = 'COMMENT' },
) {
  const octokit = await getInstallationOctokit(installationId);
  const { data } = await octokit.rest.pulls.createReview({
    owner,
    repo,
    pull_number: Number(pullNumber),
    body,
    event,
  });

  return {
    id: data.id,
    htmlUrl: data.html_url || null,
    state: data.state,
  };
}
