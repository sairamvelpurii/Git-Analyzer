import { detectLanguage, isIndexableFile } from '../../utils/fileFilter.js';
import { logger } from '../../utils/logger.js';
import * as githubService from '../github.service.js';

/**
 * Repository Loader (`repositoryLoader.js`)
 *
 * Fetches a public GitHub repository's filtered source tree and downloads readable
 * file contents in bounded batches so ingestion stays within rate and memory limits.
 */

export const MAX_FILES_PER_INDEX_RUN = 150;
const DOWNLOAD_CONCURRENCY = 5;

export async function loadRepositorySourceFiles({
  owner,
  name,
  branch,
  ghClient = githubService,
  onProgress,
}) {
  const treeData = await ghClient.getRepositoryTree(owner, name, branch);
  const allIndexable = Array.isArray(treeData.indexableFiles)
    ? treeData.indexableFiles
    : (treeData.tree || []).filter((item) => isIndexableFile(item.path, item.size));
  const filesToFetch = allIndexable.slice(0, MAX_FILES_PER_INDEX_RUN);
  const totalFiles = filesToFetch.length;

  const loadedFiles = [];
  for (let i = 0; i < totalFiles; i += DOWNLOAD_CONCURRENCY) {
    const slice = filesToFetch.slice(i, i + DOWNLOAD_CONCURRENCY);
    const batch = await Promise.all(
      slice.map(async (item) => {
        try {
          const rawFile = await ghClient.getFileContent(owner, name, item.path, branch);
          const content = typeof rawFile === 'string' ? rawFile : rawFile?.content;
          const resolvedPath = (typeof rawFile === 'object' && rawFile?.path) || item.path;
          if (!content || content.trim().length === 0) return null;
          return {
            path: resolvedPath,
            language: detectLanguage(resolvedPath) || 'text',
            content,
          };
        } catch (err) {
          logger.warn('Skipping unreadable repository file during indexing', {
            path: item.path,
            error: err.message,
          });
          return null;
        }
      }),
    );

    for (const entry of batch) {
      if (entry) loadedFiles.push(entry);
    }

    const processedFiles = Math.min(totalFiles, i + slice.length);
    if (typeof onProgress === 'function') {
      await onProgress({ totalFiles, processedFiles });
    }
  }

  return {
    commitSha: treeData.commitSha,
    truncated: Boolean(treeData.truncated || allIndexable.length > MAX_FILES_PER_INDEX_RUN),
    totalDiscoveredFiles: allIndexable.length,
    files: loadedFiles,
  };
}
