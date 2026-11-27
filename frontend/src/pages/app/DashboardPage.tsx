import React from 'react';
import { Link } from 'react-router-dom';
import { FolderGit2, MessageSquareCode, GitPullRequest, ArrowRight } from 'lucide-react';
import { Badge, Button, Card, StatusIndicator } from '@/components/ui';
import { IndexingProgressCard } from '@/components/features/repos/IndexingProgressCard';
import {
  useConversations,
  useIndexingJobs,
  usePullRequests,
  useRepositories,
} from '@/hooks/useWorkspace';
import { useAuthStore } from '@/stores/authStore';
import { formatRelativeTime } from '@/utils/cn';

/**
 * Authenticated Workspace Dashboard (`/app/dashboard`)
 *
 * Displays summary repository/RAG/PR metrics, live BullMQ indexing jobs,
 * recent activity feed, and quick workspace actions.
 */
export const DashboardPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { repositories } = useRepositories();
  const { data: jobs = [] } = useIndexingJobs();
  const { data: conversations = [] } = useConversations();
  const { data: pullRequests = [] } = usePullRequests();

  const indexedCount = repositories.filter((r) => r.indexingStatus === 'completed').length;
  const totalChunks = repositories.reduce((sum, r) => sum + r.totalChunks, 0);
  const reviewedPrCount = pullRequests.filter((p) => p.analysisStatus === 'completed').length;
  const activeJobs = jobs.filter((j) => j.status === 'processing' || j.status === 'queued');

  return (
    <div className="space-y-8">
      {/* Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-ink">
            Welcome back, {user?.name ?? 'Developer'}
          </h1>
          <p className="text-sm text-body">
            Check repository scan progress, ask questions about your code, and inspect PR reviews.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/app/repos">
            <Button variant="outline" size="sm" leftIcon={<FolderGit2 className="h-3.5 w-3.5" />}>
              Connect Repo
            </Button>
          </Link>
          <Link to="/app/chat">
            <Button variant="primary" size="sm" leftIcon={<MessageSquareCode className="h-3.5 w-3.5" />}>
              Ask AI
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="space-y-1">
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            Connected Repos
          </span>
          <p className="font-mono text-3xl font-bold text-ink">{repositories.length}</p>
          <p className="text-xs text-primary-700 font-medium">{indexedCount} ready to search</p>
        </Card>

        <Card className="space-y-1">
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            Saved Code Blocks
          </span>
          <p className="font-mono text-3xl font-bold text-ink">{totalChunks}</p>
          <p className="text-xs text-quiet">Functions &amp; classes indexed</p>
        </Card>

        <Card className="space-y-1">
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            AI Conversations
          </span>
          <p className="font-mono text-3xl font-bold text-ink">{conversations.length}</p>
          <p className="text-xs text-quiet">Linked to real code lines</p>
        </Card>

        <Card className="space-y-1">
          <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
            PRs Reviewed
          </span>
          <p className="font-mono text-3xl font-bold text-ink">{reviewedPrCount}</p>
          <p className="text-xs text-quiet">{pullRequests.length} pull requests synced</p>
        </Card>
      </div>

      {/* Active BullMQ Jobs */}
      {activeJobs.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-mono text-xs uppercase tracking-[0.06em] text-quiet font-medium">
            Active Indexing Jobs ({activeJobs.length})
          </h2>
          <div className="grid grid-cols-1 gap-3">
            {activeJobs.map((job) => (
              <IndexingProgressCard key={job.id} job={job} />
            ))}
          </div>
        </section>
      )}

      {/* Lower Two-Column Activity & Quick Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card padding="none" className="lg:col-span-7 overflow-hidden">
          <div className="px-5 py-3.5 bg-paper border-b border-[var(--ga-hairline)] flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.06em] font-semibold text-ink">
              Recent Pull Requests &amp; Chats
            </h2>
            <Link to="/app/history" className="font-mono text-xs text-primary-700 hover:underline">
              View all
            </Link>
          </div>

          <div className="divide-y divide-[var(--ga-hairline)]">
            {pullRequests.length === 0 && conversations.length === 0 && (
              <div className="px-5 py-8 text-center text-sm text-quiet">
                No recent pull requests or codebase chats yet. Connect a repository to get started.
              </div>
            )}

            {pullRequests.slice(0, 2).map((pr) => (
              <Link
                key={pr.id}
                to={`/app/repos/${pr.repositoryId}/pulls/${pr.githubPrNumber}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-paper/70 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">
                    <GitPullRequest className="inline h-3.5 w-3.5 mr-1.5 text-quiet" />
                    PR #{pr.githubPrNumber}: {pr.title}
                  </p>
                  <p className="font-mono text-[11px] text-quiet mt-0.5">
                    {pr.repositoryFullName} · {formatRelativeTime(pr.updatedAt)}
                  </p>
                </div>
                {pr.latestRiskLevel ? (
                  <Badge variant={pr.latestRiskLevel}>{pr.latestRiskLevel}</Badge>
                ) : (
                  <StatusIndicator status={pr.analysisStatus} />
                )}
              </Link>
            ))}

            {conversations.slice(0, 2).map((conv) => (
              <Link
                key={conv.id}
                to={`/app/repos/${conv.repositoryId}/chat?conversationId=${conv.id}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-paper/70 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">
                    <MessageSquareCode className="inline h-3.5 w-3.5 mr-1.5 text-primary-700" />
                    {conv.title}
                  </p>
                  <p className="font-mono text-[11px] text-quiet mt-0.5">
                    {conv.repositoryFullName} · {conv.messageCount} messages
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-quiet shrink-0" />
              </Link>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.06em] font-semibold text-ink">
              GitHub App Connection
            </h2>
            <Badge variant={user?.githubConnected ? 'success' : 'warning'}>
              {user?.githubConnected ? 'Connected' : 'Pending'}
            </Badge>
          </div>
          <p className="text-sm text-body">
            {user?.githubConnected ? (
              <>
                Linked as <span className="font-mono text-ink">@{user.githubUsername ?? 'github-user'}</span>{' '}
                (Installation #{user.installationId ?? 'active'}). Preferred model:{' '}
              </>
            ) : (
              <>
                GitHub App not linked yet — connect it from{' '}
                <Link to="/app/settings" className="underline text-ink">
                  Settings
                </Link>
                . Preferred model:{' '}
              </>
            )}
            <span className="font-mono text-ink">
              {user?.preferredLlmProvider
                ? `${user.preferredLlmProvider}/${user.preferredLlmModel ?? 'default'}`
                : 'server default'}
            </span>.
          </p>

          <div className="pt-2 border-t border-[var(--ga-hairline)] space-y-2">
            <Link
              to="/app/repos"
              className="flex items-center justify-between p-2.5 border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] text-sm font-medium transition-colors"
            >
              <span>Browse &amp; re-index repositories</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/app/pulls"
              className="flex items-center justify-between p-2.5 border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] text-sm font-medium transition-colors"
            >
              <span>Inspect open Pull Requests</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/app/settings"
              className="flex items-center justify-between p-2.5 border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] text-sm font-medium transition-colors"
            >
              <span>Configure Ollama / Groq preferences</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
};
