import { IndexingJob } from '../models/IndexingJob.js';
import { Repository } from '../models/Repository.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { detectLanguage } from '../utils/fileFilter.js';
import { logger } from '../utils/logger.js';
import * as aiService from './ai.service.js';
import * as githubService from './github.service.js';
import * as queueService from './queue.service.js';

/**
 * Repository Indexing Orchestration Service
 *
 * Shared by both Express HTTP endpoints (`POST /api/repositories/:id/index`)
 * and the BullMQ `repo-indexing` worker so stage updates stay consistent.
 */

const MAX_FILES_PER_INDEX_RUN = 150;
const DOWNLOAD_CONCURRENCY = 5;

function computeProgressPercent(jobDoc) {
  if (jobDoc.status === 'completed') return 100;
  if (jobDoc.status === 'failed' || jobDoc.status === 'queued') return 0;

  const total = jobDoc.progress?.totalFiles || 0;
  const processed = jobDoc.progress?.processedFiles || 0;
  if (total === 0) {
    return jobDoc.stage === 'fetching_files' ? 15 : 5;
  }
  const downloadRatio = Math.min(1, processed / total);
  if (jobDoc.stage === 'fetching_files') {
    return Math.round(10 + downloadRatio * 55);
  }
  if (jobDoc.stage === 'chunking_and_embedding') {
    return 75;
  }
  return 50;
}

export function serializeIndexingJob(jobDoc, repositoryFullName = '') {
  return {
    id: jobDoc._id.toString(),
    repositoryId: jobDoc.repositoryId.toString(),
    repositoryFullName,
    status: jobDoc.status,
    stage: jobDoc.stage,
    progressPercent: computeProgressPercent(jobDoc),
    progress: {
      totalFiles: jobDoc.progress?.totalFiles || 0,
      processedFiles: jobDoc.progress?.processedFiles || 0,
      totalChunks: jobDoc.progress?.totalChunks || 0,
    },
    commitSha: jobDoc.commitSha,
    branch: jobDoc.branch || 'main',
    error: jobDoc.error || null,
    startedAt: jobDoc.startedAt,
    completedAt: jobDoc.completedAt,
    createdAt: jobDoc.createdAt,
  };
}

/**
 * Validates ownership, checks if indexing is already active or up-to-date,
 * creates an `IndexingJob`, and dispatches work to BullMQ.
 */
export async function triggerIndexing(
  userId,
  repositoryId,
  { branch, force = false } = {},
  {
    ghClient = githubService,
    enqueueFn = queueService.enqueueRepoIndexing,
    aiClient = aiService,
  } = {},
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const targetBranch = branch || repo.defaultBranch || 'main';

  if (!force && ['queued', 'indexing'].includes(repo.indexingStatus)) {
    const activeJob = await IndexingJob.findOne({
      repositoryId: repo._id,
      userId,
      status: { $in: ['queued', 'processing'] },
      createdAt: { $gte: new Date(Date.now() - 30 * 60 * 1000) },
    }).sort({ createdAt: -1 });

    if (activeJob) {
      return {
        alreadyUpToDate: false,
        alreadyInProgress: true,
        job: serializeIndexingJob(activeJob, repo.fullName),
      };
    }
  }

  const details = await ghClient.getRepositoryDetails(
    repo.installationId,
    repo.owner,
    repo.name,
    targetBranch,
  );
  const headSha =
    details.headCommitSha && /^[0-9a-f]{40}$/i.test(details.headCommitSha)
      ? details.headCommitSha
      : repo.lastIndexedCommit || '0'.repeat(40);

  const branchAlreadyIndexed =
    targetBranch === repo.defaultBranch ||
    (repo.indexedBranches || []).includes(targetBranch);

  if (
    !force &&
    branchAlreadyIndexed &&
    targetBranch === repo.defaultBranch &&
    repo.indexingStatus === 'completed' &&
    repo.lastIndexedCommit === headSha
  ) {
    const latestJob = await IndexingJob.findOne({
      repositoryId: repo._id,
      userId,
    }).sort({ createdAt: -1 });
    return {
      alreadyUpToDate: true,
      job: latestJob
        ? serializeIndexingJob(latestJob, repo.fullName)
        : null,
    };
  }

  const jobDoc = await IndexingJob.create({
    repositoryId: repo._id,
    userId,
    status: 'queued',
    stage: 'queued',
    commitSha: headSha,
    branch: targetBranch,
    progress: { totalFiles: 0, processedFiles: 0, totalChunks: 0 },
  });

  await Repository.updateOne(
    { _id: repo._id, userId },
    { $set: { indexingStatus: 'queued' } },
  );

  const payload = {
    indexingJobId: jobDoc._id.toString(),
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    installationId: repo.installationId,
    owner: repo.owner,
    name: repo.name,
    fullName: repo.fullName,
    branch: targetBranch,
    commitSha: headSha,
  };

  try {
    const { bullJobId } = await enqueueFn(payload, (jobPayload) =>
      processIndexingJob(jobPayload, { ghClient, aiClient }),
    );
    jobDoc.bullJobId = bullJobId ? String(bullJobId) : null;
    await jobDoc.save();
  } catch (err) {
    // Revert queued status cleanly if dispatch fails
    jobDoc.status = 'failed';
    jobDoc.stage = 'failed';
    jobDoc.error = err.message;
    jobDoc.completedAt = new Date();
    await jobDoc.save();
    await Repository.updateOne(
      { _id: repo._id, userId },
      { $set: { indexingStatus: 'failed' } },
    );
    throw err;
  }

  return {
    alreadyUpToDate: false,
    job: serializeIndexingJob(jobDoc, repo.fullName),
  };
}

