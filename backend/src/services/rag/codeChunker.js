import path from 'node:path';

/**
 * Code-Aware Chunker (`codeChunker.js`)
 *
 * Splits source files along syntactic boundaries (functions, classes, Python defs,
 * Markdown headings) rather than arbitrary character counts, preserving exact
 * 1-based `startLine` and `endLine` numbers for verifiable RAG source citations.
 */

const BRACE_LANGUAGES = new Set([
  'javascript',
  'typescript',
  'java',
  'cpp',
  'c',
  'csharp',
  'go',
  'rust',
]);

const BRACE_DECL_PATTERNS = [
  {
    type: 'class',
    regex: /^\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/,
  },
  {
    type: 'function',
    regex: /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\*?\s+([A-Za-z_][A-Za-z0-9_]*)/,
  },
  {
    type: 'function',
    regex:
      /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>/,
  },
  {
    type: 'function',
    regex: /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s+)?function/,
  },
  {
    type: 'method',
    regex:
      /^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:[A-Za-z0-9_<>\[\]]+\s+)+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{/,
  },
];

function sliceLines(lines, startLine, endLine) {
  return lines.slice(Math.max(0, startLine - 1), Math.min(lines.length, endLine)).join('\n');
}

function makeChunk({ filePath, language, chunkType, symbolName, startLine, endLine, content }) {
  return {
    chunkId: `${filePath}:${startLine}-${endLine}`,
    filePath,
    language,
    chunkType,
    symbolName: symbolName || null,
    startLine,
    endLine,
    content,
  };
}

function splitLargeBlock({
  lines,
  filePath,
  language,
  chunkType,
  symbolName,
  startLine,
  endLine,
  maxChunkLines,
  overlapLines,
}) {
  const totalLines = endLine - startLine + 1;
  if (totalLines <= maxChunkLines) {
    const content = sliceLines(lines, startLine, endLine);
    if (!content.trim()) return [];
    return [makeChunk({ filePath, language, chunkType, symbolName, startLine, endLine, content })];
  }

  const step = Math.max(1, maxChunkLines - overlapLines);
  const chunks = [];
  let cursor = startLine;

  while (cursor <= endLine) {
    const windowEnd = Math.min(endLine, cursor + maxChunkLines - 1);
    const content = sliceLines(lines, cursor, windowEnd);
    if (content.trim()) {
      chunks.push(
        makeChunk({
          filePath,
          language,
          chunkType,
          symbolName,
          startLine: cursor,
          endLine: windowEnd,
          content,
        }),
      );
    }
    if (windowEnd === endLine) break;
    cursor += step;
  }

  return chunks;
}

function chunkSlidingWindow(lines, filePath, language, maxChunkLines, overlapLines) {
  if (lines.length === 0) return [];
  return splitLargeBlock({
    lines,
    filePath,
    language,
    chunkType: 'sliding_window',
    symbolName: null,
    startLine: 1,
    endLine: lines.length,
    maxChunkLines,
    overlapLines,
  });
}

function collectLeftoverBlocks(lines, covered, filePath, language, maxChunkLines, overlapLines) {
  const chunks = [];
  let runStart = null;
  const stem = path.posix.parse(filePath).name;

  for (let lineNo = 1; lineNo <= lines.length; lineNo += 1) {
    if (!covered.has(lineNo) && lines[lineNo - 1].trim()) {
      if (runStart === null) runStart = lineNo;
    } else if (runStart !== null) {
      chunks.push(
        ...splitLargeBlock({
          lines,
          filePath,
          language,
          chunkType: 'module_block',
          symbolName: stem,
          startLine: runStart,
          endLine: lineNo - 1,
          maxChunkLines,
          overlapLines,
        }),
      );
      runStart = null;
    }
  }

  if (runStart !== null) {
    chunks.push(
      ...splitLargeBlock({
        lines,
        filePath,
        language,
        chunkType: 'module_block',
        symbolName: stem,
        startLine: runStart,
        endLine: lines.length,
        maxChunkLines,
        overlapLines,
      }),
    );
  }

  return chunks;
}

function chunkBraceLanguage(lines, filePath, language, maxChunkLines, overlapLines) {
  const chunks = [];
  const covered = new Set();
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx];
    let matched = null;
    for (const pattern of BRACE_DECL_PATTERNS) {
      const m = line.match(pattern.regex);
      if (m) {
        matched = { symbolName: m[1], chunkType: pattern.type };
        break;
      }
    }

    if (!matched) {
      idx += 1;
      continue;
    }

    const startLine = idx + 1;
    let braceDepth = 0;
    let sawOpeningBrace = false;
    let endIdx = idx;

    while (endIdx < lines.length) {
      const current = lines[endIdx];
      const codePart = current.split('//', 1)[0];
      const opens = (codePart.match(/\{/g) || []).length;
      const closes = (codePart.match(/\}/g) || []).length;
      if (opens > 0) sawOpeningBrace = true;
      braceDepth += opens - closes;

      if (sawOpeningBrace && braceDepth <= 0) break;
      if (!sawOpeningBrace && endIdx > idx && current.trim() === '') {
        endIdx -= 1;
        break;
      }
      endIdx += 1;
    }

    const endLine = Math.min(lines.length, endIdx + 1);
    for (let ln = startLine; ln <= endLine; ln += 1) covered.add(ln);

    chunks.push(
      ...splitLargeBlock({
        lines,
        filePath,
        language,
        chunkType: matched.chunkType,
        symbolName: matched.symbolName,
        startLine,
        endLine,
        maxChunkLines,
        overlapLines,
      }),
    );

    idx = endLine;
  }

  if (chunks.length === 0) {
    return chunkSlidingWindow(lines, filePath, language, maxChunkLines, overlapLines);
  }

  chunks.push(
    ...collectLeftoverBlocks(lines, covered, filePath, language, maxChunkLines, overlapLines),
  );
  chunks.sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
  return chunks;
}

