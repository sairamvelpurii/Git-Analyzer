import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, ExternalLink, GitBranch, Play, Send, ShieldCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  EmptyState,
  ErrorState,
  ProgressBar,
  Select,
  StatusIndicator,
} from '@/components/ui';
import { PRChangedFilesPanel } from '@/components/features/pulls/PRChangedFilesPanel';
import { PRFindingCard } from '@/components/features/pulls/PRFindingCard';
import { PRSummaryBanner } from '@/components/features/pulls/PRSummaryBanner';
import { usePullRequestDetail, usePullRequests } from '@/hooks/useWorkspace';
import { prService } from '@/services/prService';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';

export const PRAnalysisPage: React.FC = () => {
  const { repoId, prNumber } = useParams<{ repoId: string; prNumber: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const { data: pullRequests = [] } = usePullRequests(repoId);
  const summaryPr = pullRequests.find(
    (p) => p.repositoryId === repoId && String(p.githubPrNumber) === prNumber,
  );
  const { pullRequest: detailedPr, reviews } = usePullRequestDetail(summaryPr?.id);

  const demoTriggerPrAnalysis = useWorkspaceStore((s) => s.triggerPrAnalysis);
  const demoPublishReview = useWorkspaceStore((s) => s.publishDemoReview);

  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [isPublishing, setIsPublishing] = useState(false);

  const pr = detailedPr ?? summaryPr;
  const review = reviews[0];

  const filteredFindings = useMemo(() => {
    if (!review) return [];
    return review.findings.filter((f) => {
      const matchesFile = !selectedFile || f.file === selectedFile;
      const matchesSeverity = severityFilter === 'all' || f.severity === severityFilter;
      return matchesFile && matchesSeverity;
    });
  }, [review, selectedFile, severityFilter]);

  if (!pr) {
    return (
      <ErrorState
        variant="fullPage"
        title="Pull request not found"
        errorCode="NOT_FOUND"
        message="Unable to locate this pull request in the current repository."
        onRetry={() => navigate('/app/pulls')}
      />
    );
  }

  const handleAnalyze = async (): Promise<void> => {
    if (isDemoMode) {
      demoTriggerPrAnalysis(pr.id);
      return;
    }

    try {
      await prService.triggerAnalyze(pr.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pull-requests'] }),
        queryClient.invalidateQueries({
          queryKey: ['pull-request-detail', pr.id],
        }),
      ]);
      addToast({
        variant: 'info',
        title: 'AI PR review queued',
        description: 'Inspecting modified hunks and repository context.',
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Could not start analysis',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  const handlePublishReview = async (): Promise<void> => {
    if (!review) return;
    if (isDemoMode) {
      demoPublishReview(pr.id);
      addToast({
        variant: 'success',
        title: 'Review posted to GitHub (Demo)',
        description: `Published AI summary and ${review.stats.total} findings to PR #${pr.githubPrNumber}.`,
      });
      return;
    }

    setIsPublishing(true);
    try {
      await prService.publishReview(pr.id, review.id);
      await queryClient.invalidateQueries({
        queryKey: ['pull-request-detail', pr.id],
      });
      addToast({
        variant: 'success',
        title: 'Review posted on GitHub',
        description: `Published AI summary to PR #${pr.githubPrNumber}.`,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to post review on GitHub',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleExportMarkdown = (): void => {
    if (!review) return;
    const lines = [
      `# PR #${pr.githubPrNumber}: ${pr.title}`,
      '',
      `**Overall Risk:** ${review.overallRisk.toUpperCase()} | **Model:** ${review.model}`,
      '',
      '## Summary',
      review.summary,
      '',
      '## Findings',
      ...review.findings.map(
        (f) =>
          `- **[${f.severity.toUpperCase()}] (${f.category}) \`${f.file}:${f.line}\` — ${f.title}**\n  ${f.description}${
            f.suggestion ? `\n  > Suggestion: ${f.suggestion}` : ''
          }`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pr-${pr.githubPrNumber}-review.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const selectedPatchFile = pr.files?.find(
    (f) => f.filename === (selectedFile ?? pr.files?.[0]?.filename),
  );

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-sm px-2 py-0.5 bg-ink text-surface rounded-[2px]">
                #{pr.githubPrNumber}
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                {pr.title}
              </h1>
              <Badge variant={pr.state === 'open' ? 'success' : 'info'}>
                {pr.state}
              </Badge>
              <StatusIndicator status={pr.analysisStatus} />
            </div>

            <p className="text-sm text-body max-w-3xl">{pr.description}</p>

            <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-quiet">
              <span>@{pr.author}</span>
              <span className="inline-flex items-center gap-1">
                <GitBranch className="h-3.5 w-3.5" />
                {pr.headBranch} → {pr.baseBranch}
              </span>
              <span>
                <span className="text-primary-700">+{pr.additions}</span> /{' '}
                <span className="text-danger-700">-{pr.deletions}</span> ({pr.changedFiles} files)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="primary"
              size="sm"
              isLoading={pr.analysisStatus === 'analyzing'}
              onClick={() => void handleAnalyze()}
              leftIcon={<Play className="h-3.5 w-3.5" />}
            >
              {review ? 'Re-run Analysis' : 'Analyze PR'}
            </Button>

            {review && (
              review.publishedToGitHub ? (
                <a
                  href={review.githubReviewUrl || pr.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 px-3 border border-primary-600 bg-primary-50 text-xs font-medium text-primary-700 rounded-[2px] hover:bg-primary-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Posted on GitHub</span>
                </a>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={isPublishing}
                  onClick={() => void handlePublishReview()}
                  leftIcon={<Send className="h-3.5 w-3.5" />}
                >
                  Post Review to GitHub
                </Button>
              )
            )}

            {review && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportMarkdown}
                leftIcon={<Download className="h-3.5 w-3.5" />}
              >
                Export .md
              </Button>
            )}

            <a
              href={pr.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 border border-[var(--ga-border)] bg-surface text-xs font-medium text-ink hover:border-ink rounded-[2px]"
            >
              <span>View on GitHub</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </Card>

      {pr.analysisStatus === 'analyzing' && (
        <Card variant="paper">
          <ProgressBar
            variant="indeterminate"
            label="Reviewing pull request diff against indexed codebase context"
            sublabel="Checking modified functions, security checks, and edge cases..."
          />
        </Card>
      )}

      {review && <PRSummaryBanner review={review} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-mono text-xs uppercase tracking-[0.06em] font-semibold text-ink">
              Review Findings ({filteredFindings.length})
            </h2>
            <div className="w-full sm:w-48">
              <Select
                aria-label="Filter findings by severity"
                value={severityFilter}
                onChange={(e) => setSeverityFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Severities' },
                  { value: 'critical', label: 'Critical' },
                  { value: 'high', label: 'High' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'low', label: 'Low' },
                ]}
              />
            </div>
          </div>

          {!review ? (
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" />}
              title="No AI analysis run yet"
              description="Run an AI PR review to check the changed lines for bugs, edge cases, and security risks."
              primaryAction={{
                label: 'Run AI PR Analysis',
                onClick: () => void handleAnalyze(),
              }}
            />
          ) : filteredFindings.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" />}
              title="No matching findings"
              description="Adjust your severity or changed-file filter to view other review notes."
              primaryAction={{
                label: 'Clear Filters',
                onClick: () => {
                  setSelectedFile(null);
                  setSeverityFilter('all');
                },
              }}
            />
          ) : (
            <div className="space-y-4">
              {filteredFindings.map((finding) => (
                <PRFindingCard
                  key={finding.id}
                  finding={finding}
                  repositoryId={pr.repositoryId}
                />
              ))}
            </div>
          )}

          {selectedPatchFile?.patch && (
            <div className="pt-2 space-y-2">
              <h3 className="font-mono text-xs uppercase tracking-[0.06em] text-quiet">
                Diff Preview · {selectedPatchFile.filename}
              </h3>
              <CodeBlock
                variant="diff"
                filePath={selectedPatchFile.filename}
                language="diff"
                code={selectedPatchFile.patch}
                showLineNumbers={false}
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          {pr.files && pr.files.length > 0 && (
            <PRChangedFilesPanel
              files={pr.files}
              selectedFile={selectedFile}
              onSelectFile={setSelectedFile}
            />
          )}
        </div>
      </div>
    </div>
  );
};
