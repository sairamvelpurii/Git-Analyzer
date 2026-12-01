import { Conversation } from '../models/Conversation.js';
import { IndexingJob } from '../models/IndexingJob.js';
import { Message } from '../models/Message.js';
import { Repository } from '../models/Repository.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { buildFileTree, isIndexableFile, isSafeRepoPath } from '../utils/fileFilter.js';
import * as githubService from './github.service.js';
import { getVectorStoreClient } from './rag/vectorStoreClient.js';

export function serializeRepository(repoDoc, extras = {}) {
  return {
    id: repoDoc._id.toString(),
    userId: repoDoc.userId.toString(),
    githubId: repoDoc.githubId,
    fullName: repoDoc.fullName,
    name: repoDoc.name,
    owner: repoDoc.owner,
    description: repoDoc.description || '',
    htmlUrl: repoDoc.htmlUrl || `https://github.com/${repoDoc.fullName}`,
    defaultBranch: repoDoc.defaultBranch,
    language: repoDoc.language || null,
    languages: repoDoc.languages || [],
    stars: Number(repoDoc.stars || 0),
    isPrivate: Boolean(repoDoc.isPrivate),
    indexingStatus: repoDoc.indexingStatus,
    indexingError: repoDoc.indexingError || null,
    lastIndexedAt: repoDoc.lastIndexedAt || null,
    lastIndexedCommit: repoDoc.lastIndexedCommit || null,
    totalFiles: repoDoc.totalFiles || 0,
    totalChunks: repoDoc.totalChunks || 0,
    connectedAt: repoDoc.connectedAt || repoDoc.createdAt,
    createdAt: repoDoc.createdAt,
    updatedAt: repoDoc.updatedAt,
    ...extras,
  };
}

/**
 * Lists repositories strictly owned by `userId`, with optional pagination and status/search filters.
 */
