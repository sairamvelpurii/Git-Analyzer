import React from 'react';
import { Bot, User as UserIcon } from 'lucide-react';
import type { Message } from '@/types';
import { Card } from '@/components/ui';
import { CitationList } from './CitationList';
import { cn, formatRelativeTime } from '@/utils/cn';

export interface ChatBubbleProps {
  message: Message;
  repositoryId: string;
}

/**
 * Formats inline backtick segments (`symbolName`, `file/path`) in monospace pills
 * without needing a heavy Markdown runtime dependency.
 */
function renderFormattedParagraphs(text: string): React.ReactNode {
  return text.split('\n\n').map((paragraph, pIdx) => {
    const tokens = paragraph.split(/(`[^`]+`)/g);
    return (
      <p key={pIdx} className="leading-relaxed">
        {tokens.map((tok, tIdx) =>
          tok.startsWith('`') && tok.endsWith('`') ? (
            <code
              key={tIdx}
              className="px-1.5 py-0.5 mx-0.5 bg-stone border border-[var(--ga-hairline)] font-mono text-[12px] text-ink rounded-[2px]"
            >
              {tok.slice(1, -1)}
            </code>
          ) : (
            <React.Fragment key={tIdx}>{tok}</React.Fragment>
          ),
        )}
      </p>
    );
  });
}

export const ChatBubble: React.FC<ChatBubbleProps> = ({
  message,
  repositoryId,
}) => {
  const isUser = message.role === 'user';

  return (
    <div className={cn('flex w-full', isUser ? 'justify-end' : 'justify-start')}>
      <Card
        variant={isUser ? 'paper' : 'default'}
        padding="md"
        className={cn(
          'w-full space-y-3',
          isUser ? 'max-w-2xl border-[var(--ga-border)]' : 'max-w-3xl',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'inline-flex h-6 w-6 items-center justify-center rounded-[2px] text-surface',
                isUser ? 'bg-ink' : 'bg-primary-600',
              )}
            >
              {isUser ? (
                <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </span>
            <span className="font-mono text-xs font-medium uppercase tracking-[0.05em] text-ink">
              {isUser ? 'Developer' : 'Git-Analyzer RAG'}
            </span>
          </div>

          <span className="font-mono text-[11px] text-quiet">
            {formatRelativeTime(message.createdAt)}
          </span>
        </div>

        <div className="text-sm text-ink space-y-2.5">
          {renderFormattedParagraphs(message.content)}
        </div>

        {!isUser && (
          <CitationList citations={message.citations} repositoryId={repositoryId} />
        )}

        {!isUser && message.metadata?.model && (
          <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[11px] text-quiet">
            <span>model: {message.metadata.model}</span>
            {typeof message.metadata.latencyMs === 'number' && (
              <span>latency: {message.metadata.latencyMs}ms</span>
            )}
            {message.metadata.agentTrace && message.metadata.agentTrace.length > 0 && (
              <span>pipeline: {message.metadata.agentTrace.join(' → ')}</span>
            )}
          </div>
        )}
      </Card>
    </div>
  );
};