/**
 * Returns live repository indexing status + latest IndexingJob record.
 */
export async function getIndexingStatus(userId, repositoryId) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const latestJob = await IndexingJob.findOne({
    repositoryId: repo._id,
    userId,
  }).sort({ createdAt: -1 });

  return {
    repositoryId: repo._id.toString(),
    indexingStatus: repo.indexingStatus,
    job: latestJob ? serializeIndexingJob(latestJob, repo.fullName) : null,
  };
}

/**
 * Lists recent indexing jobs owned by `userId` for Workspace progress monitoring.
 */
export async function listUserIndexingJobs(userId, limit = 25) {
  const jobs = await IndexingJob.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit);

  const repoIds = [...new Set(jobs.map((j) => j.repositoryId.toString()))];
  const repos = await Repository.find({ _id: { $in: repoIds }, userId }).select(
    '_id fullName',
  );
  const nameMap = new Map(repos.map((r) => [r._id.toString(), r.fullName]));

  return jobs.map((job) =>
    serializeIndexingJob(job, nameMap.get(job.repositoryId.toString()) || ''),
  );
}

/**
 * Executes a full indexing pipeline:
 * GitHub Tree -> Download filterable source files -> Python `/api/v1/index` -> MongoDB stats.
 */
export async function processIndexingJob(
  payload,
  { ghClient = githubService, aiClient = aiService, reportProgress } = {},
) {
  const { indexingJobId, repositoryId, userId, installationId, owner, name, branch, commitSha } =
    payload;

  const updateJobAndRepo = async (jobUpdate, repoUpdate) => {
    if (jobUpdate) {
      await IndexingJob.updateOne({ _id: indexingJobId, userId }, { $set: jobUpdate });
    }
    if (repoUpdate) {
      const updateOp =
        repoUpdate.$set || repoUpdate.$addToSet ? repoUpdate : { $set: repoUpdate };
      await Repository.updateOne({ _id: repositoryId, userId }, updateOp);
    }
  };

  try {
    await updateJobAndRepo(
      {
        status: 'processing',
        stage: 'fetching_files',
        startedAt: new Date(),
        error: null,
      },
      { indexingStatus: 'indexing' },
    );

    const treeData = await ghClient.getRepositoryTree(installationId, owner, name, branch);
    const filesToFetch = (treeData.indexableFiles || []).slice(0, MAX_FILES_PER_INDEX_RUN);
    const totalFiles = filesToFetch.length;

    await updateJobAndRepo({
      'progress.totalFiles': totalFiles,
      'progress.processedFiles': 0,
    });

    const downloadedFiles = [];
    for (let i = 0; i < totalFiles; i += DOWNLOAD_CONCURRENCY) {
      const slice = filesToFetch.slice(i, i + DOWNLOAD_CONCURRENCY);
      const batchResults = await Promise.all(
        slice.map(async (item) => {
          try {
            const file = await ghClient.getFileContent(
              installationId,
              owner,
              name,
              item.path,
              branch,
            );
            return {
              path: file.path,
              language: detectLanguage(file.path) || 'text',
              content: file.content,
            };
          } catch (err) {
            logger.warn('Skipping unreadable repository file during indexing', {
              path: item.path,
              error: err.message,
            });
            return null;
          }
        }),
      );

      for (const entry of batchResults) {
        if (entry && entry.content.trim().length > 0) {
          downloadedFiles.push(entry);
        }
      }

      const processedCount = Math.min(totalFiles, i + slice.length);
      await updateJobAndRepo({ 'progress.processedFiles': processedCount });
      if (typeof reportProgress === 'function') {
        await reportProgress({ totalFiles, processedFiles: processedCount });
      }
    }

    await updateJobAndRepo({ stage: 'chunking_and_embedding' });

    let chunksCreated = 0;
    if (downloadedFiles.length > 0) {
      const aiResult = await aiClient.indexRepositoryFiles({
        repositoryId,
        userId,
        commitSha: commitSha || treeData.commitSha || '0'.repeat(40),
        branch,
        files: downloadedFiles,
      });
      chunksCreated = aiResult.chunksCreated || 0;
    }

    const resolvedCommit =
      treeData.commitSha && /^[0-9a-f]{40}$/i.test(treeData.commitSha)
        ? treeData.commitSha
        : commitSha;

    const completedAt = new Date();
    await updateJobAndRepo(
      {
        status: 'completed',
        stage: 'completed',
        completedAt,
        progress: {
          totalFiles,
          processedFiles: totalFiles,
          totalChunks: chunksCreated,
        },
      },
      {
        $set: {
          indexingStatus: 'completed',
          lastIndexedAt: completedAt,
          lastIndexedCommit: resolvedCommit,
          totalFiles: downloadedFiles.length,
          totalChunks: chunksCreated,
        },
        $addToSet: {
          indexedBranches: branch || 'main',
        },
      },
    );

    return {
      filesProcessed: downloadedFiles.length,
      chunksCreated,
    };
  } catch (err) {
    logger.error('Repository indexing job failed', {
      repositoryId,
      indexingJobId,
      error: err.message,
    });

    await updateJobAndRepo(
      {
        status: 'failed',
        stage: 'failed',
        error: err.message,
        completedAt: new Date(),
      },
      { indexingStatus: 'failed' },
    );

    throw err;
  }
}
