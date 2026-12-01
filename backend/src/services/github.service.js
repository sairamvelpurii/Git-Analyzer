import axios from 'axios';
import { Octokit } from '@octokit/rest';
import { config } from '../config/config.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { isIndexableFile } from '../utils/fileFilter.js';

const GITHUB_OWNER_REPO_SEGMENT = /^[A-Za-z0-9._-]+$/;

/**
 * Create an Octokit REST client for public GitHub repositories.
 * Uses optional `GITHUB_PUBLIC_TOKEN` when configured to raise rate limits to 5,000 req/hr.
 */
export function getPublicOctokit() {
  const token = config.githubPublicToken?.trim();
  return new Octokit({
    ...(token ? { auth: token } : {}),
    userAgent: 'GitAnalyzer-Codebase-Assistant/1.0',
  });
}

/**
 * Validate and extract `{ owner, name, fullName }` from a GitHub URL or `owner/repo` string.
 * Enforces strict hostname and segment validation to prevent SSRF or path traversal.
 */
export function parseRepoInput(input) {
  const raw = String(input || '').trim();
  if (!raw) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'GitHub repository URL is required');
  }

  let owner = '';
  let name = '';

  if (/^https?:\/\//i.test(raw)) {
    let parsedUrl;
    try {
      parsedUrl = new URL(raw);
    } catch {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid GitHub repository URL');
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (hostname !== 'github.com' && hostname !== 'www.github.com') {
      throw new ApiError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Only public github.com repository URLs are supported',
      );
    }

    const parts = parsedUrl.pathname
      .replace(/\.git$/i, '')
      .split('/')
      .filter(Boolean);

    if (parts.length < 2) {
      throw new ApiError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'GitHub URL must point to a repository (e.g. https://github.com/owner/repo)',
      );
    }

    [owner, name] = parts;
  } else {
    const cleaned = raw.replace(/^github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length !== 2) {
      throw new ApiError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Enter a valid GitHub URL (https://github.com/owner/repo) or owner/repo',
      );
    }
    [owner, name] = parts;
  }

  if (
    !GITHUB_OWNER_REPO_SEGMENT.test(owner) ||
    !GITHUB_OWNER_REPO_SEGMENT.test(name) ||
    owner === '.' ||
    owner === '..' ||
    name === '.' ||
    name === '..'
  ) {
    throw new ApiError(
      400,
      ERROR_CODES.VALIDATION_ERROR,
      'Invalid GitHub owner or repository name',
    );
  }

  return {
    owner,
    name,
    fullName: `${owner}/${name}`,
  };
}

function translateGitHubError(err, fallbackMessage) {
  if (err instanceof ApiError) {
    return err;
  }

  const status = err?.status || err?.response?.status;
  const message = err?.response?.data?.message || err?.message || fallbackMessage;

  if (status === 404) {
    return new ApiError(
      404,
      ERROR_CODES.NOT_FOUND,
      'GitHub repository not found or is private. Only public repositories are supported.',
    );
  }

  if (status === 403 || status === 429) {
    const rateRemaining = err?.response?.headers?.['x-ratelimit-remaining'];
    if (rateRemaining === '0' || /rate limit/i.test(message)) {
      return new ApiError(
        429,
        ERROR_CODES.RATE_LIMITED,
        'GitHub public API rate limit reached. Add GITHUB_PUBLIC_TOKEN in backend/.env or wait a few minutes and try again.',
      );
    }
    return new ApiError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Access to this GitHub repository was denied. Make sure the repository is public.',
    );
  }

  return new ApiError(
    502,
    ERROR_CODES.GITHUB_API_ERROR,
    `${fallbackMessage}: ${message}`,
  );
}

const REPO_CACHE_TTL_MS = 5 * 60 * 1000;
const repoMetadataCache = new Map();

/**
 * Fetch public repository metadata (and latest branch commit SHA when requested).
 * Caches successful lookups briefly to avoid wasting GitHub REST API rate limits
 * across Preview -> Connect -> Index flows.
 */
