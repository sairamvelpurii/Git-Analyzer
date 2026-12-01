import React, { useState } from 'react';
import { FileCode2, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import type { Citation } from '@/types';
import { Badge, CodeBlock } from '@/components/ui';

export interface CitationListProps {
  citations: Citation[];
  repositoryFullName?: string;
  defaultBranch?: string;
}

export const CitationList: React.FC<CitationListProps> = ({
  citations,
  repositoryFullName,
  defaultBranch = 'main',
}) => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  if (!citations || citations.length === 0) return null;

  return (
    <div className="pt-2 space-y-2">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-quiet">
          Retrieved Code Sources ({citations.length})
        </span>
      </div>

      <div className="space-y-2">
        {citations.map((c, idx) => {
          const isOpen = expandedIndex === idx;
          const githubLink =
            c.githubUrl ||
            (repositoryFullName
              ? `https://github.com/${repositoryFullName}/blob/${encodeURIComponent(
                  defaultBranch,
                )}/${c.filePath}#L${c.startLine}-L${c.endLine}`
              : null);

          return (
            <div
              key={`${c.filePath}:${c.startLine}-${c.endLine}:${idx}`}
              className="border border-[var(--ga-hairline)] bg-paper rounded-[2px] overflow-hidden"
            >
              <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedIndex(isOpen ? null : idx)}
                  className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer group"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-primary-600 shrink-0" />
                  <span className="font-mono text-xs text-ink font-medium truncate group-hover:text-primary-700">
                    {c.filePath}
                  </span>
                  <span className="font-mono text-[11px] text-primary-700 shrink-0">
                    #L{c.startLine}-L{c.endLine}
                  </span>
                  {c.symbolName && (
                    <Badge variant="neutral" className="hidden sm:inline-flex">
                      {c.symbolName}
                    </Badge>
                  )}
                  {isOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 text-quiet ml-1 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-quiet ml-1 shrink-0" />
                  )}
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {typeof c.score === 'number' && (
                    <span className="font-mono text-[11px] text-quiet">
                      {Math.round(c.score * 100)}% match
                    </span>
                  )}
                  {githubLink && (
                    <a
                      href={githubLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-primary-700 hover:text-primary-900 underline underline-offset-2"
                    >
                      GitHub
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              {isOpen && c.snippet && (
                <div className="border-t border-[var(--ga-hairline)] bg-surface">
                  <CodeBlock
                    code={c.snippet}
                    language={c.language || undefined}
                    startLineOffset={c.startLine}
                    filePath={c.filePath}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
