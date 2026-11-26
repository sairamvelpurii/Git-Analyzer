import React from 'react';
import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen } from 'lucide-react';
import type { FileTreeNode } from '@/types';
import { cn } from '@/utils/cn';

export interface FileTreeProps {
  nodes: FileTreeNode[];
  selectedPath?: string;
  expandedPaths: Set<string>;
  onToggleExpand: (path: string) => void;
  onSelectFile: (path: string) => void;
}

/**
 * FileTree Component
 *
 * Renders a recursive directory structure for inspecting repository files.
 * Highlights the active file selected directly or navigated via an AI citation link.
 */
export const FileTree: React.FC<FileTreeProps> = ({
  nodes,
  selectedPath,
  expandedPaths,
  onToggleExpand,
  onSelectFile,
}) => {
  const renderNode = (node: FileTreeNode, depth: number): React.ReactNode => {
    const isDir = node.type === 'directory';
    const isExpanded = expandedPaths.has(node.path);
    const isSelected = selectedPath === node.path;

    return (
      <div key={node.path} role="treeitem" aria-expanded={isDir ? isExpanded : undefined}>
        <button
          type="button"
          onClick={() => (isDir ? onToggleExpand(node.path) : onSelectFile(node.path))}
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
          className={cn(
            'w-full flex items-center gap-2 py-1.5 pr-3 text-left font-mono text-[13px] rounded-[2px] transition-colors cursor-pointer',
            isSelected
              ? 'bg-primary-50 text-primary-700 font-semibold border-l-2 border-primary-600'
              : 'text-body hover:bg-stone hover:text-ink',
          )}
        >
          {isDir ? (
            <>
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-quiet shrink-0" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-quiet shrink-0" />
              )}
              {isExpanded ? (
                <FolderOpen className="h-3.5 w-3.5 text-ink shrink-0" />
              ) : (
                <Folder className="h-3.5 w-3.5 text-quiet shrink-0" />
              )}
            </>
          ) : (
            <>
              <span className="w-3.5 shrink-0" />
              <FileCode2 className="h-3.5 w-3.5 text-primary-700 shrink-0" />
            </>
          )}

          <span className="truncate">{node.name}</span>
        </button>

        {isDir && isExpanded && node.children && (
          <div role="group">
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div role="tree" aria-label="Repository files" className="space-y-0.5 py-1">
      {nodes.map((node) => renderNode(node, 0))}
    </div>
  );
};
