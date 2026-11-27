import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Bot, Sparkles } from 'lucide-react';
import { Alert, Button, Card, EmptyState, Select } from '@/components/ui';
import { ChatBubble } from '@/components/features/chat/ChatBubble';
import { ChatComposer } from '@/components/features/chat/ChatComposer';
import { ConversationSidebar } from '@/components/features/chat/ConversationSidebar';
import {
  useConversationMessages,
  useConversations,
  useRepositories,
  useRepositoryBranches,
} from '@/hooks/useWorkspace';
import { chatService } from '@/services/chatService';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';
import { useWorkspaceStore } from '@/stores/workspaceStore';

const STARTER_PROMPTS = [
  'How are incoming GitHub webhooks verified before background jobs run?',
  'Where does authentication check user permissions across API routes?',
  'Where are background jobs queued and retried on failures?',
];

/**
 * AI Codebase Chat Page (`/app/chat` & `/app/repos/:repoId/chat`)
 */
export const ChatPage: React.FC = () => {
  const { repoId } = useParams<{ repoId?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const addToast = useUiStore((s) => s.addToast);

  const { repositories, triggerIndexing } = useRepositories();
  const [selectedRepoId, setSelectedRepoId] = useState(
    repoId ?? repositories[0]?.id ?? '',
  );

  useEffect(() => {
    if (repoId) {
      setSelectedRepoId(repoId);
    } else if (!selectedRepoId && repositories[0]?.id) {
      setSelectedRepoId(repositories[0].id);
    }
  }, [repoId, repositories, selectedRepoId]);

  const activeRepo =
    repositories.find((r) => r.id === selectedRepoId) ?? repositories[0];
  const { data: repoConversations = [] } = useConversations(activeRepo?.id);
  const { indexedBranches } = useRepositoryBranches(activeRepo?.id);
  const [selectedBranch, setSelectedBranch] = useState<string>('');

  const demoCreateConversation = useWorkspaceStore((s) => s.createConversation);
  const demoSendQuestion = useWorkspaceStore((s) => s.sendDemoQuestion);
  const demoDeleteConversation = useWorkspaceStore((s) => s.deleteConversation);

  const queryConvId = searchParams.get('conversationId');
  const [activeConvId, setActiveConvId] = useState<string | null>(
    queryConvId ?? repoConversations[0]?.id ?? null,
  );
  const [isSending, setIsSending] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [streamingAnswer, setStreamingAnswer] = useState<string>('');

  useEffect(() => {
    if (queryConvId && repoConversations.some((c) => c.id === queryConvId)) {
      setActiveConvId(queryConvId);
    } else if (!repoConversations.some((c) => c.id === activeConvId)) {
      setActiveConvId(repoConversations[0]?.id ?? null);
    }
  }, [queryConvId, repoConversations, activeConvId]);

  const { messages: activeMessages } = useConversationMessages(activeConvId);
  const isRepoIndexed = activeRepo?.indexingStatus === 'completed';

  const handleRepoChange = (nextRepoId: string): void => {
    setSelectedRepoId(nextRepoId);
    navigate(`/app/repos/${nextRepoId}/chat`);
  };

  const handleNewChat = async (): Promise<void> => {
    if (!activeRepo) return;
    if (isDemoMode) {
      const created = demoCreateConversation(activeRepo.id);
      setActiveConvId(created.id);
      setSearchParams({ conversationId: created.id });
      return;
    }

    try {
      const created = await chatService.createConversation(activeRepo.id);
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      setActiveConvId(created.id);
      setSearchParams({ conversationId: created.id });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Could not start conversation',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  const handleSend = async (question: string): Promise<void> => {
    if (!activeRepo || isSending) return;

    if (isDemoMode) {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const created = demoCreateConversation(activeRepo.id, question);
        targetConvId = created.id;
        setActiveConvId(targetConvId);
        setSearchParams({ conversationId: targetConvId });
      }
      demoSendQuestion(targetConvId, question);
      return;
    }

    setIsSending(true);
    setPendingQuestion(question);
    setStreamingAnswer('');
    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const created = await chatService.createConversation(activeRepo.id, question);
        targetConvId = created.id;
        setActiveConvId(targetConvId);
        setSearchParams({ conversationId: targetConvId });
      }
      await chatService.streamMessage(
        targetConvId,
        question,
        {
          onToken: (chunk) => {
            setStreamingAnswer((prev) => prev + chunk);
          },
        },
        6,
        selectedBranch || undefined,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['conversations'] }),
        queryClient.invalidateQueries({
          queryKey: ['conversation-messages', targetConvId],
        }),
      ]);
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to generate answer',
        description:
          err instanceof Error
            ? err.message
            : 'Make sure the Python AI service and configured LLM provider are reachable.',
      });
    } finally {
      setIsSending(false);
      setPendingQuestion(null);
      setStreamingAnswer('');
    }
  };

  const handleDelete = async (id: string): Promise<void> => {
    if (isDemoMode) {
      demoDeleteConversation(id);
      if (activeConvId === id) setActiveConvId(null);
      return;
    }

    try {
      await chatService.deleteConversation(id);
      if (activeConvId === id) setActiveConvId(null);
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Could not delete chat',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.02em] text-ink">
            Ask About Your Code
          </h1>
          <p className="text-xs text-quiet mt-0.5">
            Ask questions in plain English and click any cited file to inspect the exact lines.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          <div className="w-full sm:w-64">
            <Select
              aria-label="Select repository for chat"
              value={activeRepo?.id ?? ''}
              onChange={(e) => {
                setSelectedBranch('');
                handleRepoChange(e.target.value);
              }}
              options={repositories.map((r) => ({
                value: r.id,
                label: `${r.fullName} (${r.indexingStatus})`,
              }))}
            />
          </div>
          {indexedBranches.length > 0 && (
            <div className="w-full sm:w-44">
              <Select
                aria-label="Filter answers by indexed branch"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                options={[
                  { value: '', label: 'All indexed branches' },
                  ...indexedBranches.map((b) => ({
                    value: b,
                    label: `Branch: ${b}`,
                  })),
                ]}
              />
            </div>
          )}
        </div>
      </div>

      {activeRepo && !isRepoIndexed && (
        <Alert
          variant="warning"
          title={`Repository ${activeRepo.fullName} is ${activeRepo.indexingStatus}`}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void triggerIndexing(activeRepo.id)}
            >
              Index Repository Now
            </Button>
          }
        >
          Codebase chat unlocks once file scanning finishes and chunks are saved.
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-h-[580px]">
        <div className="lg:col-span-4 xl:col-span-3">
          <ConversationSidebar
            conversations={repoConversations}
            activeConversationId={activeConvId}
            onSelect={(id) => {
              setActiveConvId(id);
              setSearchParams({ conversationId: id });
            }}
            onNewChat={() => void handleNewChat()}
            onDelete={(id) => void handleDelete(id)}
          />
        </div>

        <Card padding="md" className="lg:col-span-8 xl:col-span-9 flex flex-col justify-between gap-4 bg-paper">
          <div className="flex-1 overflow-y-auto space-y-4 max-h-[520px] pr-1">
            {activeMessages.length === 0 && !pendingQuestion ? (
              <EmptyState
                icon={<Bot className="h-6 w-6" />}
                title={`Ask anything about ${activeRepo?.fullName ?? 'this codebase'}`}
                description="Try one of the starter prompts below or type your own question."
                className="bg-surface"
              />
            ) : (
              <>
                {activeMessages.map((msg) => (
                  <ChatBubble
                    key={msg.id}
                    message={msg}
                    repositoryId={activeRepo?.id ?? ''}
                  />
                ))}
                {pendingQuestion && (
                  <ChatBubble
                    message={{
                      id: 'pending-user-msg',
                      conversationId: activeConvId ?? 'pending',
                      role: 'user',
                      content: pendingQuestion,
                      citations: [],
                      createdAt: new Date().toISOString(),
                    }}
                    repositoryId={activeRepo?.id ?? ''}
                  />
                )}
                {pendingQuestion && (
                  <ChatBubble
                    message={{
                      id: 'streaming-assistant-msg',
                      conversationId: activeConvId ?? 'pending',
                      role: 'assistant',
                      content: streamingAnswer || 'Searching indexed code blocks and thinking...',
                      citations: [],
                      createdAt: new Date().toISOString(),
                    }}
                    repositoryId={activeRepo?.id ?? ''}
                  />
                )}
              </>
            )}

            {activeMessages.length === 0 && isRepoIndexed && (
              <div className="flex flex-wrap gap-2 justify-center pt-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isSending}
                    onClick={() => void handleSend(prompt)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-surface border border-[var(--ga-border)] hover:border-ink text-xs text-ink rounded-[2px] cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Sparkles className="h-3 w-3 text-primary-700" />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <ChatComposer
            repositoryName={activeRepo?.fullName ?? 'repository'}
            disabled={!isRepoIndexed}
            isLoading={isSending}
            onSend={(q) => void handleSend(q)}
          />
        </Card>
      </div>
    </div>
  );
};
