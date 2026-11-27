import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ExternalLink, GitBranch, RefreshCw, MessageSquareCode, FileCode2, GitPullRequest } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  ErrorState,
  Select,
  StatusIndicator,
  Tabs,
} from '@/components/ui';
import { IndexingProgressCard } from '@/components/features/repos/IndexingProgressCard';
import {
  useConversations,
  useIndexingJobs,
  usePullRequests,
  useRepositories,
  useRepositoryBranches,
} from '@/hooks/useWorkspace';
import { formatRelativeTime } from '@/utils/cn';

export const RepoDetailPage: React.FC = () => {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();

  const { repositories, triggerIndexing } = useRepositories();
  const { data: jobs = [] } = useIndexingJobs();
  const { data: conversations = [] } = useConversations(repoId);
  const { data: pullRequests = [] } = usePullRequests(repoId);

  const repository = repositories.find((r) => r.id === repoId);
  const { branches, indexedBranches } = useRepositoryBranches(repository?.id);
  const [selectedBranch, setSelectedBranch] = useState<string>('');

  useEffect(() => {
    if (repository && !selectedBranch) {
      setSelectedBranch(repository.defaultBranch);
    }
  }, [repository, selectedBranch]);

  if (!repository) {
    return (
      <ErrorState
        variant="fullPage"
        title="Repository not found"
        errorCode="NOT_FOUND"
        message="This repository does not exist in your workspace or you do not have access."
        onRetry={() => navigate('/app/repos')}
      />
    );
  }

  const targetBranch = selectedBranch || repository.defaultBranch;
  const branchOptions =
    branches.length > 0
      ? branches.map((b) => ({
          value: b.name,
          label: `${b.name}${b.isIndexed ? ' (indexed)' : ''}`,
        }))
      : [{ value: repository.defaultBranch, label: repository.defaultBranch }];

  const latestJob = jobs.find((j) => j.repositoryId === repository.id);
  const isIndexing = repository.indexingStatus === 'indexing';

  return (
    <div className="space-y-6">
      {/* Shared Repository Header */}
      <Card className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl sm:text-2xl font-bold text-ink">
                {repository.fullName}
              </h1>
              <Badge variant="neutral">
                {repository.isPrivate ? 'Private' : 'Public'}
              </Badge>
              <StatusIndicator status={repository.indexingStatus} />
            </div>

            <p className="text-sm text-body max-w-3xl">{repository.description}</p>

            <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-quiet pt-1">
              <span className="inline-flex items-center gap-1">
                <GitBranch className="h-3.5 w-3.5" /> {repository.defaultBranch}
              </span>
              <span>{repository.totalFiles} files</span>
              <span>{repository.totalChunks} Qdrant chunks</span>
              <span>Indexed {formatRelativeTime(repository.lastIndexedAt)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="w-44">
              <Select
                aria-label="Select branch to index"
                value={targetBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                options={branchOptions}
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={isIndexing}
              onClick={() =>
                triggerIndexing(repository.id, { branch: targetBranch, force: true })
              }
              leftIcon={
                <RefreshCw className={isIndexing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
              }
            >
              {isIndexing ? 'Indexing...' : `Index ${targetBranch}`}
            </Button>
            <a
              href={`https://github.com/${repository.fullName}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 border border-[var(--ga-border)] bg-surface text-xs font-medium text-ink hover:border-ink rounded-[2px]"
            >
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <Tabs
          variant="underline"
          activeTab="overview"
          onChange={(tab) => {
            if (tab === 'files') navigate(`/app/repos/${repository.id}/files`);
            if (tab === 'chat') navigate(`/app/repos/${repository.id}/chat`);
            if (tab === 'pulls') navigate(`/app/repos/${repository.id}/pulls`);
          }}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'files', label: 'Files', icon: <FileCode2 className="h-3.5 w-3.5" /> },
            { id: 'chat', label: 'AI Chat', icon: <MessageSquareCode className="h-3.5 w-3.5" /> },
            {
              id: 'pulls',
              label: 'Pull Requests',
              count: pullRequests.length,
              icon: <GitPullRequest className="h-3.5 w-3.5" />,
            },
          ]}
        />
      </Card>

      {repository.indexingStatus === 'failed' && (
        <Alert
          variant="error"
          title="Last indexing job failed"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => triggerIndexing(repository.id)}
            >
              Retry Index
            </Button>
          }
        >
          Trigger a fresh indexing job to embed functions and classes into Qdrant.
        </Alert>
      )}

      {latestJob && latestJob.status === 'processing' && (
        <IndexingProgressCard job={latestJob} />
      )}

      {/* Overview Body */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="space-y-4">
          <h2 className="font-mono text-xs uppercase tracking-[0.06em] font-semibold text-ink">
            Index &amp; Language Telemetry
          </h2>

          <div className="flex flex-wrap gap-2">
            {repository.languages.map((lang) => (
              <Badge key={lang} variant="neutral">
                {lang}
              </Badge>
            ))}
          </div>

          <dl className="divide-y divide-[var(--ga-hairline)] text-sm">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-quiet">Vector Collection</dt>
              <dd className="font-mono text-ink">code_embeddings (384d)</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-quiet">Last Commit SHA</dt>
              <dd className="font-mono text-ink">
                {repository.lastIndexedCommit?.slice(0, 10) ?? '—'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-quiet">Indexed Branches</dt>
              <dd className="font-mono text-ink text-right">
                {indexedBranches.length > 0 ? indexedBranches.join(', ') : repository.defaultBranch}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-quiet">Installation ID</dt>
              <dd className="font-mono text-ink">#{repository.installationId}</dd>
            </div>
          </dl>
        </Card>

        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.06em] font-semibold text-ink">
              Recent Threads &amp; Pull Requests
            </h2>
            <Link
              to={`/app/repos/${repository.id}/chat`}
              className="font-mono text-xs text-primary-700 hover:underline"
            >
              Ask AI →
            </Link>
          </div>

          <div className="space-y-2.5">
            {conversations.map((conv) => (
              <Link
                key={conv.id}
                to={`/app/repos/${repository.id}/chat?conversationId=${conv.id}`}
                className="block p-3 border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] transition-colors"
              >
                <p className="text-sm font-medium text-ink">{conv.title}</p>
                <p className="font-mono text-[11px] text-quiet mt-0.5">
                  {conv.messageCount} messages · {formatRelativeTime(conv.lastMessageAt)}
                </p>
              </Link>
            ))}

            {pullRequests.slice(0, 2).map((pr) => (
              <Link
                key={pr.id}
                to={`/app/repos/${repository.id}/pulls/${pr.githubPrNumber}`}
                className="flex items-center justify-between gap-3 p-3 border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] transition-colors"
              >
                <span className="text-sm font-medium text-ink truncate">
                  #{pr.githubPrNumber} {pr.title}
                </span>
                {pr.latestRiskLevel && (
                  <Badge variant={pr.latestRiskLevel}>{pr.latestRiskLevel}</Badge>
                )}
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
