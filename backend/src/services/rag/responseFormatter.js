export const INSUFFICIENT_EVIDENCE_MESSAGE =
  "I couldn't find sufficient evidence in the indexed repository files to answer this question accurately. Try asking about files, functions, routes, or modules that exist in the repository.";

const MAX_SNIPPET_CHARS = 700;

function encodePathSegments(filePath) {
  return String(filePath || '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Build a direct clickable GitHub link pointing to the exact file and line range.
 */
export function buildGitHubCitationUrl({ fullName, branch = 'main', filePath, startLine, endLine }) {
  if (!fullName || !filePath) {
    return null;
  }
  const safeStart = Math.max(1, Number(startLine || 1));
  const safeEnd = Math.max(safeStart, Number(endLine || safeStart));
  const encodedPath = encodePathSegments(filePath);
  const lineFragment = safeStart === safeEnd ? `#L${safeStart}` : `#L${safeStart}-L${safeEnd}`;
  return `https://github.com/${fullName}/blob/${encodeURIComponent(branch)}/${encodedPath}${lineFragment}`;
}

/**
 * Format retrieved code chunks into grounded citation objects with GitHub deep links.
 */
export function formatSources(chunks, { fullName, defaultBranch = 'main' } = {}) {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    return [];
  }

  return chunks
    .filter((chunk) => chunk && chunk.filePath)
    .map((chunk) => {
      const startLine = Math.max(1, Number(chunk.startLine || 1));
      const endLine = Math.max(startLine, Number(chunk.endLine || startLine));
      const branch = chunk.branch || defaultBranch || 'main';
      const rawContent = String(chunk.content || '').trim();
      const snippet =
        rawContent.length > MAX_SNIPPET_CHARS
          ? `${rawContent.slice(0, MAX_SNIPPET_CHARS)}\n...`
          : rawContent;

      return {
        filePath: chunk.filePath,
        symbolName: chunk.symbolName || null,
        language: chunk.language || 'text',
        startLine,
        endLine,
        snippet,
        score: typeof chunk.score === 'number' ? Number(chunk.score.toFixed(4)) : null,
        githubUrl: buildGitHubCitationUrl({
          fullName,
          branch,
          filePath: chunk.filePath,
          startLine,
          endLine,
        }),
      };
    });
}

export function formatRagResponse({ answer, chunks, repository, modelUsed, providerUsed }) {
  const trimmedAnswer = String(answer || '').trim();
  const sources = formatSources(chunks, {
    fullName: repository?.fullName,
    defaultBranch: repository?.defaultBranch || 'main',
  });

  return {
    answer: trimmedAnswer || INSUFFICIENT_EVIDENCE_MESSAGE,
    sources,
    citations: sources,
    modelUsed: modelUsed || null,
    providerUsed: providerUsed || null,
  };
}
