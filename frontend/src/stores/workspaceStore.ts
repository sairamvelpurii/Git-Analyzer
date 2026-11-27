import { create } from 'zustand';
import type {
  Conversation,
  IndexingJob,
  Message,
  PullRequest,
  Repository,
  Review,
} from '@/types';
import {
  DEMO_AVAILABLE_GITHUB_REPOS,
  DEMO_CONVERSATIONS,
  DEMO_INDEXING_JOBS,
  DEMO_MESSAGES_BY_CONVERSATION,
  DEMO_PULL_REQUESTS,
  DEMO_REPOSITORIES,
  DEMO_REVIEWS_BY_PR,
} from '@/utils/mockData';

/**
 * Phase 1 Interactive Workspace Store
 *
 * Keeps interactive UI state across Dashboard, Repositories, AI Chat, and PR Analysis
 * during Phase 1 (before MongoDB / BullMQ / FastAPI are wired in Phases 2–6).
 * Every action is explicitly marked as a Phase 1 local simulation.
 */

interface WorkspaceState {
  repositories: Repository[];
  indexingJobs: IndexingJob[];
  conversations: Conversation[];
  messagesByConversation: Record<string, Message[]>;
  pullRequests: PullRequest[];
  reviewsByPr: Record<string, Review>;
  availableGithubRepos: typeof DEMO_AVAILABLE_GITHUB_REPOS;

  connectRepository: (githubId: number) => Repository | null;
  connectPublicRepository: (repoUrl: string) => Repository;
  triggerIndexing: (repositoryId: string, branch?: string) => void;
  createConversation: (repositoryId: string, title?: string) => Conversation;
  sendDemoQuestion: (conversationId: string, question: string) => void;
  deleteConversation: (conversationId: string) => void;
  triggerPrAnalysis: (pullRequestId: string) => void;
  publishDemoReview: (pullRequestId: string) => void;
  updateDemoRepoSettings: (
    repositoryId: string,
    settings: { autoPublishPrReviews?: boolean },
  ) => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  repositories: DEMO_REPOSITORIES,
  indexingJobs: DEMO_INDEXING_JOBS,
  conversations: DEMO_CONVERSATIONS,
  messagesByConversation: DEMO_MESSAGES_BY_CONVERSATION,
  pullRequests: DEMO_PULL_REQUESTS,
  reviewsByPr: DEMO_REVIEWS_BY_PR,
  availableGithubRepos: DEMO_AVAILABLE_GITHUB_REPOS,

  connectRepository: (githubId) => {
    const candidate = get().availableGithubRepos.find((r) => r.githubId === githubId);
    if (!candidate) return null;

    const newRepo: Repository = {
      id: `repo-${githubId}`,
      githubId: candidate.githubId,
      fullName: candidate.fullName,
      name: candidate.name,
      owner: candidate.owner,
      description: candidate.description,
      defaultBranch: candidate.defaultBranch,
      language: candidate.language,
      languages: [candidate.language],
      isPrivate: candidate.isPrivate,
      installationId: 58291044,
      indexingStatus: 'queued',
      lastIndexedAt: null,
      lastIndexedCommit: null,
      totalFiles: 0,
      totalChunks: 0,
      pullRequestCount: 0,
      conversationCount: 0,
      connectedAt: new Date().toISOString(),
    };

    set((state) => ({
      repositories: [newRepo, ...state.repositories],
      availableGithubRepos: state.availableGithubRepos.filter(
        (r) => r.githubId !== githubId,
      ),
    }));

    // Simulate async BullMQ indexing progression in Phase 1 preview
    get().triggerIndexing(newRepo.id);
    return newRepo;
  },

  connectPublicRepository: (repoUrl) => {
    const cleaned = repoUrl.trim().replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const [owner = 'github-user', name = 'repository'] = cleaned.split('/');
    const fullName = `${owner}/${name}`;
    const newRepo: Repository = {
      id: `repo-pub-${Date.now()}`,
      githubId: Math.floor(100000 + Math.random() * 899999),
      fullName,
      name,
      owner,
      description: 'Public GitHub repository connected by URL.',
      defaultBranch: 'main',
      indexedBranches: ['main'],
      language: 'TypeScript',
      languages: ['TypeScript'],
      isPrivate: false,
      installationId: null,
      indexingStatus: 'queued',
      lastIndexedAt: null,
      lastIndexedCommit: null,
      totalFiles: 0,
      totalChunks: 0,
      pullRequestCount: 0,
      conversationCount: 0,
      connectedAt: new Date().toISOString(),
    };
    set((state) => ({
      repositories: [newRepo, ...state.repositories],
    }));
    get().triggerIndexing(newRepo.id);
    return newRepo;
  },

