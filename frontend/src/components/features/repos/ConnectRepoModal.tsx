import React from 'react';
import { GitBranch, Lock, Globe, Plus, ExternalLink } from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';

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
  installationId?: number | null;
  onInstallGitHubApp?: () => void;
}

export const ConnectRepoModal: React.FC<ConnectRepoModalProps> = ({
  isOpen,
  onClose,
  availableRepos,
  onConnect,
  installationId,
  onInstallGitHubApp,
}) => {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Connect GitHub Repository"
      description={
        installationId
          ? `Repositories shared with your GitHub App installation (#${installationId}).`
          : 'Connect your GitHub App so you can pick repositories to analyze.'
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
              Manage Access on GitHub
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
      {availableRepos.length === 0 ? (
        <div className="py-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            No additional repositories available right now.
          </p>
          <p className="text-xs text-quiet">
            Click &ldquo;Manage Access on GitHub&rdquo; to grant permission to more repositories.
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
    </Modal>
  );
};