function chunkPythonIndentation(lines, filePath, maxChunkLines, overlapLines) {
  const chunks = [];
  const covered = new Set();
  const declRegex = /^(\s*)(?:async\s+)?(def|class)\s+([A-Za-z_][A-Za-z0-9_]*)/;
  let idx = 0;

  while (idx < lines.length) {
    const match = lines[idx].match(declRegex);
    if (!match) {
      idx += 1;
      continue;
    }

    const baseIndent = match[1].length;
    const chunkType = match[2] === 'class' ? 'class' : baseIndent > 0 ? 'method' : 'function';
    const symbolName = match[3];

    // Include adjacent Python @decorators immediately above declaration
    let startIdx = idx;
    while (startIdx > 0 && lines[startIdx - 1].trim().startsWith('@')) {
      startIdx -= 1;
    }

    let endIdx = idx + 1;
    while (endIdx < lines.length) {
      const nextLine = lines[endIdx];
      const trimmed = nextLine.trim();
      if (trimmed && !trimmed.startsWith('#')) {
        const nextIndent = nextLine.match(/^(\s*)/)[1].length;
        if (nextIndent <= baseIndent) break;
      }
      endIdx += 1;
    }

    // Trim trailing blank lines from the block
    let lastNonEmpty = endIdx - 1;
    while (lastNonEmpty > startIdx && !lines[lastNonEmpty].trim()) {
      lastNonEmpty -= 1;
    }

    const startLine = startIdx + 1;
    const endLine = lastNonEmpty + 1;
    for (let ln = startLine; ln <= endLine; ln += 1) covered.add(ln);

    chunks.push(
      ...splitLargeBlock({
        lines,
        filePath,
        language: 'python',
        chunkType,
        symbolName,
        startLine,
        endLine,
        maxChunkLines,
        overlapLines,
      }),
    );

    idx = lastNonEmpty + 1;
  }

  if (chunks.length === 0) {
    return chunkSlidingWindow(lines, filePath, 'python', maxChunkLines, overlapLines);
  }

  chunks.push(
    ...collectLeftoverBlocks(lines, covered, filePath, 'python', maxChunkLines, overlapLines),
  );
  chunks.sort((a, b) => a.startLine - b.startLine || a.endLine - b.endLine);
  return chunks;
}

function chunkMarkdown(lines, filePath, maxChunkLines, overlapLines) {
  const headingRegex = /^(#{1,3})\s+(.+?)\s*$/;
  const sections = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(headingRegex);
    if (m) sections.push({ startLine: i + 1, title: m[2] });
  }

  if (sections.length === 0) {
    return chunkSlidingWindow(lines, filePath, 'markdown', maxChunkLines, overlapLines);
  }

  const chunks = [];
  if (sections[0].startLine > 1) {
    chunks.push(
      ...splitLargeBlock({
        lines,
        filePath,
        language: 'markdown',
        chunkType: 'module_block',
        symbolName: 'preamble',
        startLine: 1,
        endLine: sections[0].startLine - 1,
        maxChunkLines,
        overlapLines,
      }),
    );
  }

  for (let pos = 0; pos < sections.length; pos += 1) {
    const startLine = sections[pos].startLine;
    const endLine = pos + 1 < sections.length ? sections[pos + 1].startLine - 1 : lines.length;
    chunks.push(
      ...splitLargeBlock({
        lines,
        filePath,
        language: 'markdown',
        chunkType: 'module_block',
        symbolName: sections[pos].title.slice(0, 120),
        startLine,
        endLine,
        maxChunkLines,
        overlapLines,
      }),
    );
  }

  return chunks;
}

/**
 * Splits a repository source file into line-accurate semantic chunks.
 */
export function chunkFile(
  filePath,
  content,
  language = 'text',
  { maxChunkLines = 120, overlapLines = 15 } = {},
) {
  if (!content || !content.trim()) return [];

  const resolvedLanguage = String(language || 'text').toLowerCase();
  const lines = content.split(/\r?\n/);

  if (resolvedLanguage === 'python') {
    return chunkPythonIndentation(lines, filePath, maxChunkLines, overlapLines);
  }
  if (BRACE_LANGUAGES.has(resolvedLanguage)) {
    return chunkBraceLanguage(lines, filePath, resolvedLanguage, maxChunkLines, overlapLines);
  }
  if (resolvedLanguage === 'markdown') {
    return chunkMarkdown(lines, filePath, maxChunkLines, overlapLines);
  }

  return chunkSlidingWindow(lines, filePath, resolvedLanguage, maxChunkLines, overlapLines);
}

/**
 * Formats chunk code with file path & symbol metadata before generating an embedding vector.
 */
export function formatChunkForEmbedding(chunk) {
  const symbol = chunk.symbolName || 'module';
  return (
    `File: ${chunk.filePath}\n` +
    `Language: ${chunk.language}\n` +
    `Symbol (${chunk.chunkType}): ${symbol}\n\n` +
    chunk.content
  );
}
