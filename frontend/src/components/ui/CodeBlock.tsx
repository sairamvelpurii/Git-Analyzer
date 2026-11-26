import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface CodeBlockProps {
  code: string;
  language?: string;
  filePath?: string;
  showLineNumbers?: boolean;
  startLineOffset?: number;
  highlightRange?: { start: number; end: number };
  variant?: 'snippet' | 'fileViewer' | 'diff';
  maxHeight?: string;
  className?: string;
}

/**
 * CodeBlock Primitive
 *
 * High-contrast dark developer surface (`#111110` carbon plate) supporting:
 * - Line numbers with tabular numerals
 * - Highlighted RAG citation line ranges (scrolls smoothly into view)
 * - Git diff `+` / `-` / `@@` line styling
 * - One-click copy to clipboard
 */
export const CodeBlock: React.FC<CodeBlockProps> = ({
  code,
  language = 'text',
  filePath,
  showLineNumbers = true,
  startLineOffset = 1,
  highlightRange,
  variant = 'snippet',
  maxHeight,
  className,
}) => {
  const [copied, setCopied] = useState(false);
  const firstHighlightedRef = useRef<HTMLDivElement | null>(null);

  // Scroll the first cited line into view when opening a file in File Explorer
  useEffect(() => {
    if (
      variant === 'fileViewer' &&
      highlightRange &&
      firstHighlightedRef.current &&
      typeof firstHighlightedRef.current.scrollIntoView === 'function'
    ) {
      firstHighlightedRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [variant, highlightRange?.start, highlightRange?.end, filePath]);

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in insecure contexts
    }
  };

  const lines = code.split('\n');

  return (
    <div
      className={cn(
        'w-full overflow-hidden rounded-[2px] border border-ink bg-[#141413] text-[#F3F2EE]',
        className,
      )}
    >
      {/* Top chrome bar displaying file path / language and copy control */}
      <div className="flex items-center justify-between gap-3 px-3.5 py-2 border-b border-white/15 bg-[#1B1B19]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-block h-2 w-2 bg-primary-500 shrink-0" aria-hidden="true" />
          <span className="font-mono text-xs text-white/90 truncate">
            {filePath ?? language}
          </span>
          {filePath && (
            <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-wider text-white/45">
              {language}
            </span>
          )}
          {highlightRange && (
            <span className="font-mono text-[11px] px-1.5 py-0.5 bg-primary-600/25 text-primary-200 border border-primary-500/40 rounded-[2px]">
              L{highlightRange.start}–{highlightRange.end}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code snippet"
          className="inline-flex items-center gap-1.5 px-2 py-1 font-mono text-[11px] text-white/75 hover:text-white border border-white/15 hover:border-white/40 rounded-[2px] transition-colors cursor-pointer shrink-0"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-primary-200" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Scrollable code viewport */}
      <div
        className={cn(
          'overflow-x-auto overflow-y-auto py-3 text-[13px] leading-[1.6] font-mono',
          variant === 'fileViewer' && !maxHeight && 'max-h-[620px]',
        )}
        style={maxHeight ? { maxHeight } : undefined}
      >
        <div className="min-w-max">
          {lines.map((line, index) => {
            const lineNumber = startLineOffset + index;
            const isHighlighted =
              highlightRange !== undefined &&
              lineNumber >= highlightRange.start &&
              lineNumber <= highlightRange.end;
            const isFirstHighlighted =
              highlightRange !== undefined && lineNumber === highlightRange.start;

            // Diff line coloration when rendering PR patches
            const isAdded = variant === 'diff' && line.startsWith('+') && !line.startsWith('+++');
            const isRemoved = variant === 'diff' && line.startsWith('-') && !line.startsWith('---');
            const isHunkHeader = variant === 'diff' && line.startsWith('@@');

            return (
              <div
                key={`${lineNumber}-${index}`}
                ref={isFirstHighlighted ? firstHighlightedRef : undefined}
                className={cn(
                  'flex px-3.5 transition-colors',
                  isHighlighted &&
                    'bg-primary-600/20 border-l-[3px] border-primary-500 pl-[11px]',
                  isAdded && 'bg-emerald-950/60 text-emerald-200',
                  isRemoved && 'bg-red-950/60 text-red-200',
                  isHunkHeader && 'bg-white/5 text-sky-300',
                )}
              >
                {showLineNumbers && (
                  <span
                    className={cn(
                      'w-10 pr-4 text-right select-none shrink-0',
                      isHighlighted ? 'text-primary-200 font-medium' : 'text-white/35',
                    )}
                  >
                    {lineNumber}
                  </span>
                )}
                <span className="whitespace-pre">{line || ' '}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
