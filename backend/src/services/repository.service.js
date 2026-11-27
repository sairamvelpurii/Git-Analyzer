import { Conversation } from '../models/Conversation.js';
import { IndexingJob } from '../models/IndexingJob.js';
import { Message } from '../models/Message.js';
import { PullRequest } from '../models/PullRequest.js';
import { Repository } from '../models/Repository.js';
import { Review } from '../models/Review.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { detectLanguage } from '../utils/fileFilter.js';
import * as aiService from './ai.service.js';
import * as githubService from './github.service.js';

/**
 * Escapes regex special characters so user search queries cannot cause ReDoS.
 */
function escapeRegex(input) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeRepository(repoDoc, extras = {}) {
  return {
    id: repoDoc._id.toString(),
    githubId: repoDoc.githubId,
    fullName: repoDoc.fullName,
    name: repoDoc.name,
    owner: repoDoc.owner,
    description: repoDoc.description || '',
    defaultBranch: repoDoc.defaultBranch,
    indexedBranches: repoDoc.indexedBranches || [],
    autoPublishPrReviews: Boolean(repoDoc.autoPublishPrReviews),
    language: repoDoc.language,
    languages: repoDoc.languages || [],
    isPrivate: repoDoc.isPrivate,
    installationId: repoDoc.installationId,
    indexingStatus: repoDoc.indexingStatus,
    lastIndexedAt: repoDoc.lastIndexedAt,
    lastIndexedCommit: repoDoc.lastIndexedCommit,
    totalFiles: repoDoc.totalFiles,
    totalChunks: repoDoc.totalChunks,
    connectedAt: repoDoc.connectedAt,
    ...extras,
  };
}

/**
 * Lists repositories owned by `userId` with filtering and pagination.
 */
export async function listRepositories(
  userId,
  { page = 1, limit = 20, status, language, search } = {},
) {
  const filter = { userId };
  if (status) filter.indexingStatus = status;
  if (language) filter.language = new RegExp(`^${escapeRegex(language)}$`, 'i');
  if (search) filter.fullName = new RegExp(escapeRegex(search.trim()), 'i');

  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Repository.find(filter).sort({ connectedAt: -1 }).skip(skip).limit(limit),
    Repository.countDocuments(filter),
  ]);

  return {
    repositories: docs.map((doc) => serializeRepository(doc)),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Connects a GitHub repository either via the user's GitHub App installation (`githubId` provided)
 * OR directly by public GitHub URL / `owner/repo` slug (`installationId = null`).
 */
export async function connectRepository(
  user,
  { githubId, fullName, repoUrl, defaultBranch },
  ghClient = githubService,
) {
  let targetOwner;
  let targetRepo;
  let installationId = null;

  if (githubId && user.installationId) {
    const accessibleRepos = await ghClient.listInstallationRepositories(user.installationId);
    const matched = accessibleRepos.find(
      (r) =>
        r.githubId === githubId ||
        (fullName && r.fullName.toLowerCase() === fullName.toLowerCase()),
    );

    if (!matched) {
      throw new ApiError(
        403,
        ERROR_CODES.FORBIDDEN,
        'Your GitHub App installation does not grant access to this repository.',
      );
    }
    targetOwner = matched.owner;
    targetRepo = matched.name;
    installationId = user.installationId;
  } else if (githubId && !user.installationId) {
    throw new ApiError(
      400,
      ERROR_CODES.GITHUB_NOT_CONNECTED,
      'Please install and connect the GitHub App before adding private repositories, or paste a public repository URL.',
    );
  } else {
    const parsed = (ghClient.parseRepoInput || githubService.parseRepoInput)(
      repoUrl || fullName,
    );
    targetOwner = parsed.owner;
    targetRepo = parsed.repo;
    installationId = user.installationId || null;
  }

  const details = await ghClient.getRepositoryDetails(
    installationId,
    targetOwner,
    targetRepo,
  );

  if (details.isPrivate && !installationId) {
    throw new ApiError(
      403,
      ERROR_CODES.FORBIDDEN,
      `Repository "${details.fullName}" is private. Connect the GitHub App in Settings to access private repositories.`,
    );
  }

  const existing = await Repository.findOne({
    userId: user._id,
    githubId: details.githubId,
  });
  if (existing) {
    throw new ApiError(
      409,
      ERROR_CODES.CONFLICT,
      `Repository ${details.fullName} is already connected.`,
    );
  }

  const created = await Repository.create({
    userId: user._id,
    githubId: details.githubId,
    fullName: details.fullName,
    name: details.name,
    owner: details.owner,
    description: details.description,
    defaultBranch: defaultBranch || details.defaultBranch,
    language: details.language,
    languages: details.languages,
    isPrivate: details.isPrivate,
    installationId,
    indexingStatus: 'pending',
    lastIndexedCommit: details.headCommitSha,
  });

  return serializeRepository(created, { pullRequestCount: 0, conversationCount: 0 });
}

/**
 * Fetches a single repository owned by `userId`. Never queries without `userId`.
 */
export async function getOwnedRepository(userId, repositoryId) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const [pullRequestCount, conversationCount] = await Promise.all([
    PullRequest.countDocuments({ repositoryId: repo._id, userId }),
    Conversation.countDocuments({ repositoryId: repo._id, userId }),
  ]);

  return serializeRepository(repo, { pullRequestCount, conversationCount });
}

