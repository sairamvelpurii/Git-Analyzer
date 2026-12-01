import React from 'react';
import type { IndexingJob } from '@/types';
import { Card, ProgressBar, StatusIndicator } from '@/components/ui';

export interface IndexingProgressCardProps {
  job: IndexingJob;
}

const stageLabels: Record<IndexingJob['stage'], string> = {
  queued: 'Waiting to start repository scan',
  fetching_files: 'Downloading supported source files from GitHub',
  chunking_and_embedding: 'Chunking functions and storing vector embeddings',
  completed: 'Indexing complete — ready for questions',
  failed: 'Indexing stopped due to an error',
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
            {job.repositoryFullName || job.repositoryId}
          </span>
          {job.commitSha && (
            <span className="font-mono text-[11px] text-quiet">
              @{job.commitSha.slice(0, 7)}
            </span>
          )}
        </div>
        <StatusIndicator status={job.status} />
      </div>

      <ProgressBar
        value={job.progressPercent ?? 10}
        status={barStatus}
        label={stageLabels[job.stage]}
        sublabel={`${job.progress.processedFiles} / ${job.progress.totalFiles} files · ${job.progress.totalChunks} code chunks`}
      />

      {job.error && <p className="font-mono text-xs text-danger-700">{job.error}</p>}
    </Card>
  );
};
