import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileWarning } from 'lucide-react';
import type { ReviewFinding } from '@/types';
import { Badge, Card, CodeBlock } from '@/components/ui';

export interface PRFindingCardProps {
  finding: ReviewFinding;
  repositoryId: string;
}

export const PRFindingCard: React.FC<PRFindingCardProps> = ({
  finding,
  repositoryId,
}) => {
  const lineRange = finding.endLine && finding.endLine !== finding.line
    ? `${finding.line}–${finding.endLine}`
    : `${finding.line}`;

  return (
    <Card variant="default" className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={finding.severity}>{finding.severity}</Badge>
            <Badge variant="neutral">{finding.category}</Badge>
            <span className="font-mono text-[11px] text-quiet">
              confidence {Math.round(finding.confidence * 100)}%
            </span>
          </div>

          <h4 className="text-base font-semibold text-ink flex items-start gap-2">
            <FileWarning className="h-4 w-4 text-ink mt-1 shrink-0" aria-hidden="true" />
            <span>{finding.title}</span>
          </h4>
        </div>

        <Link
          to={`/app/repos/${repositoryId}/files?path=${encodeURIComponent(finding.file)}&start=${finding.line}&end=${finding.endLine ?? finding.line}`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-stone border border-[var(--ga-border)] font-mono text-xs text-ink hover:border-ink rounded-[2px] transition-colors shrink-0"
        >
          <span>
            {finding.file}:{lineRange}
          </span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      <p className="text-sm text-body leading-relaxed">{finding.description}</p>

      {finding.suggestion && (
        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-primary-700 font-medium">
            Suggested Fix
          </p>
          <CodeBlock
            code={finding.suggestion}
            filePath={`suggestion · ${finding.file}`}
            showLineNumbers={false}
          />
        </div>
      )}
    </Card>
  );
};
