import React, { useState } from 'react';
import { Avatar, Badge, Button, Card, Input, Select } from '@/components/ui';
import type { LLMProviderType } from '@/types';
import { githubService } from '@/services/githubService';
import { useAuthStore } from '@/stores/authStore';
import { useUiStore } from '@/stores/uiStore';

export const SettingsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const addToast = useUiStore((s) => s.addToast);

  const [name, setName] = useState(user?.name ?? 'Maya Lin');
  const [provider, setProvider] = useState<LLMProviderType>(
    user?.preferredLlmProvider ?? 'openrouter',
  );
  const [model, setModel] = useState(user?.preferredLlmModel ?? 'openrouter/free');

  const handleSaveProfile = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    try {
      await updateProfile({ name });
      addToast({
        variant: 'success',
        title: 'Profile updated',
        description: 'Your name has been saved.',
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to update profile',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  const handleSavePreferences = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    try {
      await updateProfile({
        preferredLlmProvider: provider,
        preferredLlmModel: model,
      });
      addToast({
        variant: 'success',
        title: 'AI preferences updated',
        description: `Using ${provider} / ${model}`,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'Failed to save preferences',
        description: err instanceof Error ? err.message : 'Unexpected error',
      });
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.02em] text-ink">
          Settings
        </h1>
        <p className="text-sm text-body mt-0.5">
          Manage your developer profile, GitHub App installation, and LLM provider defaults.
        </p>
      </div>

      {/* Profile Card */}
      <Card>
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[var(--ga-hairline)]">
            <Avatar name={name} size="lg" />
            <div>
              <h2 className="text-base font-semibold text-ink">Profile Information</h2>
              <p className="text-xs text-quiet">{user?.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input
              label="Email"
              value={user?.email ?? ''}
              disabled
              helperText="Account email is immutable."
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm">
              Save Profile
            </Button>
          </div>
        </form>
      </Card>

      {/* GitHub App Connection */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink">
            GitHub App Installation
          </h2>
          <Badge variant={user?.githubConnected ? 'success' : 'warning'}>
            {user?.githubConnected ? 'Connected' : 'Not Connected'}
          </Badge>
        </div>
        <p className="text-sm text-body">
          {user?.githubConnected ? (
            <>
              Connected as{' '}
              <span className="font-mono text-ink">
                @{user.githubUsername ?? 'github-user'}
              </span>{' '}
              (Installation #{user.installationId ?? 'active'}). Read-only access to repository
              contents and pull requests.
            </>
          ) : (
            <>
              No GitHub App installation is linked to this account yet. You can still connect
              any public repository by URL, or install the GitHub App for private repositories
              and automated webhook PR reviews.
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              if (isDemoMode) {
                addToast({
                  variant: 'info',
                  title: 'Demo Mode preview',
                  description: 'Sign up for a free account to connect your own GitHub App.',
                });
                return;
              }
              try {
                const url = await githubService.getInstallUrl('/app/settings');
                window.location.href = url;
              } catch (err) {
                addToast({
                  variant: 'error',
                  title: 'GitHub App unavailable',
                  description:
                    err instanceof Error
                      ? err.message
                      : 'Check GitHub App environment variables on the server.',
                });
              }
            }}
          >
            Reconnect / Manage Repositories
          </Button>
        </div>
      </Card>

      {/* AI Provider Preferences */}
      <Card>
        <form onSubmit={handleSavePreferences} className="space-y-4">
          <h2 className="text-base font-semibold text-ink pb-2 border-b border-[var(--ga-hairline)]">
            AI &amp; Workflow Preferences
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Default LLM Provider"
              value={provider}
              onChange={(e) => {
                const next = e.target.value as LLMProviderType;
                setProvider(next);
                const defaultsByProvider: Record<LLMProviderType, string> = {
                  ollama: 'qwen2.5-coder:7b',
                  groq: 'llama-3.1-8b-instant',
                  openrouter: 'openrouter/free',
                };
                setModel(defaultsByProvider[next]);
              }}
              options={[
                { value: 'ollama', label: 'Ollama (Local · Free)' },
                { value: 'openrouter', label: 'OpenRouter (Free & Cloud Models)' },
                { value: 'groq', label: 'Groq (Hosted · Free Tier)' },
              ]}
            />
            <Input
              label="Model Identifier"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>

          <p className="text-xs text-quiet border-t border-[var(--ga-hairline)] pt-3">
            Automated PR webhook analysis runs whenever a connected repository receives a signed
            GitHub webhook event. You can toggle automatic comment posting per repository on each
            repository&apos;s detail page.
          </p>

          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="sm">
              Save Preferences
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
};