/**
 * Disconnects a repository and performs cascade cleanup across MongoDB + Qdrant.
 */
export async function disconnectRepository(userId, repositoryId, purgeVectorsFn) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const conversations = await Conversation.find({ repositoryId: repo._id, userId }).select('_id');
  const conversationIds = conversations.map((c) => c._id);

  await Promise.all([
    conversationIds.length > 0
      ? Message.deleteMany({ conversationId: { $in: conversationIds } })
      : Promise.resolve(),
    Conversation.deleteMany({ repositoryId: repo._id, userId }),
    IndexingJob.deleteMany({ repositoryId: repo._id, userId }),
    Review.deleteMany({ repositoryId: repo._id, userId }),
    PullRequest.deleteMany({ repositoryId: repo._id, userId }),
    Repository.deleteOne({ _id: repo._id, userId }),
  ]);

  let vectorsRemoved = false;
  if (typeof purgeVectorsFn === 'function') {
    vectorsRemoved = await purgeVectorsFn(repo._id.toString());
  }

  return {
    deletedRepositoryId: repo._id.toString(),
    vectorsRemoved,
  };
}

/**
 * Retrieves repository file tree from GitHub after verifying ownership.
 */
export async function getRepositoryFiles(
  userId,
  repositoryId,
  { branch } = {},
  ghClient = githubService,
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  return ghClient.getRepositoryTree(
    repo.installationId,
    repo.owner,
    repo.name,
    branch || repo.defaultBranch,
  );
}

/**
 * Reads a single repository file from GitHub after verifying ownership.
 */
export async function getRepositoryFileContent(
  userId,
  repositoryId,
  filePath,
  { branch } = {},
  ghClient = githubService,
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const file = await ghClient.getFileContent(
    repo.installationId,
    repo.owner,
    repo.name,
    filePath,
    branch || repo.defaultBranch,
  );

  return {
    ...file,
    language: detectLanguage(file.path) || 'text',
  };
}

/**
 * Lists GitHub branches + indexed branch badges for a repository owned by `userId`.
 */
export async function getRepositoryBranches(
  userId,
  repositoryId,
  ghClient = githubService,
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const indexedSet = new Set(repo.indexedBranches || []);
  if (repo.indexingStatus === 'completed' && indexedSet.size === 0) {
    indexedSet.add(repo.defaultBranch);
  }

  let remoteBranches = [];
  if (ghClient?.isGitHubAppConfigured?.() !== false && typeof ghClient?.listBranches === 'function') {
    try {
      remoteBranches = await ghClient.listBranches(
        repo.installationId,
        repo.owner,
        repo.name,
      );
    } catch {
      remoteBranches = [];
    }
  }

  const byName = new Map();
  for (const rb of remoteBranches) {
    byName.set(rb.name, {
      name: rb.name,
      commitSha: rb.commitSha || '',
      isProtected: Boolean(rb.isProtected),
      isDefault: rb.name === repo.defaultBranch,
      isIndexed: indexedSet.has(rb.name),
    });
  }

  for (const name of [repo.defaultBranch, ...indexedSet]) {
    if (name && !byName.has(name)) {
      byName.set(name, {
        name,
        commitSha: name === repo.defaultBranch ? repo.lastIndexedCommit || '' : '',
        isProtected: name === repo.defaultBranch,
        isDefault: name === repo.defaultBranch,
        isIndexed: indexedSet.has(name),
      });
    }
  }

  const branches = [...byName.values()].sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    if (a.isIndexed !== b.isIndexed) return a.isIndexed ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    repositoryId: repo._id.toString(),
    defaultBranch: repo.defaultBranch,
    indexedBranches: [...indexedSet],
    branches,
  };
}

/**
 * Searches AST-extracted functions/classes in Qdrant after verifying repository ownership.
 */
export async function searchRepositorySymbols(
  userId,
  repositoryId,
  { query = '', branch, language, chunkType, limit = 50 } = {},
  aiClient = aiService,
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  return aiClient.searchSymbols({
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    query,
    branch,
    language,
    chunkType,
    limit,
  });
}

/**
 * Updates per-repository preferences (`autoPublishPrReviews`, `defaultBranch`) owned by `userId`.
 */
export async function updateRepositorySettings(
  userId,
  repositoryId,
  { autoPublishPrReviews, defaultBranch } = {},
) {
  const updates = {};
  if (typeof autoPublishPrReviews === 'boolean') {
    updates.autoPublishPrReviews = autoPublishPrReviews;
  }
  if (typeof defaultBranch === 'string' && defaultBranch.trim()) {
    updates.defaultBranch = defaultBranch.trim();
  }

  const repo = await Repository.findOneAndUpdate(
    { _id: repositoryId, userId },
    { $set: updates },
    { returnDocument: 'after' },
  );
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  return serializeRepository(repo);
}

/**
 * Retrieves structural module/symbol/directory insights from Qdrant after verifying ownership.
 */
export async function getRepositoryInsights(
  userId,
  repositoryId,
  { branch } = {},
  aiClient = aiService,
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  return aiClient.getRepositoryInsights({
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    branch: branch || null,
  });
}
