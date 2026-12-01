import { ApiClientError, apiRequest, getApiBaseUrl, getStoredToken } from './apiClient';
import type { Citation, Conversation, Message } from '@/types';

export interface StreamHandlers {
  onCitations?: (citations: Citation[]) => void;
  onChunk?: (text: string) => void;
  onDone?: (payload: {
    conversation: Conversation;
    userMessage: Message;
    assistantMessage: Message;
  }) => void;
}

export const chatService = {
  async listConversations(repositoryId?: string): Promise<Conversation[]> {
    const qs = repositoryId ? `?repositoryId=${encodeURIComponent(repositoryId)}` : '';
    const res = await apiRequest<{ conversations: Conversation[] }>(`/conversations${qs}`);
    return res.data.conversations;
  },

  async createConversation(repositoryId: string, title?: string): Promise<Conversation> {
    const res = await apiRequest<{ conversation: Conversation }>('/conversations', {
      method: 'POST',
      body: JSON.stringify({ repositoryId, title }),
    });
    return res.data.conversation;
  },

  async getConversation(
    conversationId: string,
  ): Promise<{ conversation: Conversation; messages: Message[] }> {
    const res = await apiRequest<{ conversation: Conversation; messages: Message[] }>(
      `/conversations/${conversationId}`,
    );
    return res.data;
  },

  async deleteConversation(conversationId: string): Promise<void> {
    await apiRequest(`/conversations/${conversationId}`, { method: 'DELETE' });
  },

  async sendMessage(
    conversationId: string,
    question: string,
  ): Promise<{
    conversation: Conversation;
    userMessage: Message;
    assistantMessage: Message;
  }> {
    const res = await apiRequest<{
      conversation: Conversation;
      userMessage: Message;
      assistantMessage: Message;
    }>(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: question, question }),
    });
    return res.data;
  },

  async streamMessage(
    conversationId: string,
    question: string,
    handlers: StreamHandlers,
    signal?: AbortSignal,
  ): Promise<void> {
    const token = getStoredToken();
    const response = await fetch(
      `${getApiBaseUrl()}/conversations/${conversationId}/messages/stream`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content: question, question }),
        signal,
      },
    );

    if (!response.ok || !response.body) {
      const json = (await response.json().catch(() => null)) as
        | { error?: { code?: string; message?: string } }
        | null;
      throw new ApiClientError({
        status: response.status,
        code: json?.error?.code || 'STREAM_ERROR',
        message: json?.error?.message || `Streaming request failed (HTTP ${response.status})`,
      });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const handleFrame = (rawFrame: string): void => {
      const lines = rawFrame.split('\n');
      let eventType = 'message';
      const dataLines: string[] = [];

      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }

      if (dataLines.length === 0) return;
      const parsed = JSON.parse(dataLines.join('\n'));

      if (eventType === 'citations' && Array.isArray(parsed.citations)) {
        handlers.onCitations?.(parsed.citations);
      } else if ((eventType === 'chunk' || eventType === 'token') && (parsed.content || parsed.text)) {
        handlers.onChunk?.(parsed.content || parsed.text);
      } else if (eventType === 'done') {
        handlers.onDone?.(parsed);
      } else if (eventType === 'error') {
        throw new ApiClientError({
          status: 503,
          code: parsed.code || 'EXTERNAL_SERVICE_ERROR',
          message: parsed.message || 'AI streaming failed',
        });
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';
      for (const frame of frames) {
        if (frame.trim()) handleFrame(frame);
      }
    }

    if (buffer.trim()) {
      handleFrame(buffer);
    }
  },
};