  triggerIndexing: (repositoryId, branch) => {
    const repo = get().repositories.find((r) => r.id === repositoryId);
    if (!repo) return;
    const targetBranch = branch || repo.defaultBranch || 'main';

    const jobId = `job-${Date.now()}`;
    const targetFiles = repo.totalFiles > 0 ? repo.totalFiles : 36;
    const newJob: IndexingJob = {
      id: jobId,
      repositoryId,
      repositoryFullName: repo.fullName,
      status: 'processing',
      stage: 'fetching_files',
      progressPercent: 18,
      progress: {
        totalFiles: targetFiles,
        processedFiles: Math.round(targetFiles * 0.18),
        totalChunks: 0,
      },
      commitSha: repo.lastIndexedCommit ?? '8f14e45fceea467a9a3c4d2e9b1a7c0199aa11bb',
      error: null,
      startedAt: new Date().toISOString(),
      completedAt: null,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      repositories: state.repositories.map((r) =>
        r.id === repositoryId ? { ...r, indexingStatus: 'indexing' } : r,
      ),
      indexingJobs: [
        newJob,
        ...state.indexingJobs.filter((j) => j.repositoryId !== repositoryId),
      ],
    }));

    // Progress step 1 -> chunking & embedding
    window.setTimeout(() => {
      set((state) => ({
        indexingJobs: state.indexingJobs.map((j) =>
          j.id === jobId
            ? {
                ...j,
                stage: 'chunking_and_embedding',
                progressPercent: 68,
                progress: {
                  totalFiles: targetFiles,
                  processedFiles: Math.round(targetFiles * 0.68),
                  totalChunks: targetFiles * 5,
                },
              }
            : j,
        ),
      }));
    }, 900);

    // Progress step 2 -> completed
    window.setTimeout(() => {
      const completedAt = new Date().toISOString();
      const totalChunks = targetFiles * 7;
      set((state) => ({
        repositories: state.repositories.map((r) =>
          r.id === repositoryId
            ? {
                ...r,
                indexingStatus: 'completed',
                totalFiles: targetFiles,
                totalChunks,
                indexedBranches: Array.from(
                  new Set([...(r.indexedBranches ?? [r.defaultBranch]), targetBranch]),
                ),
                lastIndexedAt: completedAt,
              }
            : r,
        ),
        indexingJobs: state.indexingJobs.map((j) =>
          j.id === jobId
            ? {
                ...j,
                status: 'completed',
                stage: 'completed',
                progressPercent: 100,
                progress: {
                  totalFiles: targetFiles,
                  processedFiles: targetFiles,
                  totalChunks,
                },
                completedAt,
              }
            : j,
        ),
      }));
    }, 1800);
  },

  createConversation: (repositoryId, title) => {
    const repo = get().repositories.find((r) => r.id === repositoryId);
    const conv: Conversation = {
      id: `conv-${Date.now()}`,
      repositoryId,
      repositoryFullName: repo?.fullName ?? 'unknown/repo',
      title: title?.trim() || 'New Codebase Question',
      messageCount: 0,
      lastMessageAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      conversations: [conv, ...state.conversations],
      messagesByConversation: {
        ...state.messagesByConversation,
        [conv.id]: [],
      },
    }));

    return conv;
  },

  sendDemoQuestion: (conversationId, question) => {
    const conv = get().conversations.find((c) => c.id === conversationId);
    const trimmed = question.trim();
    if (!conv || !trimmed) return;

    const userMessage: Message = {
      id: `msg-u-${Date.now()}`,
      conversationId,
      role: 'user',
      content: trimmed,
      citations: [],
      createdAt: new Date().toISOString(),
    };

    const qLower = trimmed.toLowerCase();
    const isAuthQuery = qLower.includes('auth') || qLower.includes('jwt') || qLower.includes('token');
    const isQueueQuery = qLower.includes('queue') || qLower.includes('bull') || qLower.includes('job');

    // Generate a grounded Phase 1 preview response referencing actual demo files
    const assistantMessage: Message = {
      id: `msg-a-${Date.now() + 1}`,
      conversationId,
      role: 'assistant',
      content: isAuthQuery
        ? `[Phase 1 UI Preview] In \`${conv.repositoryFullName}\`, incoming requests pass through \`authenticateJwt\` in \`src/middleware/auth.middleware.ts\` (lines 5–22), which verifies the \`Bearer\` JWT and attaches \`req.user\` before controllers execute.`
        : isQueueQuery
          ? `[Phase 1 UI Preview] Background jobs in \`${conv.repositoryFullName}\` are enqueued through \`enqueueTaskJob\` in \`src/services/queue.service.ts\` (lines 11–24) with 3 exponential-backoff attempts.`
          : `[Phase 1 UI Preview] Live Qdrant vector retrieval connects in Phase 5. Based on the indexed structure of \`${conv.repositoryFullName}\`, Express routing starts in \`src/app.ts\` (lines 1–14) and mounts middleware from \`src/middleware/\`.`,
      citations: isAuthQuery
        ? [
            {
              filePath: 'src/middleware/auth.middleware.ts',
              symbolName: 'authenticateJwt',
              startLine: 5,
              endLine: 22,
              score: 0.91,
              snippet: 'const decoded = jwt.verify(token, config.jwtSecret) as { sub: string; email: string };',
            },
          ]
        : isQueueQuery
          ? [
              {
                filePath: 'src/services/queue.service.ts',
                symbolName: 'enqueueTaskJob',
                startLine: 11,
                endLine: 24,
                score: 0.88,
                snippet: "return taskQueue.add('process-webhook', payload, { jobId: `webhook-${payload.deliveryId}` });",
              },
            ]
          : [
              {
                filePath: 'src/app.ts',
                symbolName: 'app',
                startLine: 1,
                endLine: 14,
                score: 0.84,
                snippet: "app.use(helmet());\napp.use(cors({ origin: process.env.CORS_ORIGIN }));\napp.use('/api/auth', authRoutes);",
              },
            ],
      metadata: {
        model: 'preview/mock-rag',
        latencyMs: 420,
        tokenCount: 280,
      },
      createdAt: new Date().toISOString(),
    };

    const existing = get().messagesByConversation[conversationId] ?? [];
    const nextTitle =
      existing.length === 0
        ? trimmed.length > 56
          ? `${trimmed.slice(0, 56)}...`
          : trimmed
        : conv.title;

    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              title: nextTitle,
              messageCount: existing.length + 2,
              lastMessageAt: assistantMessage.createdAt,
            }
          : c,
      ),
      messagesByConversation: {
        ...state.messagesByConversation,
        [conversationId]: [...existing, userMessage, assistantMessage],
      },
    }));
  },

  deleteConversation: (conversationId) => {
    set((state) => {
      const nextMessages = { ...state.messagesByConversation };
      delete nextMessages[conversationId];
      return {
        conversations: state.conversations.filter((c) => c.id !== conversationId),
        messagesByConversation: nextMessages,
      };
    });
  },

  triggerPrAnalysis: (pullRequestId) => {
    const pr = get().pullRequests.find((p) => p.id === pullRequestId);
    if (!pr) return;

    set((state) => ({
      pullRequests: state.pullRequests.map((p) =>
        p.id === pullRequestId ? { ...p, analysisStatus: 'analyzing' } : p,
      ),
    }));

    window.setTimeout(() => {
      const now = new Date().toISOString();
      const simulatedReview: Review = {
        id: `rev-${Date.now()}`,
        pullRequestId,
        repositoryId: pr.repositoryId,
        commitSha: pr.headSha,
        summary:
          '[Phase 1 UI Preview] CORS allowlist tightening avoids wildcard origins in production. One medium-severity edge case flagged for local multi-origin development.',
        overallRisk: 'medium',
        findings: [
          {
            id: `f-${Date.now()}`,
            severity: 'medium',
            category: 'maintainability',
            file: 'src/app.ts',
            line: 9,
            endLine: 9,
            title: 'Fallback CORS behavior when CORS_ORIGIN is undefined',
            description:
              'If process.env.CORS_ORIGIN is omitted during local startup, cors({ origin: undefined }) falls back to allowing all origins.',
            suggestion:
              "Fail fast during config validation if CORS_ORIGIN is empty, or split comma-separated origins explicitly.",
            confidence: 0.86,
          },
        ],
        stats: {
          total: 1,
          critical: 0,
          high: 0,
          medium: 1,
          low: 0,
        },
        model: 'preview/mock-analyzer',
        latencyMs: 1120,
        createdAt: now,
      };

      set((state) => ({
        pullRequests: state.pullRequests.map((p) =>
          p.id === pullRequestId
            ? {
                ...p,
                analysisStatus: 'completed',
                latestRiskLevel: simulatedReview.overallRisk,
                lastAnalyzedAt: now,
              }
            : p,
        ),
        reviewsByPr: {
          ...state.reviewsByPr,
          [pullRequestId]: simulatedReview,
        },
      }));
    }, 1500);
  },

  publishDemoReview: (pullRequestId) => {
    const existing = get().reviewsByPr[pullRequestId];
    if (!existing) return;
    set((state) => ({
      reviewsByPr: {
        ...state.reviewsByPr,
        [pullRequestId]: {
          ...existing,
          publishedToGitHub: true,
          publishedAt: new Date().toISOString(),
          githubReviewId: 991234,
          githubReviewUrl: 'https://github.com/maya-lin/taskflow-api/pull/42',
        },
      },
    }));
  },

  updateDemoRepoSettings: (repositoryId, settings) => {
    set((state) => ({
      repositories: state.repositories.map((r) =>
        r.id === repositoryId ? { ...r, ...settings } : r,
      ),
    }));
  },
}));
