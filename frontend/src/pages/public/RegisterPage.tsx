import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Alert, Button, Card, Input, SlashBadge } from '@/components/ui';
import { ApiClientError } from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const register = useAuthStore((s) => s.register);
  const addToast = useUiStore((s) => s.addToast);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setErrorMsg(null);

    if (name.trim().length < 2) {
      setErrorMsg('Name must be at least 2 characters long.');
      return;
    }

    if (
      password.length < 8 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/\d/.test(password)
    ) {
      setErrorMsg(
        'Password must be at least 8 characters and include 1 uppercase letter, 1 lowercase letter, and 1 number.',
      );
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const user = await register(name.trim(), email.trim(), password);
      addToast({
        title: `Welcome to GitAnalyzer, ${user.name}`,
        description: 'Your workspace is ready. Paste any public GitHub repository URL to begin.',
        variant: 'success',
      });
      navigate('/app');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          'Unable to reach the backend API. Make sure the backend server is running and try again.',
        );
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-[460px] mx-auto px-4 py-14 sm:py-20 space-y-6">
      <div className="space-y-2 text-center">
        <SlashBadge prefix="/" label="auth/register" />
        <h1 className="text-3xl font-bold tracking-[-0.03em] text-ink">
          Create your GitAnalyzer account
        </h1>
        <p className="text-sm text-muted">
          Index any public GitHub repository and ask questions in natural language.
        </p>
      </div>

      <Card variant="paper" padding="lg" className="border-ink space-y-5">
        {errorMsg && (
          <Alert variant="error" title="Registration failed">
            {errorMsg}
          </Alert>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Full Name"
            placeholder="Alex Sharma"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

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
            placeholder="Minimum 8 characters"
            helperText="Include at least 1 uppercase letter, 1 lowercase letter, and 1 number."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <Input
            label="Confirm Password"
            type="password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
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
            Create Account
          </Button>
        </form>

        <p className="text-xs text-muted text-center pt-2 border-t border-[var(--ga-hairline)]">
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-primary-700 hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
};
