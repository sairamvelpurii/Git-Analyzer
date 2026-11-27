import { PullRequest } from '../models/PullRequest.js';
import { Repository } from '../models/Repository.js';
import { Review } from '../models/Review.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/apiError.js';
import { ERROR_CODES } from '../utils/constants.js';
import { detectLanguage, isIndexableFile } from '../utils/fileFilter.js';
import { logger } from '../utils/logger.js';
import * as aiService from './ai.service.js';
import * as githubService from './github.service.js';
import * as indexingService from './indexing.service.js';
import * as queueService from './queue.service.js';

/**
 * Pull Request Sync, Review Analysis & Webhook Service
 *
 * Every authenticated user query filters strictly by `userId`. Webhook events
 * map GitHub's `repository.id` cleanly to each connected tenant `Repository`
 * and process background PR analysis without blocking HTTP responses.
 */

const processedDeliveries = new Set();
const MAX_TRACKED_DELIVERIES = 1000;

function trackDeliveryId(deliveryId) {
  if (!deliveryId) return true;
  if (processedDeliveries.has(deliveryId)) {
    return false;
  }
  if (processedDeliveries.size >= MAX_TRACKED_DELIVERIES) {
    const oldest = processedDeliveries.values().next().value;
    processedDeliveries.delete(oldest);
  }
  processedDeliveries.add(deliveryId);
  return true;
}

export function clearTrackedWebhookDeliveries() {
  processedDeliveries.clear();
}

