import { create } from 'zustand';
import type { LLMProviderType, User } from '@/types';
import { getStoredToken, setStoredToken } from '@/services/apiClient';
import { authService } from '@/services/authService';
import { DEMO_USER } from '@/utils/mockData';

/**
 * Client-side Authentication Store (Zustand)
 *
 * Phase 2 upgrade:
 * - `login()` and `register()` call the real Express API (`/api/auth/login`, `/register`)
 *   and store the signed JWT in `localStorage` via `apiClient.ts`.
 * - `hydrateSession()` verifies existing tokens on page reload via `GET /api/auth/me`.
 * - `demoLogin()` remains available so anyone previewing `localhost:5173` without
 *   a local MongoDB server can still explore the workspace seamlessly.
 */

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isDemoMode: boolean;
  isHydrating: boolean;

  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  hydrateSession: () => Promise<void>;
  demoLogin: (email?: string, name?: string) => void;
  updateProfile: (updates: {
    name?: string;
    preferredLlmProvider?: LLMProviderType;
    preferredLlmModel?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const DEMO_USER_STORAGE_KEY = 'git_analyzer_phase1_session';

function loadSavedDemoUser(): User | null {
  try {
    const raw = window.localStorage.getItem(DEMO_USER_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set, get) => {
  const initialToken = typeof window !== 'undefined' ? getStoredToken() : null;
  const savedDemoUser =
    !initialToken && typeof window !== 'undefined' ? loadSavedDemoUser() : null;

  return {
    user: savedDemoUser,
    token: initialToken || (savedDemoUser ? 'phase1-demo-token' : null),
    isAuthenticated: Boolean(initialToken || savedDemoUser),
    isDemoMode: Boolean(savedDemoUser && !initialToken),
    isHydrating: false,

    login: async (email, password) => {
      const { user, token } = await authService.login({ email, password });
      try {
        window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setStoredToken(token);
      set({
        user,
        token,
        isAuthenticated: true,
        isDemoMode: false,
      });
    },

    register: async (name, email, password) => {
      const { user, token } = await authService.register({ name, email, password });
      try {
        window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setStoredToken(token);
      set({
        user,
        token,
        isAuthenticated: true,
        isDemoMode: false,
      });
    },

    hydrateSession: async () => {
      const token = getStoredToken();
      if (!token) return;

      set({ isHydrating: true });
      try {
        const user = await authService.getMe();
        set({
          user,
          token,
          isAuthenticated: true,
          isDemoMode: false,
          isHydrating: false,
        });
      } catch {
        setStoredToken(null);
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isDemoMode: false,
          isHydrating: false,
        });
      }
    },

    demoLogin: (email, name) => {
      const nextUser: User = {
        ...DEMO_USER,
        email: email?.trim() || DEMO_USER.email,
        name: name?.trim() || DEMO_USER.name,
      };
      setStoredToken(null);
      try {
        window.localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(nextUser));
      } catch {
        // Ignore storage errors in restricted browser contexts
      }
      set({
        user: nextUser,
        token: 'phase1-demo-token',
        isAuthenticated: true,
        isDemoMode: true,
      });
    },

    updateProfile: async (updates) => {
      const state = get();
      if (!state.user) return;

      if (!state.isDemoMode && state.token) {
        const updatedUser = await authService.updateMe(updates);
        set({ user: updatedUser });
        return;
      }

      const nextUser: User = { ...state.user, ...updates };
      try {
        window.localStorage.setItem(DEMO_USER_STORAGE_KEY, JSON.stringify(nextUser));
      } catch {
        // Ignore storage errors
      }
      set({ user: nextUser });
    },

    logout: async () => {
      const state = get();
      if (!state.isDemoMode && state.token) {
        try {
          await authService.logout();
        } catch {
          // Always clear local session even if server is unreachable
        }
      }

      setStoredToken(null);
      try {
        window.localStorage.removeItem(DEMO_USER_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        isDemoMode: false,
      });
    },
  };
});
