import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { Button, Skeleton, ToastContainer } from '@/components/ui';
import { LandingPage } from '@/pages/public/LandingPage';
import { LoginPage } from '@/pages/public/LoginPage';
import { RegisterPage } from '@/pages/public/RegisterPage';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

const DashboardPage = lazy(() =>
  import('@/pages/app/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const RepoListPage = lazy(() =>
  import('@/pages/app/RepoListPage').then((m) => ({ default: m.RepoListPage })),
);
const RepoDetailPage = lazy(() =>
  import('@/pages/app/RepoDetailPage').then((m) => ({ default: m.RepoDetailPage })),
);
const ChatPage = lazy(() =>
  import('@/pages/app/ChatPage').then((m) => ({ default: m.ChatPage })),
);

const RouteFallback: React.FC = () => (
  <div className="max-w-[1200px] mx-auto p-6 sm:p-10 space-y-4">
    <Skeleton className="h-8 w-64" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-32 w-full" />
    </div>
    <Skeleton className="h-56 w-full" />
  </div>
);

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const NotFoundPage: React.FC = () => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4 space-y-4">
    <p className="font-mono text-xs uppercase tracking-[0.12em] text-quiet">404 · Not Found</p>
    <h1 className="text-3xl font-bold tracking-[-0.03em] text-ink">Page not found</h1>
    <p className="text-sm text-muted max-w-md">
      The requested page does not exist in GitAnalyzer. Return home or open your workspace.
    </p>
    <div className="flex gap-3">
      <Link to="/">
        <Button variant="outline">Back to Home</Button>
      </Link>
      <Link to="/app">
        <Button variant="primary">Open Workspace</Button>
      </Link>
    </div>
  </div>
);

export const App: React.FC = () => {
  const hydrate = useAuthStore((s) => s.hydrate);
  const toasts = useUiStore((s) => s.toasts);
  const dismissToast = useUiStore((s) => s.dismissToast);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="repos" element={<RepoListPage />} />
            <Route path="repos/:repoId" element={<RepoDetailPage />} />
            <Route path="repos/:repoId/chat" element={<ChatPage />} />
            <Route path="chat" element={<ChatPage />} />
          </Route>
        </Routes>
      </Suspense>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </BrowserRouter>
  );
};

export default App;