function serializePullRequest(doc, extras = {}) {
  return {
    id: doc._id.toString(),
    repositoryId: doc.repositoryId.toString(),
    repositoryFullName: extras.repositoryFullName || '',
    githubPrNumber: doc.githubPrNumber,
    title: doc.title,
    description: doc.description || '',
    author: doc.author,
    baseBranch: doc.baseBranch,
    headBranch: doc.headBranch,
    headSha: doc.headSha || '',
    state: doc.state,
    changedFiles: doc.changedFiles || 0,
    additions: doc.additions || 0,
    deletions: doc.deletions || 0,
    url: doc.url,
    analysisStatus: doc.analysisStatus,
    latestRiskLevel: extras.latestRiskLevel || undefined,
    files: extras.files || undefined,
    lastAnalyzedAt: doc.lastAnalyzedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function serializeReview(doc, commitSha = '') {
  return {
    id: doc._id.toString(),
    pullRequestId: doc.pullRequestId.toString(),
    repositoryId: doc.repositoryId.toString(),
    commitSha,
    summary: doc.summary,
    overallRisk: doc.overallRisk,
    findings: (doc.findings || []).map((f, index) => ({
      id: `finding-${doc._id.toString()}-${index}`,
      severity: f.severity,
      category: f.category,
      file: f.file,
      line: f.line,
      endLine: f.endLine ?? undefined,
      title: f.title,
      description: f.description,
      suggestion: f.suggestion || '',
      confidence: f.confidence,
    })),
    stats: {
      total: doc.stats?.total || 0,
      critical: doc.stats?.critical || 0,
      high: doc.stats?.high || 0,
      medium: doc.stats?.medium || 0,
      low: doc.stats?.low || 0,
    },
    model: doc.model,
    latencyMs: doc.latencyMs,
    publishedToGitHub: Boolean(doc.publishedToGitHub),
    publishedAt: doc.publishedAt || null,
    githubReviewId: doc.githubReviewId || null,
    githubReviewUrl: doc.githubReviewUrl || null,
    createdAt: doc.createdAt,
  };
}

/**
 * Syncs PR metadata from GitHub into MongoDB `pull_requests` for one repo.
 */
export async function syncRepositoryPullRequests(
  userId,
  repositoryId,
  ghClient = githubService,
) {
  const repo = await Repository.findOne({ _id: repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }

  const ghPrs = await ghClient.listPullRequests(
    repo.installationId,
    repo.owner,
    repo.name,
    'all',
  );

  const syncedDocs = [];
  for (const item of ghPrs) {
    const doc = await PullRequest.findOneAndUpdate(
      { repositoryId: repo._id, githubPrNumber: item.githubPrNumber },
      {
        $set: {
          userId,
          title: item.title,
          description: item.description || '',
          author: item.author || 'unknown',
          baseBranch: item.baseBranch,
          headBranch: item.headBranch,
          headSha: item.headSha || null,
          state: item.state,
          url: item.url,
        },
        $setOnInsert: {
          analysisStatus: 'pending',
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    syncedDocs.push(doc);
  }

  return syncedDocs.map((doc) =>
    serializePullRequest(doc, { repositoryFullName: repo.fullName }),
  );
}

/**
 * Lists Pull Requests owned by `userId`, optionally scoped to one repository.
 */
export async function listPullRequests(
  userId,
  { repositoryId, state, sync = false, page = 1, limit = 20 } = {},
  ghClient = githubService,
) {
  if (sync && repositoryId) {
    await syncRepositoryPullRequests(userId, repositoryId, ghClient);
  }

  const filter = { userId };
  if (repositoryId) filter.repositoryId = repositoryId;
  if (state && state !== 'all') filter.state = state;

  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    PullRequest.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit),
    PullRequest.countDocuments(filter),
  ]);

  const repoIds = [...new Set(docs.map((d) => d.repositoryId.toString()))];
  const prIds = docs.map((d) => d._id);

  const [repos, latestReviews] = await Promise.all([
    Repository.find({ _id: { $in: repoIds }, userId }).select('_id fullName'),
    Review.aggregate([
      { $match: { pullRequestId: { $in: prIds }, userId } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: '$pullRequestId', overallRisk: { $first: '$overallRisk' } } },
    ]),
  ]);

  const repoNameMap = new Map(repos.map((r) => [r._id.toString(), r.fullName]));
  const riskMap = new Map(latestReviews.map((r) => [r._id.toString(), r.overallRisk]));

  return {
    pullRequests: docs.map((doc) =>
      serializePullRequest(doc, {
        repositoryFullName: repoNameMap.get(doc.repositoryId.toString()) || '',
        latestRiskLevel: riskMap.get(doc._id.toString()),
      }),
    ),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Returns full details, changed files (fetched from GitHub if available), and AI reviews.
 */
export async function getPullRequestDetail(
  userId,
  pullRequestId,
  ghClient = githubService,
) {
  const prDoc = await PullRequest.findOne({ _id: pullRequestId, userId });
  if (!prDoc) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Pull request not found');
  }

  const [repo, reviews] = await Promise.all([
    Repository.findOne({ _id: prDoc.repositoryId, userId }),
    Review.find({ pullRequestId: prDoc._id, userId }).sort({ createdAt: -1 }),
  ]);

  let files;
  if (repo && (!repo.installationId || ghClient?.isGitHubAppConfigured?.() !== false)) {
    try {
      const ghDetail = await ghClient.getPullRequestDetailsAndFiles(
        repo.installationId,
        repo.owner,
        repo.name,
        prDoc.githubPrNumber,
      );
      files = ghDetail.files;
      prDoc.changedFiles = ghDetail.pullRequest.changedFiles ?? prDoc.changedFiles;
      prDoc.additions = ghDetail.pullRequest.additions ?? prDoc.additions;
      prDoc.deletions = ghDetail.pullRequest.deletions ?? prDoc.deletions;
      await prDoc.save();
    } catch (err) {
      logger.debug('Using cached PR metadata because live GitHub fetch failed', {
        pullRequestId: prDoc._id.toString(),
        error: err.message,
      });
    }
  }

  const serializedReviews = reviews.map((rev) =>
    serializeReview(rev, prDoc.headSha || ''),
  );

  return {
    pullRequest: serializePullRequest(prDoc, {
      repositoryFullName: repo?.fullName || '',
      latestRiskLevel: serializedReviews[0]?.overallRisk,
      files,
    }),
    reviews: serializedReviews,
  };
}

/**
 * Triggers asynchronous AI analysis for one Pull Request owned by `userId`.
 */
export async function triggerPullRequestAnalysis(
  userId,
  pullRequestId,
  { ghClient = githubService, aiClient = aiService, enqueueFn = queueService.enqueuePrAnalysis } = {},
) {
  const prDoc = await PullRequest.findOne({ _id: pullRequestId, userId });
  if (!prDoc) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Pull request not found');
  }

  if (prDoc.analysisStatus === 'analyzing') {
    throw new ApiError(
      409,
      ERROR_CODES.CONFLICT,
      'Pull request analysis is already in progress.',
    );
  }

  const repo = await Repository.findOne({ _id: prDoc.repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }
  if (!repo.installationId) {
    throw new ApiError(
      400,
      ERROR_CODES.GITHUB_NOT_CONNECTED,
      'Posting comments onto GitHub PRs requires a connected GitHub App installation. You can still export reviews as Markdown.',
    );
  }

  prDoc.analysisStatus = 'analyzing';
  await prDoc.save();

  const user = await User.findById(userId).select('preferredLlmProvider preferredLlmModel');
  const payload = {
    pullRequestId: prDoc._id.toString(),
    repositoryId: repo._id.toString(),
    userId: userId.toString(),
    installationId: repo.installationId,
    owner: repo.owner,
    name: repo.name,
    fullName: repo.fullName,
    githubPrNumber: prDoc.githubPrNumber,
    headSha: prDoc.headSha || '',
    llmProvider: user?.preferredLlmProvider || null,
    llmModel: user?.preferredLlmModel || null,
  };

  try {
    await enqueueFn(payload, (jobPayload) =>
      processPrAnalysisJob(jobPayload, { ghClient, aiClient }),
    );
  } catch (err) {
    prDoc.analysisStatus = 'failed';
    await prDoc.save();
    throw err;
  }

  return {
    pullRequest: serializePullRequest(prDoc, { repositoryFullName: repo.fullName }),
    queued: true,
  };
}

/**
 * Executes the PR analysis worker pipeline:
 * Octokit PR details/files -> Python `/api/v1/analyze-pr` -> MongoDB `Review`.
 */
export async function processPrAnalysisJob(
  payload,
  { ghClient = githubService, aiClient = aiService } = {},
) {
  const {
    pullRequestId,
    repositoryId,
    userId,
    installationId,
    owner,
    name,
    githubPrNumber,
    llmProvider,
    llmModel,
  } = payload;

  try {
    await PullRequest.updateOne(
      { _id: pullRequestId, userId },
      { $set: { analysisStatus: 'analyzing' } },
    );

    const { pullRequest: ghMeta, files } = await ghClient.getPullRequestDetailsAndFiles(
      installationId,
      owner,
      name,
      githubPrNumber,
    );

    const analyzableFiles = (files || []).map((file) => ({
      filename: file.filename,
      status: file.status || 'modified',
      additions: file.additions || 0,
      deletions: file.deletions || 0,
      patch: file.patch || null,
    }));

    const aiReview = await aiClient.analyzePullRequest({
      repositoryId,
      userId,
      prNumber: githubPrNumber,
      title: ghMeta.title,
      description: ghMeta.description || '',
      files:
        analyzableFiles.length > 0
          ? analyzableFiles
          : [
              {
                filename: 'README.md',
                status: 'modified',
                additions: 0,
                deletions: 0,
                patch: null,
              },
            ],
      llmProvider,
      llmModel,
    });

    const mappedFindings = (aiReview.findings || []).map((item) => ({
      severity: item.severity || 'medium',
      category: item.category || 'maintainability',
      file: item.file || 'unknown',
      line: Math.max(1, Number(item.line || 1)),
      endLine: item.end_line ?? item.endLine ?? null,
      title: item.title || 'Code observation',
      description: item.description || 'Review this modified section.',
      suggestion: item.suggestion || '',
      confidence:
        typeof item.confidence === 'number'
          ? Math.max(0, Math.min(1, item.confidence))
          : 0.75,
    }));

    const reviewDoc = await Review.create({
      pullRequestId,
      repositoryId,
      userId,
      summary: aiReview.summary || 'Pull request review completed.',
      overallRisk: aiReview.overall_risk || aiReview.overallRisk || 'low',
      findings: mappedFindings,
      model: aiReview.model || llmModel || 'qwen2.5-coder:7b',
      latencyMs: aiReview.latency_ms ?? aiReview.latencyMs ?? 0,
    });

    await PullRequest.updateOne(
      { _id: pullRequestId, userId },
      {
        $set: {
          title: ghMeta.title,
          description: ghMeta.description || '',
          headSha: ghMeta.headSha || payload.headSha || null,
          state: ghMeta.state,
          changedFiles: ghMeta.changedFiles ?? analyzableFiles.length,
          additions: ghMeta.additions ?? 0,
          deletions: ghMeta.deletions ?? 0,
          analysisStatus: 'completed',
          lastAnalyzedAt: new Date(),
        },
      },
    );

    const repoConfig = await Repository.findOne({ _id: repositoryId, userId }).select(
      'autoPublishPrReviews',
    );
    if (repoConfig?.autoPublishPrReviews) {
      try {
        return await publishReviewToGitHub(
          userId,
          pullRequestId,
          { reviewId: reviewDoc._id.toString() },
          { ghClient },
        );
      } catch (pubErr) {
        logger.warn('Auto-publishing PR review to GitHub failed cleanly', {
          pullRequestId,
          error: pubErr.message,
        });
      }
    }

    return serializeReview(reviewDoc, ghMeta.headSha || payload.headSha || '');
  } catch (err) {
    logger.error('PR analysis job failed', {
      pullRequestId,
      githubPrNumber,
      error: err.message,
    });
    await PullRequest.updateOne(
      { _id: pullRequestId, userId },
      { $set: { analysisStatus: 'failed' } },
    );
    throw err;
  }
}

/**
 * Formats an AI review document into clear Markdown for posting on a GitHub PR thread.
 */
export function formatReviewMarkdown(reviewDoc, prDoc) {
  const riskLabel = String(reviewDoc.overallRisk || 'low').toUpperCase();
  const stats = reviewDoc.stats || {};
  const lines = [
    `## Git-Analyzer AI Code Review (PR #${prDoc.githubPrNumber})`,
    '',
    `**Overall Risk:** \`${riskLabel}\` | **Findings:** ${stats.total ?? reviewDoc.findings?.length ?? 0} ` +
      `(Critical: ${stats.critical ?? 0}, High: ${stats.high ?? 0}, Medium: ${stats.medium ?? 0}, Low: ${stats.low ?? 0})`,
    '',
    '### Summary',
    reviewDoc.summary || 'Pull request review completed.',
  ];

  const findings = reviewDoc.findings || [];
  if (findings.length > 0) {
    lines.push('', '### Findings');
    for (const item of findings.slice(0, 15)) {
      const loc = item.endLine ? `${item.file}:${item.line}-${item.endLine}` : `${item.file}:${item.line}`;
      lines.push(
        '',
        `- **[${String(item.severity).toUpperCase()}] (${item.category}) \`${loc}\` — ${item.title}**`,
        `  ${item.description}`,
      );
      if (item.suggestion) {
        lines.push(`  > **Suggestion:** ${item.suggestion}`);
      }
    }
  }

  lines.push('', `---`, `_Model: \`${reviewDoc.model}\` · Generated by Git-Analyzer_`);
  return lines.join('\n');
}

/**
 * Publishes an existing AI Review onto the corresponding GitHub Pull Request via Octokit.
 */
export async function publishReviewToGitHub(
  userId,
  pullRequestId,
  { reviewId } = {},
  { ghClient = githubService } = {},
) {
  const prDoc = await PullRequest.findOne({ _id: pullRequestId, userId });
  if (!prDoc) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Pull request not found');
  }

  const repo = await Repository.findOne({ _id: prDoc.repositoryId, userId });
  if (!repo) {
    throw new ApiError(404, ERROR_CODES.NOT_FOUND, 'Repository not found');
  }
  if (!repo.installationId) {
    throw new ApiError(
      400,
      ERROR_CODES.GITHUB_NOT_CONNECTED,
      'Posting comments onto GitHub PRs requires a connected GitHub App installation. You can still export reviews as Markdown.',
    );
  }

  const reviewQuery = reviewId
    ? { _id: reviewId, pullRequestId: prDoc._id, userId }
    : { pullRequestId: prDoc._id, userId };
  const reviewDoc = await Review.findOne(reviewQuery).sort({ createdAt: -1 });
  if (!reviewDoc) {
    throw new ApiError(
      404,
      ERROR_CODES.NOT_FOUND,
      'No completed AI review found to publish for this pull request.',
    );
  }

  const markdownBody = formatReviewMarkdown(reviewDoc, prDoc);
  const ghReview = await ghClient.createPullRequestReview(
    repo.installationId,
    repo.owner,
    repo.name,
    prDoc.githubPrNumber,
    { body: markdownBody, event: 'COMMENT' },
  );

  reviewDoc.publishedToGitHub = true;
  reviewDoc.publishedAt = new Date();
  reviewDoc.githubReviewId = ghReview.id || null;
  reviewDoc.githubReviewUrl = ghReview.htmlUrl || prDoc.url;
  await reviewDoc.save();

  return serializeReview(reviewDoc, prDoc.headSha || '');
}

/**
 * Processes validated GitHub webhook deliveries (`ping`, `pull_request`, `push`, `installation`).
 */
export async function handleGitHubWebhookEvent(
  event,
  deliveryId,
  body,
  { ghClient = githubService, aiClient = aiService, enqueuePrFn = queueService.enqueuePrAnalysis, enqueueIndexFn = queueService.enqueueRepoIndexing } = {},
) {
  if (!trackDeliveryId(deliveryId)) {
    return { statusCode: 200, duplicate: true, action: 'ignored_duplicate' };
  }

  if (event === 'ping') {
    return { statusCode: 200, action: 'pong' };
  }

  if (event === 'pull_request') {
    const action = body?.action;
    const pr = body?.pull_request;
    const ghRepoId = body?.repository?.id;
    if (!pr || !ghRepoId) {
      return { statusCode: 200, action: 'ignored_malformed_pr' };
    }

    const connectedRepos = await Repository.find({ githubId: ghRepoId });
    if (connectedRepos.length === 0) {
      return { statusCode: 200, action: 'ignored_unconnected_repo' };
    }

    const resolvedState = pr.merged ? 'merged' : pr.state || 'open';

    for (const repo of connectedRepos) {
      const prDoc = await PullRequest.findOneAndUpdate(
        { repositoryId: repo._id, githubPrNumber: pr.number },
        {
          $set: {
            userId: repo.userId,
            title: pr.title || `Pull Request #${pr.number}`,
            description: pr.body || '',
            author: pr.user?.login || 'unknown',
            baseBranch: pr.base?.ref || repo.defaultBranch || 'main',
            headBranch: pr.head?.ref || 'feature',
            headSha: pr.head?.sha || null,
            state: resolvedState,
            changedFiles: pr.changed_files || 0,
            additions: pr.additions || 0,
            deletions: pr.deletions || 0,
            url:
              pr.html_url ||
              `https://github.com/${repo.fullName}/pull/${pr.number}`,
          },
          $setOnInsert: {
            analysisStatus: 'pending',
          },
        },
        { upsert: true, returnDocument: 'after' },
      );

      if (['opened', 'synchronize', 'reopened'].includes(action)) {
        await triggerPullRequestAnalysis(repo.userId, prDoc._id.toString(), {
          ghClient,
          aiClient,
          enqueueFn: enqueuePrFn,
        });
      }
    }

    return { statusCode: 202, action: `pull_request_${action}`, count: connectedRepos.length };
  }

  if (event === 'push') {
    const ghRepoId = body?.repository?.id;
    const ref = body?.ref || '';
    if (!ghRepoId) {
      return { statusCode: 200, action: 'ignored_push' };
    }

    const addedOrModified = new Set();
    const removed = new Set();
    for (const commit of body?.commits || []) {
      for (const p of commit.removed || []) {
        addedOrModified.delete(p);
        removed.add(p);
      }
      for (const p of [...(commit.added || []), ...(commit.modified || [])]) {
        removed.delete(p);
        addedOrModified.add(p);
      }
    }

    const indexableChangedPaths = [...addedOrModified].filter((p) => isIndexableFile(p, 0));
    const removedPaths = [...removed];

    const connectedRepos = await Repository.find({ githubId: ghRepoId });
    let queued = 0;
    let incremental = 0;

    const pushedBranch = ref.startsWith('refs/heads/') ? ref.slice('refs/heads/'.length) : '';
    for (const repo of connectedRepos) {
      const trackedBranches = new Set([repo.defaultBranch, ...(repo.indexedBranches || [])]);
      if (!pushedBranch || !trackedBranches.has(pushedBranch)) continue;

      const canRunIncremental =
        repo.indexingStatus === 'completed' &&
        (indexableChangedPaths.length > 0 || removedPaths.length > 0) &&
        indexableChangedPaths.length <= 25 &&
        !body?.forced;

      if (canRunIncremental) {
        const downloadedFiles = [];
        for (const filePath of indexableChangedPaths) {
          try {
            const file = await ghClient.getFileContent(
              repo.installationId,
              repo.owner,
              repo.name,
              filePath,
              pushedBranch,
            );
            if (file.content && file.content.trim().length > 0) {
              downloadedFiles.push({
                path: file.path,
                language: detectLanguage(file.path) || 'text',
                content: file.content,
              });
            }
          } catch {
            // Skip files deleted in later commits within the same push
          }
        }

        const commitSha = body?.after || repo.lastIndexedCommit || '0'.repeat(40);
        const result = await aiClient.incrementalIndexRepository({
          repositoryId: repo._id.toString(),
          userId: repo.userId.toString(),
          commitSha,
          branch: pushedBranch,
          modifiedFiles: downloadedFiles,
          removedPaths,
        });

        await Repository.updateOne(
          { _id: repo._id, userId: repo.userId },
          {
            $set: {
              lastIndexedAt: new Date(),
              ...(pushedBranch === repo.defaultBranch && /^[0-9a-f]{40}$/i.test(commitSha)
                ? { lastIndexedCommit: commitSha }
                : {}),
              ...(typeof result?.totalChunks === 'number' ? { totalChunks: result.totalChunks } : {}),
            },
          },
        );
        incremental += 1;
      } else {
        await indexingService.triggerIndexing(
          repo.userId,
          repo._id.toString(),
          { branch: pushedBranch, force: true },
          { ghClient, aiClient, enqueueFn: enqueueIndexFn },
        );
        queued += 1;
      }
    }
    return {
      statusCode: queued > 0 || incremental > 0 ? 202 : 200,
      action: incremental > 0 ? 'push_incremental' : 'push',
      queued,
      incremental,
    };
  }

  if (event === 'installation' && body?.action === 'deleted' && body?.installation?.id) {
    await User.updateMany(
      { installationId: body.installation.id },
      { $set: { installationId: null } },
    );
    return { statusCode: 200, action: 'installation_unlinked' };
  }

  return { statusCode: 200, action: `ignored_${event || 'unknown'}` };
}
