import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Input, SlashBadge } from '@/components/ui';
import { BrandMark } from '@/components/layout/BrandMark';
import { ApiClientError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

/**
 * Login Page (`/login`)
 *
 * Authenticates via `POST /api/auth/login` when the Express backend is running,
 * and offers a one-click Demo Mode option if the local backend/DB isn't started yet.
 */
export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const demoLogin = useAuthStore((s) => s.demoLogin);

  const [email, setEmail] = useState('maya.lin@example.edu');
  const [password, setPassword] = useState('DevPassword2026');
  const [error, setError] = useState('');
  const [showDemoFallback, setShowDemoFallback] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const redirectTo = searchParams.get('redirect') || '/app/dashboard';

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    setError('');
    setShowDemoFallback(false);
    setIsSubmitting(true);

    try {
      await login(email, password);
      navigate(redirectTo);
    } catch (err) {
      if (err instanceof ApiClientError && err.isNetworkError) {
        setError(err.message);
        setShowDemoFallback(true);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unable to sign in right now.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDemoMode = (): void => {
    demoLogin(email);
    navigate(redirectTo);
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-ink">
      {/* Minimal top hairline console bar */}
      <header className="h-14 px-4 sm:px-8 border-b border-[var(--ga-hairline)] flex items-center justify-between">
        <Link to="/" aria-label="Back to Git-Analyzer home">
          <BrandMark />
        </Link>
        <Link to="/register">
          <SlashBadge prefix=">" label="Create account" />
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold tracking-[-0.03em] text-ink">
              Welcome back
            </h1>
            <p className="text-sm text-body">
              Sign in to inspect your connected repositories, ask code questions, and view PR
              reviews.
            </p>
          </div>

          {error && (
            <Alert
              variant="error"
              action={
                showDemoFallback ? (
                  <Button variant="outline" size="sm" onClick={handleDemoMode}>
                    Open Demo Mode
                  </Button>
                ) : undefined
              }
            >
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="developer@example.com"
              autoComplete="email"
              required
            />

            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={isSubmitting}
              className="w-full"
            >
              Sign in
            </Button>
          </form>

          <div className="space-y-3 pt-2 border-t border-[var(--ga-hairline)]">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={handleDemoMode}
              className="w-full"
            >
              Try Demo Workspace (No Database Needed)
            </Button>

            <p className="text-xs text-center text-quiet">
              Need an account?{' '}
              <Link to="/register" className="text-ink font-medium underline">
                Register here
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
