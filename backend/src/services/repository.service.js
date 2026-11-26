import { Conversation } from '../models/Conversation.js';
import { IndexingJob } from '../models/IndexingJob.js';
import { Message } from '../models/Message.js';
import { PullRequest } from '../models/PullRequest.js';
import { Repository } from '../models/Repository.js';
import { Review } from '../models/Review.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { detectLanguage } from '../utils/fileFilter.js';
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
 * Connects a GitHub repository after verifying installation access and saving metadata.
 */
export async function connectRepository(
  user,
  { githubId, fullName, defaultBranch },
  ghClient = githubService,
) {
  if (!user.installationId) {
    throw new ApiError(
      400,
      ERROR_CODES.GITHUB_NOT_CONNECTED,
      'Please install and connect the GitHub App before adding repositories.',
    );
  }

  const accessibleRepos = await ghClient.listInstallationRepositories(user.installationId);
  const matched = accessibleRepos.find(
    (r) => r.githubId === githubId || r.fullName.toLowerCase() === fullName.toLowerCase(),
  );

  if (!matched) {
    throw new ApiError(
      403,
      ERROR_CODES.FORBIDDEN,
      'Your GitHub App installation does not grant access to this repository.',
    );
  }

  const existing = await Repository.findOne({ userId: user._id, githubId: matched.githubId });
  if (existing) {
    throw new ApiError(
      409,
      ERROR_CODES.CONFLICT,
      `Repository ${matched.fullName} is already connected.`,
    );
  }

  const details = await ghClient.getRepositoryDetails(
    user.installationId,
    matched.owner,
    matched.name,
  );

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
    installationId: user.installationId,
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
    repo.defaultBranch,
  );
}

/**
 * Reads a single repository file from GitHub after verifying ownership.
 */
export async function getRepositoryFileContent(
  userId,
  repositoryId,
  filePath,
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
    repo.defaultBranch,
  );

  return {
    ...file,
    language: detectLanguage(file.path) || 'text',
  };
}
