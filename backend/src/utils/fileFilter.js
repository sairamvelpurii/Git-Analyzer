import path from 'node:path';

/**
 * Repository File Filtering & Language Detection Utilities
 *
 * Prevents indexing binary assets, dependency folders, lockfiles, and giant
 * generated bundles so Qdrant stays clean, fast, and within free-tier memory budgets.
 */

export const MAX_INDEXABLE_FILE_BYTES = 200 * 1024; // 200 KB cap per file

const IGNORED_DIRECTORIES = [
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
  'vendor',
  '__pycache__',
  '.venv',
  'venv',
  '.pytest_cache',
  'target',
];

const IGNORED_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'poetry.lock',
  'cargo.lock',
  'composer.lock',
  'gemfile.lock',
  '.ds_store',
]);

const EXTENSION_TO_LANGUAGE = {
  '.js': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.jsx': 'javascript',
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.py': 'python',
  '.java': 'java',
  '.go': 'go',
  '.rs': 'rust',
  '.cpp': 'cpp',
  '.cc': 'cpp',
  '.c': 'c',
  '.h': 'c',
  '.hpp': 'cpp',
  '.rb': 'ruby',
  '.php': 'php',
  '.cs': 'csharp',
  '.swift': 'swift',
  '.kt': 'kotlin',
  '.scala': 'scala',
  '.sql': 'sql',
  '.md': 'markdown',
  '.html': 'html',
  '.htm': 'html',
  '.css': 'css',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.json': 'json',
  '.toml': 'toml',
  '.sh': 'bash',
};

/**
 * Prevents path traversal attacks (e.g., `../../etc/passwd` or absolute paths).
 */
export function isSafeRepoPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return false;
  if (filePath.startsWith('/') || filePath.startsWith('\\')) return false;
  const normalized = path.posix.normalize(filePath.replace(/\\/g, '/'));
  return !normalized.startsWith('..') && !normalized.includes('/../');
}

/**
 * Returns the programming language slug for a file path, or `null` if unsupported.
 */
export function detectLanguage(filePath) {
  const base = path.posix.basename(filePath).toLowerCase();
  if (base === 'dockerfile') return 'dockerfile';
  const ext = path.posix.extname(filePath).toLowerCase();
  return EXTENSION_TO_LANGUAGE[ext] || null;
}

/**
 * Returns `true` when a Git tree entry is a safe, supported source file for indexing.
 */
export function isIndexableFile(filePath, sizeBytes = 0) {
  if (!isSafeRepoPath(filePath)) return false;
  if (sizeBytes > MAX_INDEXABLE_FILE_BYTES) return false;

  const normalized = filePath.replace(/\\/g, '/');
  const segments = normalized.split('/');
  const filename = segments[segments.length - 1].toLowerCase();

  if (IGNORED_FILENAMES.has(filename)) return false;
  if (filename.endsWith('.min.js') || filename.endsWith('.min.css') || filename.endsWith('.map')) {
    return false;
  }

  for (const seg of segments.slice(0, -1)) {
    if (IGNORED_DIRECTORIES.includes(seg)) return false;
  }

  return detectLanguage(normalized) !== null;
}

/**
 * Converts a flat list of POSIX Git tree entries into a nested UI `FileTreeNode[]`.
 */
export function buildFileTree(entries) {
  const root = [];

  for (const entry of entries) {
    const parts = entry.path.split('/').filter(Boolean);
    let currentLevel = root;
    let currentPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isFile = i === parts.length - 1 && entry.type === 'blob';

      let existing = currentLevel.find((node) => node.name === part);
      if (!existing) {
        existing = {
          name: part,
          path: currentPath,
          type: isFile ? 'file' : 'directory',
          ...(isFile
            ? {
                language: detectLanguage(currentPath) || 'text',
                sizeBytes: entry.size ?? 0,
              }
            : { children: [] }),
        };
        currentLevel.push(existing);
      }

      if (!isFile && existing.children) {
        currentLevel = existing.children;
      }
    }
  }

  // Sort directories before files alphabetically
  const sortNodes = (nodes) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children) sortNodes(node.children);
    }
    return nodes;
  };

  return sortNodes(root);
}
