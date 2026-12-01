import { IndexingJob } from '../models/IndexingJob.js';
import { Repository } from '../models/Repository.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { logger } from '../utils/logger.js';
import * as githubService from './github.service.js';
import { chunkFile, formatChunkForEmbedding } from './rag/codeChunker.js';
import { getEmbeddingGenerator } from './rag/embeddingGenerator.js';
import { loadRepositorySourceFiles } from './rag/repositoryLoader.js';
import { getVectorStoreClient } from './rag/vectorStoreClient.js';

const ACTIVE_JOB_STATUSES = ['queued', 'processing'];
const FALLBACK_COMMIT_SHA = '0'.repeat(40);

export function serializeIndexingJob(jobDoc) {
  return {
    id: jobDoc._id.toString(),
    repositoryId: jobDoc.repositoryId.toString(),
    userId: jobDoc.userId.toString(),
    status: jobDoc.status,
    stage: jobDoc.stage,
    progress: {
      totalFiles: jobDoc.progress?.totalFiles ?? 0,
      processedFiles: jobDoc.progress?.processedFiles ?? 0,
      totalChunks: jobDoc.progress?.totalChunks ?? 0,
    },
    commitSha: jobDoc.commitSha,
    branch: jobDoc.branch || 'main',
    error: jobDoc.error || null,
    startedAt: jobDoc.startedAt || null,
    completedAt: jobDoc.completedAt || null,
    createdAt: jobDoc.createdAt,
  };
}

/**
 * Executes the full repository ingestion -> chunking -> embedding -> Qdrant storage pipeline.
 */
export async function executeIndexingPipeline({
  jobId,
  userId,
  repositoryId,
  branch,
  ghClient = githubService.createGitHubLoaderClient(),
  embeddingGenerator = getEmbeddingGenerator(),
  vectorStore = getVectorStoreClient(),
}) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const targetBranch = branch || repo.defaultBranch || 'main';
  const startedAt = new Date();

  try {
    await IndexingJob.findByIdAndUpdate(jobId, {
      $set: {
        status: 'processing',
        stage: 'fetching_files',
        startedAt,
      },
    });

    const loaded = await loadRepositorySourceFiles({
      owner: repo.owner,
      name: repo.name,
      branch: targetBranch,
      ghClient,
      onProgress: async ({ processedFiles, totalFiles }) => {
        await IndexingJob.findByIdAndUpdate(jobId, {
          $set: {
            'progress.totalFiles': totalFiles,
            'progress.processedFiles': processedFiles,
          },
        });
      },
    });

    if (!loaded.files || loaded.files.length === 0) {
      throw new ApiError(
        422,
        ERROR_CODES.VALIDATION_ERROR,
        'No supported source code files found to index in this repository.',
      );
    }

    await IndexingJob.findByIdAndUpdate(jobId, {
      $set: {
        stage: 'chunking_and_embedding',
        'progress.totalFiles': loaded.files.length,
        'progress.processedFiles': loaded.files.length,
      },
    });

    const chunks = [];
    for (const file of loaded.files) {
      chunks.push(...chunkFile(file.path, file.content, file.language));
    }

    if (chunks.length === 0) {
      throw new ApiError(
        422,
        ERROR_CODES.VALIDATION_ERROR,
        'Repository files contained no indexable code chunks.',
      );
    }

    const vectors = await embeddingGenerator.embedTexts(chunks.map(formatChunkForEmbedding));

    const effectiveCommitSha =
      loaded.commitSha && /^[0-9a-f]{40}$/i.test(loaded.commitSha)
        ? loaded.commitSha
        : FALLBACK_COMMIT_SHA;

    await vectorStore.upsertChunks({
      repositoryId: repo._id.toString(),
      userId: userId.toString(),
      commitSha: effectiveCommitSha,
      branch: targetBranch,
      chunks,
      vectors,
      replaceExisting: true,
    });

    const completedAt = new Date();
    const updatedJob = await IndexingJob.findByIdAndUpdate(
      jobId,
      {
        $set: {
          status: 'completed',
          stage: 'completed',
          commitSha: effectiveCommitSha,
          progress: {
            totalFiles: loaded.files.length,
            processedFiles: loaded.files.length,
            totalChunks: chunks.length,
          },
          error: null,
          completedAt,
        },
      },
      { returnDocument: 'after' },
    );

    await Repository.findByIdAndUpdate(repo._id, {
      $set: {
        indexingStatus: 'completed',
        indexingError: null,
        defaultBranch: targetBranch,
        lastIndexedCommit: effectiveCommitSha,
        lastIndexedAt: completedAt,
        totalFiles: loaded.files.length,
        totalChunks: chunks.length,
      },
    });

    return serializeIndexingJob(updatedJob);
  } catch (err) {
    const errorMessage = err?.message || 'Repository indexing failed';
    logger.error('Repository indexing failed', {
      repositoryId: repositoryId.toString(),
      jobId: jobId.toString(),
      error: errorMessage,
    });

    await Promise.all([
      IndexingJob.findByIdAndUpdate(jobId, {
        $set: {
          status: 'failed',
          stage: 'failed',
          error: errorMessage,
          completedAt: new Date(),
        },
      }),
      Repository.findByIdAndUpdate(repo._id, {
        $set: {
          indexingStatus: 'failed',
          indexingError: errorMessage,
        },
      }),
    ]);

    return null;
  }
}

