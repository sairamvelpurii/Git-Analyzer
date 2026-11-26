import React from 'react';
import type { IndexingJob } from '@/types';
import { Card, ProgressBar, StatusIndicator } from '@/components/ui';

export interface IndexingProgressCardProps {
  job: IndexingJob;
}

const stageLabels: Record<IndexingJob['stage'], string> = {
  queued: 'Waiting in background queue to start scanning',
  fetching_files: 'Downloading source files from GitHub',
  chunking_and_embedding: 'Reading functions and saving searchable code blocks',
  completed: 'Scan complete — ready for questions',
  failed: 'Scan stopped due to an error',
};

export const IndexingProgressCard: React.FC<IndexingProgressCardProps> = ({ job }) => {
  const barStatus =
    job.status === 'failed'
      ? 'error'
      : job.status === 'completed'
        ? 'completed'
        : 'active';

  return (
    <Card variant="paper" padding="sm" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-mono text-xs font-semibold text-ink truncate">
            {job.repositoryFullName}
          </span>
          <span className="font-mono text-[11px] text-quiet">
            @{job.commitSha.slice(0, 7)}
          </span>
        </div>
        <StatusIndicator status={job.status} />
      </div>

      <ProgressBar
        value={job.progressPercent}
        status={barStatus}
        label={stageLabels[job.stage]}
        sublabel={`${job.progress.processedFiles} / ${job.progress.totalFiles} files · ${job.progress.totalChunks} chunks in code_embeddings`}
      />

      {job.error && (
        <p className="font-mono text-xs text-danger-700">{job.error}</p>
      )}
    </Card>
  );
};
