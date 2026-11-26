import type { Conversation, Message } from '@/types';
import { apiRequest } from './apiClient';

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

  async postMessage(conversationId: string, content: string, topK = 6) {
    const res = await apiRequest<{
      conversation: Conversation;
      userMessage: Message;
      assistantMessage: Message;
    }>(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, topK }),
    });
    return res.data;
  },

  async deleteConversation(conversationId: string) {
    await apiRequest(`/conversations/${conversationId}`, { method: 'DELETE' });
  },
};
