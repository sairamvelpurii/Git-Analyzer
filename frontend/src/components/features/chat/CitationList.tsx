import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileCode2, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import type { Citation } from '@/types';
import { CodeBlock } from '@/components/ui';

export interface CitationListProps {
  citations: Citation[];
  repositoryId: string;
}

/**
 * CitationList Component
 *
 * Displays verifiable source citations returned by the RAG pipeline.
 * Clicking a citation pill expands the exact retrieved code snippet inline,
 * or navigates directly to File Explorer highlighted at `startLine..endLine`.
 */
export const CitationList: React.FC<CitationListProps> = ({
  citations,
  repositoryId,
}) => {
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  if (citations.length === 0) return null;

  return (
    <div className="pt-3 border-t border-[var(--ga-hairline)] space-y-2.5">
      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
        Sources & Line References ({citations.length})
      </p>

      <div className="flex flex-wrap gap-2">
        {citations.map((citation, idx) => {
          const isOpen = expandedIdx === idx;
          return (
            <div key={`${citation.filePath}-${citation.startLine}-${idx}`} className="flex items-center">
              <button
                type="button"
                onClick={() => setExpandedIdx(isOpen ? null : idx)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-primary-50 border border-primary-200 text-primary-700 font-mono text-xs rounded-l-[2px] hover:bg-primary-200/40 transition-colors cursor-pointer"
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {citation.filePath}:{citation.startLine}–{citation.endLine}
                </span>
                {typeof citation.score === 'number' && (
                  <span className="text-[10px] opacity-75">
                    ({Math.round(citation.score * 100)}%)
                  </span>
                )}
                {isOpen ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>

              <Link
                to={`/app/repos/${repositoryId}/files?path=${encodeURIComponent(citation.filePath)}&start=${citation.startLine}&end=${citation.endLine}`}
                title="Open in File Explorer"
                aria-label={`Open ${citation.filePath} lines ${citation.startLine}-${citation.endLine} in File Explorer`}
                className="inline-flex items-center justify-center h-[26px] px-2 bg-surface border border-l-0 border-primary-200 text-primary-700 hover:bg-primary-600 hover:text-surface rounded-r-[2px] transition-colors"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          );
        })}
      </div>

      {expandedIdx !== null && citations[expandedIdx] && (
        <CodeBlock
          code={citations[expandedIdx].snippet}
          filePath={`${citations[expandedIdx].filePath}${citations[expandedIdx].symbolName ? ` · ${citations[expandedIdx].symbolName}` : ''}`}
          startLineOffset={citations[expandedIdx].startLine}
          highlightRange={{
            start: citations[expandedIdx].startLine,
            end: citations[expandedIdx].endLine,
          }}
        />
      )}
    </div>
  );
};
