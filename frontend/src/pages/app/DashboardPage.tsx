import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderGit2, MessageSquareCode, Layers, ArrowRight, Plus } from 'lucide-react';
import { Button, Card, EmptyState, Skeleton, StatusIndicator } from '@/components/ui';
import { ConnectRepoModal } from '@/components/features/repos/ConnectRepoModal';
import { IndexingProgressCard } from '@/components/features/repos/IndexingProgressCard';
import { useConversations, useIndexingJobs, useRepositories } from '@/hooks/useWorkspace';
import { useAuthStore } from '@/stores/authStore';
import { formatRelativeTime } from '@/utils/cn';

export const DashboardPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { repositories, isLoading } = useRepositories();
  const indexingJobs = useIndexingJobs(repositories);
  const { conversations } = useConversations();
  const [connectOpen, setConnectOpen] = useState(false);

  const indexedCount = repositories.filter((r) => r.indexingStatus === 'completed').length;
  const totalChunks = repositories.reduce((sum, r) => sum + (r.totalChunks || 0), 0);
  const activeJobs = indexingJobs.filter(
    (j) => j.status === 'queued' || j.status === 'processing',
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--ga-hairline)]">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-[0.08em] text-quiet">
            OVERVIEW · GITANALYZER WORKSPACE
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.03em] text-ink">
            Welcome, {user?.name || 'Developer'}
          </h1>
          <p className="text-sm text-muted">
            Connect any public GitHub repository, index its source files, and explore it with RAG
            Q&A.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setConnectOpen(true)}
          >
            Add Repository
          </Button>
          <Link to="/app/chat">
            <Button variant="primary" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
              Open AI Chat
            </Button>
          </Link>
        </div>
      </div>

      {/* 3 Core Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card variant="default" padding="md" className="space-y-2">
          <div className="flex items-center justify-between text-quiet">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em]">Repositories</span>
            <FolderGit2 className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-ink">{repositories.length}</p>
          <p className="text-xs text-quiet">{indexedCount} indexed and ready for chat</p>
        </Card>

        <Card variant="default" padding="md" className="space-y-2">
          <div className="flex items-center justify-between text-quiet">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em]">
              Indexed Chunks
            </span>
            <Layers className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-ink">
            {totalChunks.toLocaleString()}
          </p>
          <p className="text-xs text-quiet">Stored as semantic vector embeddings</p>
        </Card>

        <Card variant="default" padding="md" className="space-y-2">
          <div className="flex items-center justify-between text-quiet">
            <span className="font-mono text-[11px] uppercase tracking-[0.06em]">
              Chat Threads
            </span>
            <MessageSquareCode className="h-4 w-4" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-ink">{conversations.length}</p>
          <p className="text-xs text-quiet">Saved per repository in MongoDB</p>
        </Card>
      </div>

      {/* Active Indexing Jobs */}
      {activeJobs.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.06em] font-mono text-ink">
            Active Indexing Jobs
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeJobs.map((job) => (
              <IndexingProgressCard key={job.id} job={job} />
            ))}
          </div>
        </div>
      )}

      {/* Repositories & Recent Chats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              Your Repositories
            </h2>
            <Link to="/app/repos" className="font-mono text-xs text-primary-700 hover:underline">
              Manage all →
            </Link>
          </div>

          {isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : repositories.length === 0 ? (
            <EmptyState
              icon={<FolderGit2 className="h-5 w-5" />}
              title="No repositories added yet"
              description="Paste a public GitHub URL to inspect its code, build vector embeddings, and ask questions."
              primaryAction={{ label: 'Add Public Repository', onClick: () => setConnectOpen(true) }}
            />
          ) : (
            <div className="space-y-3">
              {repositories.slice(0, 5).map((repo) => (
                <Card
                  key={repo.id}
                  variant="default"
                  padding="sm"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <Link
                      to={`/app/repos/${repo.id}`}
                      className="font-mono text-sm font-semibold text-ink hover:text-primary-700 truncate block"
                    >
                      {repo.fullName}
                    </Link>
                    <p className="font-mono text-xs text-quiet">
                      {repo.language || 'Source'} · {repo.totalFiles} files · {repo.totalChunks}{' '}
                      chunks
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <StatusIndicator status={repo.indexingStatus} />
                    <Link
                      to={
                        repo.indexingStatus === 'completed'
                          ? `/app/repos/${repo.id}/chat`
                          : `/app/repos/${repo.id}`
                      }
                    >
                      <Button variant="outline" size="sm">
                        {repo.indexingStatus === 'completed' ? 'Chat' : 'Inspect'}
                      </Button>
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-[-0.02em] text-ink">
              Recent Conversations
            </h2>
            <Link to="/app/chat" className="font-mono text-xs text-primary-700 hover:underline">
              Open chat →
            </Link>
          </div>

          {conversations.length === 0 ? (
            <EmptyState
              icon={<MessageSquareCode className="h-5 w-5" />}
              title="No conversations yet"
              description="Once a repository finishes indexing, start an AI chat to ask about its files and logic."
            />
          ) : (
            <div className="space-y-3">
              {conversations.slice(0, 5).map((conv) => (
                <Link
                  key={conv.id}
                  to={`/app/repos/${conv.repositoryId}/chat?conversationId=${conv.id}`}
                  className="block"
                >
                  <Card
                    variant="default"
                    padding="sm"
                    className="hover:border-ink transition-colors space-y-1"
                  >
                    <p className="text-sm font-medium text-ink truncate">{conv.title}</p>
                    <p className="font-mono text-[11px] text-quiet truncate">
                      {conv.repositoryFullName || 'Repository'} · {conv.messageCount} msgs ·{' '}
                      {formatRelativeTime(conv.lastMessageAt)}
                    </p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConnectRepoModal open={connectOpen} onClose={() => setConnectOpen(false)} />
    </div>
  );
};
