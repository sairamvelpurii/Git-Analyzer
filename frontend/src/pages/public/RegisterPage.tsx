import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Input, ProgressBar, SlashBadge } from '@/components/ui';
import { BrandMark } from '@/components/layout/BrandMark';
import { ApiClientError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

/**
 * Registration Page (`/register`)
 *
 * Validates inputs against the exact backend rules (`docs/14-API-REFERENCE.md`)
 * and calls `POST /api/auth/register`, with optional offline Demo Mode fallback.
 */
export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const register = useAuthStore((s) => s.register);
  const demoLogin = useAuthStore((s) => s.demoLogin);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [showDemoFallback, setShowDemoFallback] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordStrength = useMemo(() => {
    let score = 0;
    if (password.length >= 8) score += 25;
    if (/[A-Z]/.test(password)) score += 25;
    if (/[a-z]/.test(password)) score += 25;
    if (/\d/.test(password)) score += 25;
    return score;
  }, [password]);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (passwordStrength < 100) {
      setFormError(
        'Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, and 1 number.',
      );
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    setFormError('');
    setShowDemoFallback(false);
    setIsSubmitting(true);

    try {
      await register(name, email, password);
      navigate('/app/dashboard');
    } catch (err) {
      if (err instanceof ApiClientError && err.isNetworkError) {
        setFormError(err.message);
        setShowDemoFallback(true);
      } else if (err instanceof Error) {
        setFormError(err.message);
      } else {
        setFormError('Unable to create account right now.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDemoMode = (): void => {
    demoLogin(email || 'maya.lin@example.edu', name || 'Maya Lin');
    navigate('/app/dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-ink">
      <header className="h-14 px-4 sm:px-8 border-b border-[var(--ga-hairline)] flex items-center justify-between">
        <Link to="/" aria-label="Back to Git-Analyzer home">
          <BrandMark />
        </Link>
        <Link to="/login">
          <SlashBadge prefix="/" label="Sign in" />
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold tracking-[-0.03em] text-ink">
              Create your workspace
            </h1>
            <p className="text-sm text-body">
              Set up an account to connect GitHub repositories and review pull requests.
            </p>
          </div>

          {formError && (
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
              {formError}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Input
              label="Full Name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Maya Lin"
              autoComplete="name"
              required
            />

            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maya.lin@example.edu"
              autoComplete="email"
              required
            />

            <div className="space-y-2">
              <Input
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, upper + lower + number"
                autoComplete="new-password"
                required
              />
              {password.length > 0 && (
                <ProgressBar
                  value={passwordStrength}
                  label="Password strength"
                  status={passwordStrength === 100 ? 'completed' : 'active'}
                />
              )}
            </div>

            <Input
              label="Confirm Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              autoComplete="new-password"
              required
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={isSubmitting}
              className="w-full"
            >
              Create Account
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
              Already registered?{' '}
              <Link to="/login" className="text-ink font-medium underline">
                Sign in instead
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
