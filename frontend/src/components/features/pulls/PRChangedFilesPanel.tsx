import React from 'react';
import { FileDiff } from 'lucide-react';
import type { PullRequestFile } from '@/types';
import { Card } from '@/components/ui';
import { cn } from '@/utils/cn';

export interface PRChangedFilesPanelProps {
  files: PullRequestFile[];
  selectedFile: string | null;
  onSelectFile: (filename: string | null) => void;
}

export const PRChangedFilesPanel: React.FC<PRChangedFilesPanelProps> = ({
  files,
  selectedFile,
  onSelectFile,
}) => {
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--ga-hairline)] bg-paper flex items-center justify-between gap-2">
        <span className="font-mono text-xs uppercase tracking-[0.06em] font-medium text-ink">
          Changed Files ({files.length})
        </span>
        {selectedFile && (
          <button
            type="button"
            onClick={() => onSelectFile(null)}
            className="font-mono text-[11px] text-primary-700 hover:underline cursor-pointer"
          >
            Show all
          </button>
        )}
      </div>

      <div className="divide-y divide-[var(--ga-hairline)]">
        {files.map((file) => {
          const isSelected = selectedFile === file.filename;
          return (
            <button
              key={file.filename}
              type="button"
              onClick={() => onSelectFile(isSelected ? null : file.filename)}
              className={cn(
                'w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer',
                isSelected ? 'bg-primary-50/70' : 'hover:bg-stone/70',
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <FileDiff className="h-3.5 w-3.5 text-quiet shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs text-ink truncate">
                  {file.filename}
                </span>
              </div>

              <span className="font-mono text-[11px] shrink-0 space-x-1.5">
                <span className="text-primary-700">+{file.additions}</span>
                <span className="text-danger-700">-{file.deletions}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
};
