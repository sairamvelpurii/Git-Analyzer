import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquareCode, Sparkles, RefreshCw } from 'lucide-react';
import { Alert, Button, EmptyState, Select, Skeleton, StatusIndicator } from '@/components/ui';
import { ChatBubble } from '@/components/features/chat/ChatBubble';
import { ChatComposer } from '@/components/features/chat/ChatComposer';
import { ConversationSidebar } from '@/components/features/chat/ConversationSidebar';
import { useConversations, useMessages, useRepositories } from '@/hooks/useWorkspace';
import { ApiClientError } from '@/services/apiClient';
import { chatService } from '@/services/chatService';
import { useUiStore } from '@/stores/uiStore';
import type { Citation, Message } from '@/types';

const SUGGESTED_QUESTIONS = [
  'What is this project about and what technologies does it use?',
  'Explain the overall folder and architecture structure.',
  'Where are the main API routes or entry points defined?',
  'How does this project connect to a database or handle state?',
];

export const ChatPage: React.FC = () => {
  const { repoId } = useParams<{ repoId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const addToast = useUiStore((s) => s.addToast);

  const { repositories, triggerIndexing, isLoading: reposLoading } = useRepositories();
  const selectedRepoId = repoId || repositories[0]?.id || '';
  const selectedRepo = repositories.find((r) => r.id === selectedRepoId) ?? null;

  const { conversations, refetch: refetchConversations } = useConversations(
    selectedRepoId || undefined,
  );

  const urlConvId = searchParams.get('conversationId');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(urlConvId);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingCitations, setStreamingCitations] = useState<Citation[]>([]);
  const [pendingUserMsg, setPendingUserMsg] = useState<Message | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    if (urlConvId) {
      setActiveConversationId(urlConvId);
    }
  }, [urlConvId]);

  useEffect(() => {
    if (!activeConversationId && conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
    } else if (
      activeConversationId &&
      conversations.length > 0 &&
      !conversations.some((c) => c.id === activeConversationId)
    ) {
      setActiveConversationId(conversations[0].id);
    } else if (conversations.length === 0) {
      setActiveConversationId(null);
    }
  }, [conversations, activeConversationId]);

  const { messages, isLoading: messagesLoading, refetch: refetchMessages } =
    useMessages(activeConversationId);

  const selectConversation = (id: string | null): void => {
    setActiveConversationId(id);
    setChatError(null);
    if (id) {
      searchParams.set('conversationId', id);
      setSearchParams(searchParams, { replace: true });
    } else {
      searchParams.delete('conversationId');
      setSearchParams(searchParams, { replace: true });
    }
  };

  const handleNewChat = async (): Promise<void> => {
    if (!selectedRepo || selectedRepo.indexingStatus !== 'completed') return;
    setChatError(null);
    try {
      const created = await chatService.createConversation(selectedRepo.id);
      await refetchConversations();
      selectConversation(created.id);
    } catch (err) {
      setChatError(
        err instanceof ApiClientError ? err.message : 'Unable to start a new chat.',
      );
    }
  };

  const handleDeleteConversation = async (id: string): Promise<void> => {
    try {
      await chatService.deleteConversation(id);
      if (activeConversationId === id) {
        selectConversation(null);
      }
      await refetchConversations();
      addToast({
        title: 'Conversation deleted',
        description: 'Thread removed from chat history.',
        variant: 'info',
      });
    } catch (err) {
      addToast({
        title: 'Delete failed',
        description:
          err instanceof ApiClientError ? err.message : 'Could not delete conversation.',
        variant: 'error',
      });
    }
  };

  const handleSendQuestion = async (question: string): Promise<void> => {
    if (!selectedRepo || selectedRepo.indexingStatus !== 'completed' || isGenerating) {
      return;
    }

    setChatError(null);
    setIsGenerating(true);
    setStreamingContent('');
    setStreamingCitations([]);

    let targetConversationId = activeConversationId;

    try {
      if (!targetConversationId) {
        const created = await chatService.createConversation(selectedRepo.id);
        targetConversationId = created.id;
        selectConversation(created.id);
      }

      setPendingUserMsg({
        id: `pending-user-${Date.now()}`,
        conversationId: targetConversationId,
        role: 'user',
        content: question,
        citations: [],
        createdAt: new Date().toISOString(),
      });

      let receivedDone = false;
      try {
        await chatService.streamMessage(targetConversationId, question, {
          onCitations: (cits) => setStreamingCitations(cits),
          onChunk: (delta) => setStreamingContent((prev) => prev + delta),
          onDone: () => {
            receivedDone = true;
          },
        });
      } catch (streamErr) {
        if (!receivedDone) {
          await chatService.sendMessage(targetConversationId, question);
        } else {
          throw streamErr;
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['conversation-messages', targetConversationId],
        }),
        refetchMessages(),
        refetchConversations(),
      ]);
    } catch (err) {
      setChatError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to generate answer. Check your LLM provider configuration and try again.',
      );
    } finally {
      setPendingUserMsg(null);
      setStreamingContent('');
      setStreamingCitations([]);
      setIsGenerating(false);
    }
  };

  if (reposLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  }

  if (repositories.length === 0) {
    return (
      <EmptyState
        icon={<MessageSquareCode className="h-5 w-5" />}
        title="No repositories connected yet"
        description="Add and index a public GitHub repository before chatting with its codebase."
        primaryAction={{ label: 'Add Public Repository', onClick: () => navigate('/app/repos') }}
      />
    );
  }

  const isIndexed = selectedRepo?.indexingStatus === 'completed';
  const displayedMessages = pendingUserMsg ? [...messages, pendingUserMsg] : messages;

  return (
    <div className="space-y-4">
      {/* Top Repository Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--ga-hairline)]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-full sm:w-72">
            <Select
              aria-label="Select repository"
              value={selectedRepoId}
              onChange={(e) => {
                setActiveConversationId(null);
                navigate(`/app/repos/${e.target.value}/chat`);
              }}
              options={repositories.map((r) => ({
                value: r.id,
                label: r.fullName,
              }))}
            />
          </div>
          {selectedRepo && <StatusIndicator status={selectedRepo.indexingStatus} />}
        </div>

        {selectedRepo && !isIndexed && (
          <Button
            variant="outline"
            size="sm"
            isLoading={
              selectedRepo.indexingStatus === 'queued' ||
              selectedRepo.indexingStatus === 'indexing'
            }
            onClick={() => triggerIndexing(selectedRepo.id)}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Index Repository Now
          </Button>
        )}
      </div>

      {!isIndexed && selectedRepo && (
        <Alert variant="warning" title="Repository must be indexed first">
          {selectedRepo.fullName} currently has status "{selectedRepo.indexingStatus}". Click "Index
          Repository Now" and wait for completion before asking questions.
        </Alert>
      )}

      {chatError && (
        <Alert variant="error" title="AI Chat Error">
          {chatError}
        </Alert>
      )}

      {/* Main Two-Pane Chat Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[560px]">
        <div className="lg:col-span-3 h-[280px] lg:h-[620px]">
          <ConversationSidebar
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelect={(id) => selectConversation(id)}
            onNewChat={handleNewChat}
            onDelete={handleDeleteConversation}
          />
        </div>

        <div className="lg:col-span-9 flex flex-col justify-between bg-surface border border-[var(--ga-hairline)] rounded-[2px] p-4 space-y-4 min-h-[620px]">
          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {messagesLoading && activeConversationId ? (
              <div className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : displayedMessages.length === 0 && !isGenerating ? (
              <div className="py-10 px-4 text-center max-w-xl mx-auto space-y-5">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-[2px] bg-stone border border-[var(--ga-hairline)] text-primary-700">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold text-ink">
                    Ask anything about {selectedRepo?.fullName}
                  </h2>
                  <p className="text-sm text-muted">
                    GitAnalyzer retrieves relevant functions, classes, and routes via vector search and
                    answers with direct file &amp; line citations.
                  </p>
                </div>

                {isIndexed && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSendQuestion(q)}
                        className="p-3 text-xs text-ink bg-paper border border-[var(--ga-hairline)] hover:border-ink rounded-[2px] transition-colors cursor-pointer"
                      >
                        “{q}”
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                {displayedMessages.map((msg) => (
                  <ChatBubble
                    key={msg.id}
                    message={msg}
                    repositoryId={selectedRepo?.id || ''}
                  />
                ))}

                {isGenerating && (
                  <ChatBubble
                    message={{
                      id: 'streaming-assistant',
                      conversationId: activeConversationId || 'pending',
                      role: 'assistant',
                      content: streamingContent || 'Searching indexed code chunks and drafting explanation...',
                      citations: streamingCitations,
                      createdAt: new Date().toISOString(),
                    }}
                    repositoryId={selectedRepo?.id || ''}
                  />
                )}
              </>
            )}
          </div>

          <ChatComposer
            repositoryName={selectedRepo?.fullName || 'this repository'}
            disabled={!isIndexed}
            isLoading={isGenerating}
            onSend={handleSendQuestion}
          />
        </div>
      </div>
    </div>
  );
};
