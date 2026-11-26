import type { LLMProviderType, User } from '@/types';
import { apiRequest } from './apiClient';

export interface AuthResponseData {
  user: User;
  token: string;
}

/**
 * Auth API Service
 *
 * Isolates all `/api/auth/*` HTTP calls from React components and Zustand stores.
 */
export const authService = {
  async register(input: { name: string; email: string; password: string }) {
    const res = await apiRequest<AuthResponseData>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.data;
  },

  async login(input: { email: string; password: string }) {
    const res = await apiRequest<AuthResponseData>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return res.data;
  },

  async getMe() {
    const res = await apiRequest<{ user: User }>('/auth/me');
    return res.data.user;
  },

  async updateMe(updates: {
    name?: string;
    preferredLlmProvider?: LLMProviderType;
    preferredLlmModel?: string;
  }) {
    const res = await apiRequest<{ user: User }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return res.data.user;
  },

  async logout() {
    await apiRequest<null>('/auth/logout', { method: 'POST' });
  },
};
