import React from 'react';
import { Plus, Trash2, MessageSquare } from 'lucide-react';
import type { Conversation } from '@/types';
import { Button } from '@/components/ui';
import { cn, formatRelativeTime } from '@/utils/cn';

export interface ConversationSidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
}

export const ConversationSidebar: React.FC<ConversationSidebarProps> = ({
  conversations,
  activeConversationId,
  onSelect,
  onNewChat,
  onDelete,
}) => {
  return (
    <div className="flex flex-col h-full bg-surface border border-[var(--ga-hairline)] rounded-[2px]">
      <div className="p-3 border-b border-[var(--ga-hairline)] flex items-center justify-between gap-2">
        <span className="font-mono text-xs uppercase tracking-[0.06em] font-medium text-ink">
          Threads ({conversations.length})
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={onNewChat}
          leftIcon={<Plus className="h-3.5 w-3.5" />}
        >
          New Chat
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--ga-hairline)]">
        {conversations.length === 0 ? (
          <div className="p-4 text-xs text-quiet text-center">
            No threads for this repository yet.
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={cn(
                  'group flex items-start justify-between gap-2 p-3 transition-colors',
                  isActive ? 'bg-primary-50/70' : 'hover:bg-stone/70',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <MessageSquare
                      className={cn(
                        'h-3.5 w-3.5 shrink-0',
                        isActive ? 'text-primary-700' : 'text-quiet',
                      )}
                    />
                    <span className="text-xs font-medium text-ink truncate">
                      {conv.title}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-quiet">
                    {conv.messageCount} msgs · {formatRelativeTime(conv.lastMessageAt)}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  aria-label={`Delete conversation ${conv.title}`}
                  className="p-1 text-quiet hover:text-danger-700 opacity-70 group-hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
