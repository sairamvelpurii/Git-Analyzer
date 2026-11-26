import { create } from 'zustand';

/**
 * UI Workspace Store (Zustand)
 *
 * Manages ephemeral interface state:
 * - Mobile navigation drawer open/closed
 * - Desktop sidebar collapse state
 * - Global toast notification queue
 */

export interface ToastItem {
  id: string;
  variant: 'success' | 'warning' | 'error' | 'info';
  title: string;
  description?: string;
}

interface UiState {
  isMobileSidebarOpen: boolean;
  isSidebarCollapsed: boolean;
  toasts: ToastItem[];
  setMobileSidebarOpen: (open: boolean) => void;
  toggleSidebarCollapsed: () => void;
  addToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useUiStore = create<UiState>((set) => ({
  isMobileSidebarOpen: false,
  isSidebarCollapsed: false,
  toasts: [],

  setMobileSidebarOpen: (open) => set({ isMobileSidebarOpen: open }),

  toggleSidebarCollapsed: () =>
    set((state) => ({ isSidebarCollapsed: !state.isSidebarCollapsed })),

  addToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    // Auto-dismiss after 4.5 seconds unless dismissed manually
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