export async function getRepositoryDetails(
  owner,
  repo,
  branchOverride,
  { includeCommitSha = false } = {},
) {
  const cacheKey = `${owner.toLowerCase()}/${repo.toLowerCase()}:${branchOverride || ''}:${includeCommitSha ? '1' : '0'}`;
  const cached = repoMetadataCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const octokit = getPublicOctokit();
  try {
    const { data } = await octokit.rest.repos.get({ owner, repo });

    if (data.private) {
      throw new ApiError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Private repositories are not supported in GitAnalyzer. Please enter a public GitHub repository URL.',
      );
    }

    const defaultBranch = branchOverride?.trim() || data.default_branch || 'main';
    let headCommitSha = null;
    if (includeCommitSha) {
      try {
        const branchRes = await octokit.rest.repos.getBranch({
          owner: data.owner?.login || owner,
          repo: data.name || repo,
          branch: defaultBranch,
        });
        headCommitSha = branchRes.data?.commit?.sha || null;
      } catch {
        // Non-fatal if branch lookup fails on an empty repo
      }
    }

    const result = {
      githubId: Number(data.id),
      owner: data.owner?.login || owner,
      name: data.name || repo,
      fullName: data.full_name || `${owner}/${repo}`,
      description: data.description || '',
      defaultBranch,
      headCommitSha,
      language: data.language || null,
      primaryLanguage: data.language || null,
      stars: Number(data.stargazers_count || 0),
      stargazersCount: Number(data.stargazers_count || 0),
      isPrivate: Boolean(data.private),
      htmlUrl: data.html_url || `https://github.com/${owner}/${repo}`,
    };

    repoMetadataCache.set(cacheKey, {
      expiresAt: Date.now() + REPO_CACHE_TTL_MS,
      value: result,
    });
    return result;
  } catch (err) {
    throw translateGitHubError(err, 'Failed to fetch GitHub repository metadata');
  }
}

/**
 * Parse and validate a public GitHub repository URL, returning normalized metadata.
 */
export async function validatePublicRepository(urlOrSlug) {
  const parsed = parseRepoInput(urlOrSlug);
  const details = await getRepositoryDetails(parsed.owner, parsed.name);
  return {
    valid: true,
    ...details,
  };
}

/**
 * Fetch the recursive git tree for a repository branch.
 */
export async function getRepositoryTree(owner, repo, branch) {
  const octokit = getPublicOctokit();
  try {
    const branchInfo = await octokit.rest.repos.getBranch({ owner, repo, branch });
    const commitSha = branchInfo.data.commit.sha;
    const { data: treeData } = await octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: commitSha,
      recursive: '1',
    });

    const tree = (treeData.tree || [])
      .filter((item) => item.type === 'blob')
      .map((item) => ({
        path: item.path,
        sha: item.sha,
        size: Number(item.size || 0),
        type: 'blob',
      }));

    const indexableFiles = tree.filter((item) => isIndexableFile(item.path, item.size));

    return {
      commitSha,
      tree,
      indexableFiles,
      totalTreeEntries: tree.length,
      truncated: Boolean(treeData.truncated),
    };
  } catch (err) {
    throw translateGitHubError(err, `Failed to load file tree for ${owner}/${repo}`);
  }
}

/**
 * Fetch decoded UTF-8 file content from a public repository.
 * Uses `raw.githubusercontent.com` first to save REST API quota, with Octokit contents fallback.
 */
export async function getFileContent(owner, repo, filePath, ref) {
  const encodedPath = filePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(ref)}/${encodedPath}`;

  try {
    const response = await axios.get(rawUrl, {
      timeout: 15000,
      responseType: 'text',
      transformResponse: [(data) => data],
      validateStatus: (status) => status >= 200 && status < 300,
    });
    if (typeof response.data === 'string') {
      return {
        path: filePath,
        content: response.data,
        encoding: 'utf8',
        sizeBytes: Buffer.byteLength(response.data, 'utf8'),
      };
    }
  } catch {
    // Fallback to Octokit REST contents endpoint below
  }

  const octokit = getPublicOctokit();
  try {
    const { data } = await octokit.rest.repos.getContent({
      owner,
      repo,
      path: filePath,
      ref,
    });

    if (Array.isArray(data) || data.type !== 'file') {
      throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, `Path "${filePath}" is not a file`);
    }

    const decoded =
      data.encoding === 'base64' && typeof data.content === 'string'
        ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8')
        : typeof data.content === 'string'
          ? data.content
          : '';

    return {
      path: filePath,
      content: decoded,
      encoding: 'utf8',
      sizeBytes: Buffer.byteLength(decoded, 'utf8'),
    };
  } catch (err) {
    throw translateGitHubError(err, `Failed to download "${filePath}"`);
  }
}

export function createGitHubLoaderClient() {
  return {
    getRepositoryTree,
    getFileContent,
  };
}
