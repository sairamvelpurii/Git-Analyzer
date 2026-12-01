import React, { useState } from 'react';
import { SendHorizontal } from 'lucide-react';
import { Button, TextArea } from '@/components/ui';

export interface ChatComposerProps {
  repositoryName: string;
  disabled?: boolean;
  isLoading?: boolean;
  onSend: (question: string) => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  repositoryName,
  disabled = false,
  isLoading = false,
  onSend,
}) => {
  const [text, setText] = useState('');

  const handleSubmit = (e?: React.FormEvent): void => {
    e?.preventDefault();
    if (!text.trim() || disabled) return;
    onSend(text.trim());
    setText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-3 sm:p-4 bg-surface border border-ink rounded-[2px] space-y-2.5"
    >
      <TextArea
        rows={2}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={
          disabled
            ? 'Finish indexing this repository before asking codebase questions...'
            : `Ask a question about ${repositoryName} (e.g., "Where is authentication implemented?")`
        }
        aria-label="Ask a question about the repository"
        className="border-0 px-1 py-1 focus:border-0"
      />

      <div className="flex items-center justify-between gap-3 pt-1 border-t border-[var(--ga-hairline)]">
        <span className="font-mono text-[11px] text-quiet">
          Enter to send · Shift+Enter for new line
        </span>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          isLoading={isLoading}
          disabled={disabled || isLoading || !text.trim()}
          rightIcon={<SendHorizontal className="h-3.5 w-3.5" />}
        >
          {isLoading ? 'Thinking...' : 'Ask Codebase'}
        </Button>
      </div>
    </form>
  );
};
