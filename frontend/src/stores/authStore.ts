import { create } from 'zustand';
import { getStoredToken, setStoredToken } from '@/services/apiClient';
import { authService } from '@/services/authService';
import type { User } from '@/types';

const USER_CACHE_KEY = 'gitanalyzer_user_cache';

function loadCachedUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

function saveCachedUser(user: User | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isHydrated: boolean;

  hydrate: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  updateProfile: (payload: { name?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

const initialToken = getStoredToken();
const initialCachedUser = initialToken ? loadCachedUser() : null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialCachedUser,
  token: initialToken,
  isAuthenticated: Boolean(initialToken && initialCachedUser),
  isHydrated: false,

  hydrate: async () => {
    const token = getStoredToken();
    if (!token) {
      saveCachedUser(null);
      set({ user: null, token: null, isAuthenticated: false, isHydrated: true });
      return;
    }

    try {
      const user = await authService.getMe();
      saveCachedUser(user);
      set({ user, token, isAuthenticated: true, isHydrated: true });
    } catch {
      setStoredToken(null);
      saveCachedUser(null);
      set({ user: null, token: null, isAuthenticated: false, isHydrated: true });
    }
  },

  login: async (email, password) => {
    const { token, user } = await authService.login({ email, password });
    setStoredToken(token);
    saveCachedUser(user);
    set({ token, user, isAuthenticated: true, isHydrated: true });
    return user;
  },

  register: async (name, email, password) => {
    const { token, user } = await authService.register({ name, email, password });
    setStoredToken(token);
    saveCachedUser(user);
    set({ token, user, isAuthenticated: true, isHydrated: true });
    return user;
  },

  updateProfile: async (payload) => {
    const { token } = get();
    if (!token) return;
    const updated = await authService.updateMe(payload);
    saveCachedUser(updated);
    set({ user: updated });
  },

  logout: async () => {
    const { token } = get();
    if (token) {
      try {
        await authService.logout();
      } catch {
        // Ignore network/expired errors when clearing local session
      }
    }
    setStoredToken(null);
    saveCachedUser(null);
    set({ token: null, user: null, isAuthenticated: false });
  },
}));
