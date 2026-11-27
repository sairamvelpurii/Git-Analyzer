import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Code2, FileCode2, FolderTree, GitBranch, MessageSquareCode } from 'lucide-react';
import { Badge, Button, Card, CodeBlock, EmptyState, ErrorState, Input, Select, Tabs } from '@/components/ui';
import { FileTree } from '@/components/features/repos/FileTree';
import {
  useRepositories,
  useRepositoryBranches,
  useRepositorySymbols,
} from '@/hooks/useWorkspace';
import { repoService } from '@/services/repoService';
import { useAuthStore } from '@/stores/authStore';
import type { FileTreeNode } from '@/types';
import { DEMO_FILE_CONTENTS, DEMO_FILE_TREES } from '@/utils/mockData';

function flattenFilePaths(nodes: FileTreeNode[]): string[] {
  const paths: string[] = [];
  for (const node of nodes) {
    if (node.type === 'file') {
      paths.push(node.path);
    } else if (node.children) {
      paths.push(...flattenFilePaths(node.children));
    }
  }
  return paths;
}

/**
 * File Explorer Page (`/app/repos/:repoId/files`)
 *
 * Supports citation deep-linking via URL query parameters:
 * `?path=src/middleware/verifyWebhook.ts&start=6&end=26`
 */
export const FileExplorerPage: React.FC = () => {
  const { repoId } = useParams<{ repoId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isDemoMode = useAuthStore((s) => s.isDemoMode);
  const { repositories } = useRepositories();

  const repository = repositories.find((r) => r.id === repoId);
  const { branches } = useRepositoryBranches(repoId);
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [sidebarMode, setSidebarMode] = useState<'files' | 'symbols'>('files');

  const activeBranch = selectedBranch || repository?.defaultBranch || 'main';

  const liveTreeQuery = useQuery({
    queryKey: ['repo-file-tree', repoId, activeBranch],
    enabled: !isDemoMode && Boolean(repoId),
    queryFn: () => repoService.getFileTree(repoId!, activeBranch),
  });

  const tree = isDemoMode
    ? ((repoId && DEMO_FILE_TREES[repoId]) ||
        DEMO_FILE_TREES['674a1d108e12ab0012c34001'])
    : (liveTreeQuery.data?.tree ?? []);

  const flatFilePaths = useMemo(() => {
    if (isDemoMode) return Object.keys(DEMO_FILE_CONTENTS);
    return flattenFilePaths(tree);
  }, [isDemoMode, tree]);

  const defaultPath = isDemoMode
    ? 'src/middleware/verifyWebhook.ts'
    : (flatFilePaths[0] ?? '');
  const queryPath = searchParams.get('path') || defaultPath;
  const startParam = Number(searchParams.get('start') || 0);
  const endParam = Number(searchParams.get('end') || 0);

  const [filterText, setFilterText] = useState('');
  const { symbols } = useRepositorySymbols(
    repoId,
    sidebarMode === 'symbols' ? filterText : '',
    activeBranch,
  );
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    () => new Set(['src', 'src/middleware', 'src/services', 'src/routes']),
  );

  useEffect(() => {
    if (!queryPath) return;
    const parts = queryPath.split('/');
    if (parts.length <= 1) return;
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        next.add(acc);
      }
      return next;
    });
  }, [queryPath]);

  const liveFileQuery = useQuery({
    queryKey: ['repo-file-content', repoId, queryPath, activeBranch],
    enabled: !isDemoMode && Boolean(repoId && queryPath),
    queryFn: () => repoService.getFileContent(repoId!, queryPath, activeBranch),
  });

  const selectedFileData = isDemoMode
    ? (DEMO_FILE_CONTENTS[queryPath] ?? null)
    : (liveFileQuery.data ?? null);

  const highlightRange =
    startParam > 0 && endParam >= startParam
      ? { start: startParam, end: endParam }
      : undefined;

  const handleToggleExpand = (dirPath: string): void => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const handleSelectFile = (filePath: string): void => {
    setSearchParams({ path: filePath });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-mono text-xl font-bold text-ink">
            {repository?.fullName ?? 'Repository'} · Files
          </h1>
          <p className="text-xs text-quiet mt-0.5">
            Read-only file browser linked to AI citations and code line highlights.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {branches.length > 0 && (
            <div className="flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-quiet" />
              <div className="w-40">
                <Select
                  aria-label="Select repository branch"
                  value={activeBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  options={branches.map((b) => ({
                    value: b.name,
                    label: b.isIndexed ? `${b.name} (indexed)` : b.name,
                  }))}
                />
              </div>
            </div>
          )}

          <Link to={`/app/repos/${repoId}/chat`}>
            <Button variant="outline" size="sm" leftIcon={<MessageSquareCode className="h-3.5 w-3.5" />}>
              Ask AI about this repo
            </Button>
          </Link>
        </div>
      </div>

      <Tabs
        variant="underline"
        activeTab="files"
        onChange={(tab) => {
          if (tab === 'overview') navigate(`/app/repos/${repoId}`);
          if (tab === 'chat') navigate(`/app/repos/${repoId}/chat`);
          if (tab === 'pulls') navigate(`/app/repos/${repoId}/pulls`);
        }}
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'files', label: 'Files' },
          { id: 'chat', label: 'AI Chat' },
          { id: 'pulls', label: 'Pull Requests' },
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <Card padding="sm" className="lg:col-span-4 space-y-3">
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-stone border border-[var(--ga-hairline)] rounded-[2px]">
            <button
              type="button"
              onClick={() => setSidebarMode('files')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-mono rounded-[2px] cursor-pointer transition-colors ${
                sidebarMode === 'files'
                  ? 'bg-surface text-ink font-semibold border border-[var(--ga-border)]'
                  : 'text-quiet hover:text-ink'
              }`}
            >
              <FolderTree className="h-3.5 w-3.5" />
              Files
            </button>
            <button
              type="button"
              onClick={() => setSidebarMode('symbols')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-mono rounded-[2px] cursor-pointer transition-colors ${
                sidebarMode === 'symbols'
                  ? 'bg-surface text-ink font-semibold border border-[var(--ga-border)]'
                  : 'text-quiet hover:text-ink'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Symbols
            </button>
          </div>

          <Input
            placeholder={
              sidebarMode === 'symbols'
                ? 'Search function or class name...'
                : 'Filter file name...'
            }
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            aria-label={
              sidebarMode === 'symbols'
                ? 'Search repository symbols'
                : 'Filter repository files'
            }
          />

          <div className="max-h-[520px] overflow-y-auto border-t border-[var(--ga-hairline)] pt-2">
            {sidebarMode === 'symbols' ? (
              symbols.length === 0 ? (
                <p className="text-xs text-quiet px-2 py-4 text-center">
                  No indexed symbols found on <span className="font-mono">{activeBranch}</span>.
                </p>
              ) : (
                <div className="space-y-1">
                  {symbols.map((sym) => (
                    <button
                      key={`${sym.filePath}-${sym.symbolName}-${sym.startLine}`}
                      type="button"
                      onClick={() =>
                        setSearchParams({
                          path: sym.filePath,
                          start: String(sym.startLine),
                          end: String(sym.endLine),
                        })
                      }
                      className="w-full text-left px-2.5 py-2 hover:bg-stone rounded-[2px] cursor-pointer border-b border-[var(--ga-hairline)] last:border-b-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-ink truncate">
                          {sym.symbolName}
                        </span>
                        <Badge variant="neutral">{sym.chunkType}</Badge>
                      </div>
                      <p className="font-mono text-[11px] text-quiet truncate mt-0.5">
                        {sym.filePath}:{sym.startLine}-{sym.endLine}
                      </p>
                    </button>
                  ))}
                </div>
              )
            ) : filterText.trim() ? (
              <div className="space-y-1">
                {flatFilePaths
                  .filter((p) => p.toLowerCase().includes(filterText.toLowerCase()))
                  .map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSelectFile(p)}
                      className="w-full text-left px-2.5 py-1.5 font-mono text-xs text-ink hover:bg-stone rounded-[2px] cursor-pointer"
                    >
                      {p}
                    </button>
                  ))}
              </div>
            ) : (
              <FileTree
                nodes={tree}
                selectedPath={queryPath}
                expandedPaths={expandedPaths}
                onToggleExpand={handleToggleExpand}
                onSelectFile={handleSelectFile}
              />
            )}
          </div>
        </Card>

        <div className="lg:col-span-8">
          {!isDemoMode && (liveTreeQuery.isError || liveFileQuery.isError) ? (
            <ErrorState
              title="Unable to load repository file"
              errorCode="GITHUB_FETCH_ERROR"
              message={
                (liveFileQuery.error instanceof Error && liveFileQuery.error.message) ||
                (liveTreeQuery.error instanceof Error && liveTreeQuery.error.message) ||
                'Failed to fetch file content from GitHub.'
              }
              onRetry={() => {
                void liveTreeQuery.refetch();
                if (queryPath) void liveFileQuery.refetch();
              }}
            />
          ) : selectedFileData ? (
            <CodeBlock
              variant="fileViewer"
              filePath={queryPath}
              language={selectedFileData.language}
              code={selectedFileData.content}
              highlightRange={highlightRange}
            />
          ) : (
            <EmptyState
              icon={queryPath ? <FileCode2 className="h-6 w-6" /> : <FolderTree className="h-6 w-6" />}
              title={liveFileQuery.isLoading ? 'Loading file from GitHub...' : 'Select a file to inspect'}
              description="Choose any file from the tree on the left to view its contents and line numbers."
            />
          )}
        </div>
      </div>
    </div>
  );
};
