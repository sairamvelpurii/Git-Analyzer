import React, { useState } from 'react';
import { GitBranch, Lock, Globe, Plus, ExternalLink, Link as LinkIcon } from 'lucide-react';
import { Badge, Button, Input, Modal } from '@/components/ui';

export interface AvailableRepoItem {
  githubId: number;
  fullName: string;
  name: string;
  owner: string;
  description: string;
  language: string | null;
  isPrivate: boolean;
  defaultBranch: string;
}

export interface ConnectRepoModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableRepos: AvailableRepoItem[];
  onConnect: (githubId: number) => void | Promise<void>;
  onConnectByUrl?: (repoUrl: string) => void | Promise<void>;
  installationId?: number | null;
  onInstallGitHubApp?: () => void;
}

export const ConnectRepoModal: React.FC<ConnectRepoModalProps> = ({
  isOpen,
  onClose,
  availableRepos,
  onConnect,
  onConnectByUrl,
  installationId,
  onInstallGitHubApp,
}) => {
  const [repoUrlInput, setRepoUrlInput] = useState('');
  const [isConnectingUrl, setIsConnectingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const handlePublicSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const trimmed = repoUrlInput.trim();
    if (!trimmed) {
      setUrlError('Paste a public GitHub URL (e.g. https://github.com/owner/repo) or owner/repo.');
      return;
    }
    if (!onConnectByUrl) return;
    setUrlError(null);
    setIsConnectingUrl(true);
    try {
      await onConnectByUrl(trimmed);
      setRepoUrlInput('');
      onClose();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Could not connect repository.');
    } finally {
      setIsConnectingUrl(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Connect GitHub Repository"
      description={
        installationId
          ? `Paste any public GitHub URL or choose from your GitHub App (#${installationId}).`
          : 'Paste any public GitHub repository URL to index its code and start asking questions right away.'
      }
      maxWidthClass="max-w-xl"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          {onInstallGitHubApp ? (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={onInstallGitHubApp}
            >
              Private Repos (GitHub App)
            </Button>
          ) : (
            <span />
          )}
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {onConnectByUrl && (
          <form
            onSubmit={(e) => void handlePublicSubmit(e)}
            className="p-4 bg-paper border border-[var(--ga-border)] rounded-[2px] space-y-3"
          >
            <div className="flex items-center gap-2">
              <LinkIcon className="h-4 w-4 text-primary-700" />
              <h3 className="text-sm font-semibold text-ink">
                Paste Any Public GitHub Repository Link
              </h3>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1">
                <Input
                  placeholder="https://github.com/owner/repo or owner/repo"
                  value={repoUrlInput}
                  onChange={(e) => setRepoUrlInput(e.target.value)}
                  aria-label="Public GitHub repository URL"
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isConnectingUrl}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                Connect &amp; Scan
              </Button>
            </div>
            {urlError && (
              <p role="alert" className="text-xs text-danger-700 font-medium">
                {urlError}
              </p>
            )}
            <p className="text-[11px] text-quiet">
              Works instantly for any public GitHub repo with no GitHub App setup needed.
            </p>
          </form>
        )}

        {availableRepos.length === 0 ? (
          <div className="py-5 text-center space-y-1.5 border-t border-[var(--ga-hairline)]">
            <p className="text-xs font-medium text-ink">
              Want to scan private repositories?
            </p>
            <p className="text-xs text-quiet">
              Use &ldquo;Private Repos (GitHub App)&rdquo; below to grant access to private org or personal repos.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--ga-hairline)] border border-[var(--ga-hairline)] rounded-[2px]">
          {availableRepos.map((repo) => (
            <div
              key={repo.githubId}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-ink">
                    {repo.fullName}
                  </span>
                  {repo.language && <Badge variant="neutral">{repo.language}</Badge>}
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-quiet">
                    {repo.isPrivate ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      <Globe className="h-3 w-3" />
                    )}
                    {repo.isPrivate ? 'private' : 'public'}
                  </span>
                </div>
                <p className="text-xs text-body">{repo.description}</p>
                <p className="inline-flex items-center gap-1 font-mono text-[11px] text-quiet">
                  <GitBranch className="h-3 w-3" /> {repo.defaultBranch}
                </p>
              </div>

              <Button
                variant="primary"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => {
                  void onConnect(repo.githubId);
                  onClose();
                }}
              >
                Connect &amp; Index
              </Button>
            </div>
          ))}
          </div>
        )}
      </div>
    </Modal>
  );
};
