import type { Conversation, Message } from '@/types';
import { apiRequest, getApiBaseUrl, getStoredToken } from './apiClient';

export interface StreamHandlers {
  onMeta?: (payload: { userMessage: Message }) => void;
  onToken?: (text: string) => void;
  onDone?: (payload: {
    conversation: Conversation;
    assistantMessage: Message;
  }) => void;
}

/**
 * Codebase Q&A Conversations API Service (`/api/conversations/*` & `/api/ai/chat`)
 */
export const chatService = {
  async listConversations(repositoryId?: string) {
    const query = repositoryId ? `?repositoryId=${encodeURIComponent(repositoryId)}` : '';
    const res = await apiRequest<{ conversations: Conversation[] }>(
      `/conversations${query}`,
    );
    return res.data.conversations;
  },

  async createConversation(repositoryId: string, title?: string) {
    const res = await apiRequest<{ conversation: Conversation }>('/conversations', {
      method: 'POST',
      body: JSON.stringify({ repositoryId, title }),
    });
    return res.data.conversation;
  },

  async getConversation(conversationId: string) {
    const res = await apiRequest<{
      conversation: Conversation;
      messages: Message[];
    }>(`/conversations/${conversationId}`);
    return res.data;
  },

  async postMessage(
    conversationId: string,
    content: string,
    topK = 6,
    branch?: string,
  ) {
    const res = await apiRequest<{
      conversation: Conversation;
      userMessage: Message;
      assistantMessage: Message;
    }>(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, topK, ...(branch ? { branch } : {}) }),
    });
    return res.data;
  },

  async deleteConversation(conversationId: string) {
    await apiRequest(`/conversations/${conversationId}`, { method: 'DELETE' });
  },

  async streamMessage(
    conversationId: string,
    content: string,
    handlers: StreamHandlers,
    topK = 6,
    branch?: string,
  ) {
    const token = getStoredToken();
    const response = await fetch(
      `${getApiBaseUrl()}/conversations/${conversationId}/messages/stream`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content, topK, ...(branch ? { branch } : {}) }),
      },
    );

    if (!response.ok || !response.body) {
      let errMsg = `Streaming failed (HTTP ${response.status})`;
      try {
        const json = (await response.json()) as { error?: { message?: string } };
        if (json?.error?.message) errMsg = json.error.message;
      } catch {
        // Ignore parse failures on non-JSON error responses
      }
      throw new Error(errMsg);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const handleBlock = (block: string): void => {
      const lines = block.split(/\r?\n/);
      let eventType = 'token';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;

      if (eventType === 'meta' && parsed.userMessage) {
        handlers.onMeta?.({ userMessage: parsed.userMessage as Message });
      } else if (eventType === 'token' && typeof parsed.text === 'string') {
        handlers.onToken?.(parsed.text);
      } else if (eventType === 'done') {
        handlers.onDone?.(
          parsed as { conversation: Conversation; assistantMessage: Message },
        );
      } else if (eventType === 'error') {
        throw new Error(
          typeof parsed.detail === 'string'
            ? parsed.detail
            : 'AI streaming interrupted',
        );
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        if (block.trim()) handleBlock(block);
      }
    }
    if (buffer.trim()) {
      handleBlock(buffer);
    }
  },
};
