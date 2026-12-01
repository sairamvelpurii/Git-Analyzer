export type LLMProviderType = 'openrouter' | 'groq' | 'ollama' | 'mock';

export type IndexingStatus =
  | 'pending'
  | 'queued'
  | 'indexing'
  | 'completed'
  | 'failed'
  | 'stale';

export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export type JobStage =
  | 'queued'
  | 'fetching_files'
  | 'chunking_and_embedding'
  | 'completed'
  | 'failed';

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  role: 'user' | 'admin';
  defaultLlmProvider?: string | null;
  defaultLlmModel?: string | null;
}

export interface ValidatedGitHubRepo {
  valid: boolean;
  githubId: number;
  owner: string;
  name: string;
  fullName: string;
  description: string;
  defaultBranch: string;
  language: string | null;
  primaryLanguage: string | null;
  stars: number;
  isPrivate: boolean;
  htmlUrl: string;
}

export interface IndexingJob {
  id: string;
  repositoryId: string;
  repositoryFullName?: string;
  status: JobStatus;
  stage: JobStage;
  progress: {
    totalFiles: number;
    processedFiles: number;
    totalChunks: number;
  };
  progressPercent?: number;
  commitSha: string;
  branch: string;
  error?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt?: string;
}

export interface Repository {
  id: string;
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string;
  htmlUrl?: string;
  defaultBranch: string;
  language: string | null;
  languages: string[];
  stars?: number;
  isPrivate: boolean;
  indexingStatus: IndexingStatus;
  indexingError?: string | null;
  lastIndexedAt: string | null;
  lastIndexedCommit: string | null;
  totalFiles: number;
  totalChunks: number;
  conversationCount: number;
  connectedAt: string;
  latestIndexingJob?: IndexingJob | null;
}

export interface Citation {
  filePath: string;
  symbolName?: string | null;
  language?: string | null;
  startLine: number;
  endLine: number;
  snippet: string;
  score: number | null;
  githubUrl?: string | null;
}

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: Citation[];
  metadata?: {
    tokenCount?: number | null;
    model?: string | null;
    provider?: string | null;
    latencyMs?: number | null;
  };
  createdAt: string;
}

export interface Conversation {
  id: string;
  repositoryId: string;
  repositoryFullName?: string | null;
  title: string;
  messageCount: number;
  lastMessageAt: string;
  createdAt: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'directory' | 'file';
  size?: number;
  language?: string | null;
  children?: FileTreeNode[];
}