/**
 * Triggers indexing for a repository owned by `userId`.
 * Guards against duplicate concurrent indexing runs and redundant unchanged re-indexing.
 */
export async function triggerIndexing(
  userId,
  repositoryId,
  { branch, force = false } = {},
  deps = {},
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const targetBranch = branch?.trim() || repo.defaultBranch || 'main';
  const ghService = deps.ghClient || githubService;

  const existingActive = await IndexingJob.findOne({
    repositoryId: repo._id,
    userId,
    status: { $in: ACTIVE_JOB_STATUSES },
  }).sort({ createdAt: -1 });

  if (existingActive) {
    return {
      alreadyUpToDate: false,
      alreadyInProgress: true,
      job: serializeIndexingJob(existingActive),
    };
  }

  let headCommitSha = repo.lastIndexedCommit || FALLBACK_COMMIT_SHA;
  try {
    if (typeof ghService.getRepositoryDetails === 'function') {
      const details = await ghService.getRepositoryDetails(repo.owner, repo.name, targetBranch, {
        includeCommitSha: true,
      });
      if (details?.headCommitSha && /^[0-9a-f]{40}$/i.test(details.headCommitSha)) {
        headCommitSha = details.headCommitSha;
      }
    }
  } catch (err) {
    if (err instanceof ApiError && (err.statusCode === 404 || err.statusCode === 429)) {
      throw err;
    }
  }

  if (
    !force &&
    repo.indexingStatus === 'completed' &&
    repo.lastIndexedCommit &&
    headCommitSha === repo.lastIndexedCommit &&
    repo.totalChunks > 0
  ) {
    const latestCompleted = await IndexingJob.findOne({
      repositoryId: repo._id,
      userId,
      status: 'completed',
    }).sort({ createdAt: -1 });

    if (latestCompleted) {
      return {
        alreadyUpToDate: true,
        alreadyInProgress: false,
        job: serializeIndexingJob(latestCompleted),
      };
    }
  }

  const job = await IndexingJob.create({
    repositoryId: repo._id,
    userId,
    status: 'queued',
    stage: 'queued',
    commitSha: headCommitSha,
    branch: targetBranch,
  });

  await Repository.findByIdAndUpdate(repo._id, {
    $set: {
      indexingStatus: 'indexing',
      indexingError: null,
    },
  });

  const pipelineArgs = {
    jobId: job._id,
    userId,
    repositoryId: repo._id,
    branch: targetBranch,
    ghClient: deps.ghClient || githubService.createGitHubLoaderClient(),
    embeddingGenerator: deps.embeddingGenerator,
    vectorStore: deps.vectorStore,
  };

  if (deps.runSync === true) {
    const completed = await executeIndexingPipeline(pipelineArgs);
    const finalJob = completed || serializeIndexingJob(await IndexingJob.findById(job._id));
    return {
      alreadyUpToDate: false,
      alreadyInProgress: false,
      job: finalJob,
    };
  }

  if (deps.scheduleInBackground !== false) {
    setImmediate(() => {
      executeIndexingPipeline(pipelineArgs).catch((err) => {
        logger.error('Background indexing runner failed', {
          jobId: job._id.toString(),
          message: err.message,
        });
      });
    });
  }

  return {
    alreadyUpToDate: false,
    alreadyInProgress: false,
    job: serializeIndexingJob(job),
  };
}

/**
 * Returns repository indexing state and the latest job progress for `userId`.
 */
export async function getIndexingStatus(userId, repositoryId) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const latestJob = await IndexingJob.findOne({ repositoryId: repo._id, userId }).sort({
    createdAt: -1,
  });

  return {
    repositoryId: repo._id.toString(),
    indexingStatus: repo.indexingStatus,
    indexingError: repo.indexingError || null,
    lastIndexedAt: repo.lastIndexedAt || null,
    lastIndexedCommit: repo.lastIndexedCommit || null,
    totalFiles: repo.totalFiles || 0,
    totalChunks: repo.totalChunks || 0,
    latestJob: latestJob ? serializeIndexingJob(latestJob) : null,
  };
}

/**
 * Lists recent indexing jobs across all repositories owned by `userId`.
 */
export async function listUserIndexingJobs(userId, limit = 20) {
  const jobs = await IndexingJob.find({ userId })
    .sort({ createdAt: -1 })
    .limit(Math.min(limit, 50));

  return jobs.map(serializeIndexingJob);
}
