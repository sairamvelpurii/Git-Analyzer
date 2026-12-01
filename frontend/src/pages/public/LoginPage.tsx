import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Alert, Button, Card, Input, SlashBadge } from '@/components/ui';
import { ApiClientError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const addToast = useUiStore((s) => s.addToast);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setErrorMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('Please enter both your email address and password.');
      return;
    }

    setIsLoading(true);
    try {
      const user = await login(email.trim(), password);
      addToast({
        title: `Welcome back, ${user.name}`,
        description: 'Signed in to your GitAnalyzer workspace.',
        variant: 'success',
      });
      navigate('/app');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          'Unable to connect to the backend API. Make sure the server is running and try again.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-[460px] mx-auto px-4 py-14 sm:py-20 space-y-6">
      <div className="space-y-2 text-center">
        <SlashBadge prefix="/" label="auth/login" />
        <h1 className="text-3xl font-bold tracking-[-0.03em] text-ink">
          Sign in to GitAnalyzer
        </h1>
        <p className="text-sm text-muted">
          Access your indexed GitHub repositories and saved AI conversations.
        </p>
      </div>

      <Card variant="paper" padding="lg" className="border-ink space-y-5">
        {errorMsg && (
          <Alert variant="error" title="Sign in failed">
            {errorMsg}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email address"
            type="email"
            placeholder="developer@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <Input
            label="Password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            className="w-full"
            isLoading={isLoading}
            rightIcon={<ArrowRight className="h-4 w-4" />}
          >
            Sign in
          </Button>
        </form>

        <p className="text-xs text-muted text-center pt-2 border-t border-[var(--ga-hairline)]">
          New to GitAnalyzer?{' '}
          <Link to="/register" className="font-semibold text-primary-700 hover:underline">
            Create a free account
          </Link>
        </p>
      </Card>
    </div>
  );
};
