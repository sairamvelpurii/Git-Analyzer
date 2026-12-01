import React, { useState } from 'react';
import { Star, GitBranch, Code2, Sparkles, CheckCircle2 } from 'lucide-react';
import { Alert, Badge, Button, Input, Modal } from '@/components/ui';
import { useRepositories } from '@/hooks/useWorkspace';
import { ApiClientError } from '@/services/apiClient';
import { githubService } from '@/services/githubService';
import { useUiStore } from '@/stores/uiStore';
import type { ValidatedGitHubRepo } from '@/types';

export interface ConnectRepoModalProps {
  open: boolean;
  onClose: () => void;
}

const EXAMPLE_REPOS = [
  'https://github.com/expressjs/express',
  'https://github.com/pallets/flask',
  'https://github.com/tiangolo/fastapi',
];

export const ConnectRepoModal: React.FC<ConnectRepoModalProps> = ({ open, onClose }) => {
  const { connectPublicRepository, triggerIndexing } = useRepositories();
  const addToast = useUiStore((s) => s.addToast);

  const [repoUrl, setRepoUrl] = useState('');
  const [validatedRepo, setValidatedRepo] = useState<ValidatedGitHubRepo | null>(null);
  const [validating, setValidating] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetAndClose = (): void => {
    setErrorMsg(null);
    setValidatedRepo(null);
    setRepoUrl('');
    onClose();
  };

  const handleValidateUrl = async (urlOverride?: string): Promise<void> => {
    const candidate = (urlOverride ?? repoUrl).trim();
    if (!candidate) {
      setErrorMsg('Please enter a public GitHub repository URL.');
      return;
    }

    setErrorMsg(null);
    setValidating(true);
    try {
      const metadata = await githubService.validatePublicRepo(candidate);
      setValidatedRepo(metadata);
    } catch (err) {
      setValidatedRepo(null);
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Could not validate this GitHub URL. Make sure it points to a public repository.',
      );
    } finally {
      setValidating(false);
    }
  };

  const handleConnectAndIndex = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const targetUrl = repoUrl.trim();
    if (!targetUrl) {
      setErrorMsg('Please enter a public GitHub repository URL.');
      return;
    }

    setErrorMsg(null);
    setConnecting(true);
    try {
      const repo = await connectPublicRepository(targetUrl, validatedRepo?.defaultBranch);
      await triggerIndexing(repo.id);
      addToast({
        title: `Added ${repo.fullName}`,
        description: 'Indexing source files in the background so you can chat with it shortly.',
        variant: 'success',
      });
      resetAndClose();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to connect repository. Check the URL and try again.',
      );
    } finally {
      setConnecting(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onClose={resetAndClose}
      title="Add Public GitHub Repository"
      description="Paste any public GitHub URL to inspect its metadata, index its source files, and chat with the codebase."
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleConnectAndIndex} className="space-y-4">
        {errorMsg && (
          <Alert variant="error" title="Repository Error">
            {errorMsg}
          </Alert>
        )}

        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
          <div className="flex-1">
            <Input
              label="Public GitHub Repository URL"
              placeholder="https://github.com/owner/repository"
              value={repoUrl}
              onChange={(e) => {
                setRepoUrl(e.target.value);
                setValidatedRepo(null);
                if (errorMsg) setErrorMsg(null);
              }}
              required
            />
          </div>
          <Button
            type="button"
            variant="outline"
            isLoading={validating}
            disabled={!repoUrl.trim() || connecting}
            onClick={() => handleValidateUrl()}
          >
            Preview Info
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-mono text-quiet">Try example:</span>
          {EXAMPLE_REPOS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setRepoUrl(sample);
                void handleValidateUrl(sample);
              }}
              className="font-mono text-[11px] px-2 py-0.5 border border-[var(--ga-hairline)] bg-stone hover:border-ink text-ink rounded-[2px] cursor-pointer transition-colors"
            >
              {sample.replace('https://github.com/', '')}
            </button>
          ))}
        </div>

        {validatedRepo && (
          <div className="p-4 border border-ink bg-paper rounded-[2px] space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-primary-600 shrink-0" />
                  <h4 className="font-mono text-sm font-semibold text-ink truncate">
                    {validatedRepo.fullName}
                  </h4>
                </div>
                <p className="text-xs text-muted line-clamp-2">
                  {validatedRepo.description || 'No description provided on GitHub.'}
                </p>
              </div>
              <Badge variant="success">Public</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 font-mono text-[11px] text-quiet">
              <span className="inline-flex items-center gap-1 text-ink">
                <Star className="h-3.5 w-3.5 text-amber-500" />
                {validatedRepo.stars.toLocaleString()} stars
              </span>
              {validatedRepo.language && (
                <span className="inline-flex items-center gap-1">
                  <Code2 className="h-3.5 w-3.5" />
                  {validatedRepo.language}
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <GitBranch className="h-3.5 w-3.5" />
                {validatedRepo.defaultBranch}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--ga-hairline)]">
          <Button type="button" variant="ghost" onClick={resetAndClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={connecting}
            disabled={!repoUrl.trim() || validating}
            leftIcon={<Sparkles className="h-3.5 w-3.5" />}
          >
            Connect & Index Repository
          </Button>
        </div>
      </form>
    </Modal>
  );
};
