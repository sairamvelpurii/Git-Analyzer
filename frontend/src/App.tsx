import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button, Skeleton, ToastContainer } from '@/components/ui';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

// Core entry pages kept eager for instant initial load & synchronous test routes
import { LandingPage } from '@/pages/public/LandingPage';
import { FeaturesPage } from '@/pages/public/FeaturesPage';
import { LoginPage } from '@/pages/public/LoginPage';
import { RegisterPage } from '@/pages/public/RegisterPage';
import { DashboardPage } from '@/pages/app/DashboardPage';
import { RepoListPage } from '@/pages/app/RepoListPage';
import { FileExplorerPage } from '@/pages/app/FileExplorerPage';

// Code-split secondary public & workspace routes to keep initial bundle slim
const ArchitecturePage = lazy(() =>
  import('@/pages/public/ArchitecturePage').then((m) => ({
    default: m.ArchitecturePage,
  })),
);
const AboutPage = lazy(() =>
  import('@/pages/public/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const RepoDetailPage = lazy(() =>
  import('@/pages/app/RepoDetailPage').then((m) => ({
    default: m.RepoDetailPage,
  })),
);
const ChatPage = lazy(() =>
  import('@/pages/app/ChatPage').then((m) => ({ default: m.ChatPage })),
);
const PRListPage = lazy(() =>
  import('@/pages/app/PRListPage').then((m) => ({ default: m.PRListPage })),
);
const PRAnalysisPage = lazy(() =>
  import('@/pages/app/PRAnalysisPage').then((m) => ({
    default: m.PRAnalysisPage,
  })),
);
const HistoryPage = lazy(() =>
  import('@/pages/app/HistoryPage').then((m) => ({ default: m.HistoryPage })),
);
const SettingsPage = lazy(() =>
  import('@/pages/app/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  })),
);

const RouteFallback: React.FC = () => (
  <div className="p-8 max-w-4xl mx-auto space-y-4">
    <Skeleton className="h-7 w-48" />
    <Skeleton className="h-32 w-full" />
  </div>
);

/**
 * Route Guard Wrapper
 *
 * Redirects unauthenticated visitors to `/login?redirect=<encodedPath>` so
 * protected `/app/*` routes stay cleanly isolated even in Phase 1.
 */
const RequireAuth: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const location = useLocation();

  if (!isAuthenticated) {
    const redirect = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/login?redirect=${redirect}`} replace />;
  }

  return <>{children}</>;
};

const NotFoundPage: React.FC = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4 space-y-4">
    <p className="font-mono text-xs uppercase tracking-[0.1em] text-quiet">HTTP 404</p>
    <h1 className="text-3xl font-bold tracking-tight text-ink">Route not found</h1>
    <p className="text-sm text-body max-w-md">
      The requested page does not exist in Git-Analyzer. Return to the landing page or open
      your workspace.
    </p>
    <Link to="/">
      <Button variant="primary">Back to Home</Button>
    </Link>
  </div>
);

export const AppRoutes: React.FC = () => {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Public marketing & documentation showcase */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/architecture" element={<ArchitecturePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Minimal standalone auth consoles */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* Authenticated application workspace */}
        <Route
          path="/app"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="/app/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="repos" element={<RepoListPage />} />
          <Route path="repos/:repoId" element={<RepoDetailPage />} />
          <Route path="repos/:repoId/files" element={<FileExplorerPage />} />
          <Route path="chat" element={<ChatPage />} />
          <Route path="repos/:repoId/chat" element={<ChatPage />} />
          <Route path="pulls" element={<PRListPage />} />
          <Route path="repos/:repoId/pulls" element={<PRListPage />} />
          <Route path="repos/:repoId/pulls/:prNumber" element={<PRAnalysisPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
};

export function App() {
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);

  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  return (
    <BrowserRouter>
      <AppRoutes />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </BrowserRouter>
  );
}

export default App;
