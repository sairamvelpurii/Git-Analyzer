/**
 * Shared Domain TypeScript Interfaces
 *
 * These types mirror the MongoDB collections documented in `docs/05-DATABASE-DESIGN.md`
 * and REST payloads in `docs/14-API-REFERENCE.md` so the Phase 1 mock UI transitions
 * seamlessly into real backend integration in Phase 2+.
 */

export type IndexingStatus =
  | 'pending'
  | 'queued'
  | 'indexing'
  | 'completed'
  | 'failed'
  | 'stale';

export type PullRequestState = 'open' | 'closed' | 'merged';

export type AnalysisStatus = 'pending' | 'analyzing' | 'completed' | 'failed';

export type SeverityLevel = 'critical' | 'high' | 'medium' | 'low';

export type FindingCategory =
  | 'security'
  | 'bug'
  | 'performance'
  | 'maintainability'
  | 'testing'
  | 'style';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type LLMProviderType = 'ollama' | 'groq' | 'openrouter';

export interface User {
  id: string;
  name: string;
  email: string;
  githubUsername: string | null;
  avatarUrl: string | null;
  githubConnected: boolean;
  installationId?: number | null;
  preferredLlmProvider: LLMProviderType;
  preferredLlmModel: string;
  createdAt: string;
}

export interface Repository {
  id: string;
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string;
  defaultBranch: string;
  indexedBranches?: string[];
  autoPublishPrReviews?: boolean;
  language: string | null;
  languages: string[];
  isPrivate: boolean;
  installationId: number | null;
  indexingStatus: IndexingStatus;
  lastIndexedAt: string | null;
  lastIndexedCommit: string | null;
  totalFiles: number;
  totalChunks: number;
  pullRequestCount: number;
  conversationCount: number;
  connectedAt: string;
}

export interface IndexingJob {
  id: string;
  repositoryId: string;
  repositoryFullName: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  stage: 'queued' | 'fetching_files' | 'chunking_and_embedding' | 'completed' | 'failed';
  progressPercent: number;
  progress: {
    totalFiles: number;
    processedFiles: number;
    totalChunks: number;
  };
  commitSha: string;
  branch?: string;
  error: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface Citation {
  filePath: string;
  symbolName?: string;
  startLine: number;
  endLine: number;
  snippet: string;
  score?: number;
}

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  metadata?: {
    tokenCount?: number;
    model?: string;
    latencyMs?: number;
    agentTrace?: string[];
  };
  createdAt: string;
}

export interface Conversation {
  id: string;
  repositoryId: string;
  repositoryFullName: string;
  title: string;
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
}

export interface PullRequestFile {
  filename: string;
  status: 'added' | 'modified' | 'removed' | 'renamed';
  additions: number;
  deletions: number;
  patch?: string;
}

export interface PullRequest {
  id: string;
  repositoryId: string;
  repositoryFullName: string;
  githubPrNumber: number;
  title: string;
  description: string;
  author: string;
  baseBranch: string;
  headBranch: string;
  headSha: string;
  state: PullRequestState;
  changedFiles: number;
  additions: number;
  deletions: number;
  url: string;
  analysisStatus: AnalysisStatus;
  latestRiskLevel?: RiskLevel;
  files?: PullRequestFile[];
  lastAnalyzedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewFinding {
  id: string;
  severity: SeverityLevel;
  category: FindingCategory;
  file: string;
  line: number;
  endLine?: number;
  title: string;
  description: string;
  suggestion: string;
  confidence: number;
}

export interface Review {
  id: string;
  pullRequestId: string;
  repositoryId: string;
  commitSha: string;
  summary: string;
  overallRisk: RiskLevel;
  findings: ReviewFinding[];
  stats: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  model: string;
  latencyMs: number;
  publishedToGitHub?: boolean;
  publishedAt?: string | null;
  githubReviewId?: number | null;
  githubReviewUrl?: string | null;
  createdAt: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  language?: string;
  sizeBytes?: number;
  children?: FileTreeNode[];
}

export interface BranchInfo {
  name: string;
  commitSha: string;
  isProtected: boolean;
  isDefault: boolean;
  isIndexed: boolean;
}

export interface RepositoryBranchesResponse {
  repositoryId: string;
  defaultBranch: string;
  indexedBranches: string[];
  branches: BranchInfo[];
}

export interface CodeSymbol {
  filePath: string;
  symbolName: string;
  chunkType: string;
  language: string;
  startLine: number;
  endLine: number;
  branch: string;
}

export interface RepositoryInsights {
  repositoryId: string;
  totalFiles: number;
  totalChunks: number;
  languages: Array<{ language: string; files: number; chunks: number }>;
  directories: Array<{ directory: string; files: number; chunks: number }>;
  symbolBreakdown: Record<string, number>;
}
