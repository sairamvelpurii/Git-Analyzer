import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MessageSquareCode, GitPullRequest, History as HistoryIcon } from 'lucide-react';
import { Badge, Card, EmptyState, Input, Select, Tabs } from '@/components/ui';
import { useConversations, usePullRequests, useRepositories } from '@/hooks/useWorkspace';
import { formatRelativeTime } from '@/utils/cn';

export const HistoryPage: React.FC = () => {
  const { repositories } = useRepositories();
  const { data: conversations = [] } = useConversations();
  const { data: pullRequests = [] } = usePullRequests();

  const [activeTab, setActiveTab] = useState<'conversations' | 'reviews'>('conversations');
  const [query, setQuery] = useState('');
  const [repoFilter, setRepoFilter] = useState('all');

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      const matchQuery =
        !query.trim() || c.title.toLowerCase().includes(query.toLowerCase());
      const matchRepo = repoFilter === 'all' || c.repositoryId === repoFilter;
      return matchQuery && matchRepo;
    });
  }, [conversations, query, repoFilter]);

  const analyzedPrs = useMemo(() => {
    return pullRequests.filter((pr) => {
      if (pr.analysisStatus !== 'completed') return false;
      const matchQuery =
        !query.trim() || pr.title.toLowerCase().includes(query.toLowerCase());
      const matchRepo = repoFilter === 'all' || pr.repositoryId === repoFilter;
      return matchQuery && matchRepo;
    });
  }, [pullRequests, query, repoFilter]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-ink">
          Analysis History
        </h1>
        <p className="text-sm text-body mt-0.5">
          Search across past RAG codebase conversations and automated PR reviews.
        </p>
      </div>

      <Tabs
        variant="pill"
        activeTab={activeTab}
        onChange={(id) => setActiveTab(id as 'conversations' | 'reviews')}
        tabs={[
          { id: 'conversations', label: 'Conversations', count: conversations.length },
          {
            id: 'reviews',
            label: 'PR Analyses',
            count: pullRequests.filter((p) => p.analysisStatus === 'completed').length,
          },
        ]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          placeholder="Filter by topic or PR title..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search history"
        />
        <Select
          aria-label="Filter history by repository"
          value={repoFilter}
          onChange={(e) => setRepoFilter(e.target.value)}
          options={[
            { value: 'all', label: 'Repository: All Repos' },
            ...repositories.map((r) => ({ value: r.id, label: r.fullName })),
          ]}
        />
      </div>

      {activeTab === 'conversations' ? (
        filteredConversations.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon className="h-6 w-6" />}
            title="No conversations found"
            description="Adjust your filters or start a new codebase Q&A thread."
          />
        ) : (
          <div className="space-y-3">
            {filteredConversations.map((conv) => (
              <Link
                key={conv.id}
                to={`/app/repos/${conv.repositoryId}/chat?conversationId=${conv.id}`}
                className="block"
              >
                <Card variant="interactive" className="flex items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <MessageSquareCode className="h-4 w-4 text-primary-700 shrink-0" />
                      <h2 className="text-sm font-semibold text-ink truncate">{conv.title}</h2>
                    </div>
                    <p className="font-mono text-xs text-quiet">
                      {conv.repositoryFullName} · {conv.messageCount} messages ·{' '}
                      {formatRelativeTime(conv.lastMessageAt)}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 text-quiet shrink-0" />
                </Card>
              </Link>
            ))}
          </div>
        )
      ) : analyzedPrs.length === 0 ? (
        <EmptyState
          icon={<GitPullRequest className="h-6 w-6" />}
          title="No PR analyses found"
          description="Trigger a pull request review to inspect historical findings here."
        />
      ) : (
        <div className="space-y-3">
          {analyzedPrs.map((pr) => (
            <Link
              key={pr.id}
              to={`/app/repos/${pr.repositoryId}/pulls/${pr.githubPrNumber}`}
              className="block"
            >
              <Card variant="interactive" className="flex items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <GitPullRequest className="h-4 w-4 text-ink shrink-0" />
                    <h2 className="text-sm font-semibold text-ink truncate">
                      #{pr.githubPrNumber} {pr.title}
                    </h2>
                    {pr.latestRiskLevel && (
                      <Badge variant={pr.latestRiskLevel}>{pr.latestRiskLevel}</Badge>
                    )}
                  </div>
                  <p className="font-mono text-xs text-quiet">
                    {pr.repositoryFullName} · analyzed {formatRelativeTime(pr.lastAnalyzedAt)}
                  </p>
                </div>
                <ArrowRight className="h-4 w-4 text-quiet shrink-0" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};