export async function listRepositories(
  userId,
  { page = 1, limit = 20, status, search } = {},
) {
  const filter = { userId };
  if (status) {
    filter.indexingStatus = status;
  }
  if (search) {
    filter.fullName = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  const safeLimit = Math.min(Math.max(1, Number(limit) || 20), 50);
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [repos, total] = await Promise.all([
    Repository.find(filter).sort({ createdAt: -1 }).skip(skip).limit(safeLimit),
    Repository.countDocuments(filter),
  ]);

  const repoIds = repos.map((r) => r._id);
  const convCounts = repoIds.length
    ? await Conversation.aggregate([
        { $match: { userId: repos[0].userId, repositoryId: { $in: repoIds } } },
        { $group: { _id: '$repositoryId', count: { $sum: 1 } } },
      ])
    : [];

  const convMap = new Map(convCounts.map((item) => [item._id.toString(), item.count]));

  return {
    repositories: repos.map((repo) =>
      serializeRepository(repo, {
        conversationCount: convMap.get(repo._id.toString()) || 0,
      }),
    ),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

/**
 * Connects a public GitHub repository to the authenticated user's workspace.
 */
export async function connectRepository(
  userOrId,
  { repoUrl, owner: rawOwner, name: rawName, branch },
  ghService = githubService,
) {
  const userId = userOrId?._id || userOrId;

  let targetOwner = rawOwner?.trim();
  let targetName = rawName?.trim();

  if (repoUrl) {
    const parsed = githubService.parseRepoInput(repoUrl);
    targetOwner = parsed.owner;
    targetName = parsed.name;
  }

  if (!targetOwner || !targetName) {
    throw new ApiError(
      400,
      ERROR_CODES.VALIDATION_ERROR,
      'Provide a valid public GitHub repository URL (https://github.com/owner/repo)',
    );
  }

  const repoDetails = await ghService.getRepositoryDetails(targetOwner, targetName, branch);

  const duplicate = await Repository.findOne({
    userId,
    $or: [{ githubId: repoDetails.githubId }, { fullName: repoDetails.fullName }],
  });

  if (duplicate) {
    throw new ApiError(
      409,
      ERROR_CODES.CONFLICT,
      `Repository "${repoDetails.fullName}" is already connected to your workspace`,
    );
  }

  const created = await Repository.create({
    userId,
    githubId: repoDetails.githubId,
    fullName: repoDetails.fullName,
    name: repoDetails.name,
    owner: repoDetails.owner,
    description: repoDetails.description || '',
    htmlUrl: repoDetails.htmlUrl || `https://github.com/${repoDetails.fullName}`,
    defaultBranch: branch?.trim() || repoDetails.defaultBranch || 'main',
    language: repoDetails.language || null,
    languages: repoDetails.language ? [repoDetails.language] : [],
    stars: Number(repoDetails.stars ?? repoDetails.stargazersCount ?? 0),
    isPrivate: Boolean(repoDetails.isPrivate),
    indexingStatus: 'pending',
  });

  return serializeRepository(created, { conversationCount: 0 });
}

/**
 * Retrieves one repository strictly owned by `userId`.
 */
export async function getOwnedRepository(userId, repoId) {
  const repo = await Repository.findOne({ _id: repoId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const [conversationCount, latestJob] = await Promise.all([
    Conversation.countDocuments({ repositoryId: repo._id, userId }),
    IndexingJob.findOne({ repositoryId: repo._id, userId }).sort({ createdAt: -1 }),
  ]);

  return serializeRepository(repo, {
    conversationCount,
    latestIndexingJob: latestJob
      ? {
          id: latestJob._id.toString(),
          status: latestJob.status,
          stage: latestJob.stage,
          progress: latestJob.progress,
          error: latestJob.error || null,
          createdAt: latestJob.createdAt,
          completedAt: latestJob.completedAt || null,
        }
      : null,
  });
}

/**
 * Deletes an owned repository, its conversations/messages, indexing jobs, and vector embeddings.
 */
export async function disconnectRepository(
  userId,
  repoId,
  deleteVectorsFn = (id) =>
    getVectorStoreClient().deleteRepositoryVectors(id.toString(), userId.toString()),
) {
  const repo = await Repository.findOne({ _id: repoId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const conversations = await Conversation.find({ repositoryId: repo._id, userId }).select('_id');
  const conversationIds = conversations.map((c) => c._id);

  await Promise.all([
    Message.deleteMany({ conversationId: { $in: conversationIds } }),
    Conversation.deleteMany({ repositoryId: repo._id, userId }),
    IndexingJob.deleteMany({ repositoryId: repo._id, userId }),
    Repository.deleteOne({ _id: repo._id, userId }),
    Promise.resolve(deleteVectorsFn ? deleteVectorsFn(repo._id.toString()) : null).catch(() => null),
  ]);

  return { deleted: true, id: repoId };
}

/**
 * Fetches indexable repository file tree from GitHub.
 */
export async function getRepositoryFiles(
  userId,
  repoId,
  { branch } = {},
  ghService = githubService,
) {
  const repo = await Repository.findOne({ _id: repoId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const targetBranch = branch?.trim() || repo.defaultBranch || 'main';
  const { commitSha, tree, truncated } = await ghService.getRepositoryTree(
    repo.owner,
    repo.name,
    targetBranch,
  );

  const indexableFiles = tree.filter((item) => isIndexableFile(item.path, item.size));

  return {
    branch: targetBranch,
    commitSha,
    truncated,
    totalFiles: indexableFiles.length,
    tree: buildFileTree(indexableFiles),
  };
}

/**
 * Fetches decoded UTF-8 content of a single file inside an owned repository.
 */
export async function getRepositoryFileContent(
  userId,
  repoId,
  filePath,
  { branch } = {},
  ghService = githubService,
) {
  if (!isSafeRepoPath(filePath)) {
    throw new ApiError(400, ERROR_CODES.VALIDATION_ERROR, 'Invalid file path');
  }

  const repo = await Repository.findOne({ _id: repoId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const targetBranch = branch?.trim() || repo.defaultBranch || 'main';
  const fileRes = await ghService.getFileContent(repo.owner, repo.name, filePath, targetBranch);
  const content = typeof fileRes === 'string' ? fileRes : fileRes?.content || '';

  return {
    path: filePath,
    branch: targetBranch,
    content,
  };
}

/**
 * Updates editable repository preferences (`defaultBranch`) owned by `userId`.
 */
export async function updateRepositorySettings(userId, repoId, { defaultBranch } = {}) {
  const updates = {};
  if (typeof defaultBranch === 'string' && defaultBranch.trim()) {
    updates.defaultBranch = defaultBranch.trim();
  }

  const repo = await Repository.findOneAndUpdate(
    { _id: repoId, userId },
    { $set: updates },
    { returnDocument: 'after' },
  );
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  return serializeRepository(repo);
}
