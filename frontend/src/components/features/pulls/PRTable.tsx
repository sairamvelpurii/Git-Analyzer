import React from 'react';
import { Link } from 'react-router-dom';
import { GitPullRequest, Play } from 'lucide-react';
import type { PullRequest } from '@/types';
import { Badge, Button, Card, StatusIndicator } from '@/components/ui';
import { formatRelativeTime } from '@/utils/cn';

export interface PRTableProps {
  pullRequests: PullRequest[];
  onAnalyze: (prId: string) => void;
}

const stateBadgeVariant: Record<PullRequest['state'], 'success' | 'info' | 'neutral'> = {
  open: 'success',
  merged: 'info',
  closed: 'neutral',
};

export const PRTable: React.FC<PRTableProps> = ({ pullRequests, onAnalyze }) => {
  return (
    <>
      {/* Desktop table view */}
      <div className="hidden md:block overflow-x-auto border border-[var(--ga-hairline)] bg-surface rounded-[2px]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--ga-hairline)] bg-paper font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
              <th className="py-3 px-4 font-medium">Pull Request</th>
              <th className="py-3 px-4 font-medium">Author</th>
              <th className="py-3 px-4 font-medium">Diff</th>
              <th className="py-3 px-4 font-medium">State</th>
              <th className="py-3 px-4 font-medium">AI Analysis</th>
              <th className="py-3 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--ga-hairline)] text-sm">
            {pullRequests.map((pr) => (
              <tr key={pr.id} className="hover:bg-paper/70 transition-colors">
                <td className="py-3.5 px-4">
                  <Link
                    to={`/app/repos/${pr.repositoryId}/pulls/${pr.githubPrNumber}`}
                    className="font-medium text-ink hover:text-primary-700 transition-colors flex items-start gap-2"
                  >
                    <GitPullRequest className="h-4 w-4 text-quiet mt-0.5 shrink-0" />
                    <span>
                      <span className="font-mono text-xs text-quiet mr-1.5">
                        #{pr.githubPrNumber}
                      </span>
                      {pr.title}
                    </span>
                  </Link>
                  <p className="font-mono text-[11px] text-quiet mt-0.5 pl-6">
                    {pr.repositoryFullName} · {pr.headBranch} → {pr.baseBranch}
                  </p>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-body">@{pr.author}</td>
                <td className="py-3.5 px-4 font-mono text-xs whitespace-nowrap">
                  <span className="text-primary-700">+{pr.additions}</span>{' '}
                  <span className="text-danger-700">-{pr.deletions}</span>
                </td>
                <td className="py-3.5 px-4">
                  <Badge variant={stateBadgeVariant[pr.state]}>{pr.state}</Badge>
                </td>
                <td className="py-3.5 px-4">
                  <div className="flex flex-col gap-1">
                    <StatusIndicator status={pr.analysisStatus} />
                    {pr.latestRiskLevel && pr.analysisStatus === 'completed' && (
                      <Badge variant={pr.latestRiskLevel} className="w-fit">
                        risk: {pr.latestRiskLevel}
                      </Badge>
                    )}
                  </div>
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-2">
                    {pr.analysisStatus !== 'analyzing' && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onAnalyze(pr.id)}
                        leftIcon={<Play className="h-3 w-3" />}
                      >
                        {pr.analysisStatus === 'completed' ? 'Re-run' : 'Analyze'}
                      </Button>
                    )}
                    <Link
                      to={`/app/repos/${pr.repositoryId}/pulls/${pr.githubPrNumber}`}
                      className="inline-flex items-center h-8 px-3 bg-ink text-surface text-xs font-medium rounded-[2px] hover:bg-body"
                    >
                      Inspect
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards view */}
      <div className="md:hidden space-y-3">
        {pullRequests.map((pr) => (
          <Card key={pr.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <Link
                to={`/app/repos/${pr.repositoryId}/pulls/${pr.githubPrNumber}`}
                className="font-medium text-sm text-ink hover:text-primary-700"
              >
                <span className="font-mono text-xs text-quiet mr-1">#{pr.githubPrNumber}</span>
                {pr.title}
              </Link>
              <Badge variant={stateBadgeVariant[pr.state]}>{pr.state}</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-quiet">
              <span>@{pr.author}</span>
              <span>·</span>
              <span className="text-primary-700">+{pr.additions}</span>
              <span className="text-danger-700">-{pr.deletions}</span>
              <span>·</span>
              <span>{formatRelativeTime(pr.updatedAt)}</span>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--ga-hairline)]">
              <StatusIndicator status={pr.analysisStatus} />
              <div className="flex items-center gap-2">
                {pr.analysisStatus !== 'analyzing' && (
                  <Button variant="outline" size="sm" onClick={() => onAnalyze(pr.id)}>
                    {pr.analysisStatus === 'completed' ? 'Re-run' : 'Analyze'}
                  </Button>
                )}
                <Link
                  to={`/app/repos/${pr.repositoryId}/pulls/${pr.githubPrNumber}`}
                  className="inline-flex items-center h-8 px-3 bg-ink text-surface text-xs font-medium rounded-[2px]"
                >
                  View
                </Link>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
};
