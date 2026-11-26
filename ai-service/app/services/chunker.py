"""Code-aware text chunker for Python, JS/TS, Go, Java, Rust, and generic text.

Why code-aware chunking matters:
Splitting source files every N characters slices functions in half, separating a
function's signature/docstring from its implementation. By splitting along AST
or structural block boundaries and keeping exact 1-based line numbers, every
RAG citation points to real, readable lines in the repository.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path
from typing import Iterable

from app.models.chunk import ChunkType, CodeChunk

# Extension-to-language normalization map used when callers pass "text" or omit language
EXTENSION_LANGUAGE_MAP: dict[str, str] = {
    ".py": "python",
    ".js": "javascript",
    ".jsx": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".ts": "typescript",
    ".tsx": "typescript",
    ".go": "go",
    ".java": "java",
    ".rs": "rust",
    ".cs": "csharp",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".c": "c",
    ".h": "c",
    ".md": "markdown",
    ".mdx": "markdown",
    ".json": "json",
    ".yml": "yaml",
    ".yaml": "yaml",
    ".css": "css",
    ".html": "html",
    ".sh": "bash",
}

BRACE_LANGUAGES = {
    "javascript",
    "typescript",
    "go",
    "java",
    "rust",
    "csharp",
    "cpp",
    "c",
}

# Patterns matching common top-level declarations in C-like/brace languages
_BRACE_DECL_PATTERNS: list[tuple[re.Pattern[str], ChunkType]] = [
    (
        re.compile(
            r"^\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)"
        ),
        "class",
    ),
    (
        re.compile(
            r"^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\*?\s+([A-Za-z_][A-Za-z0-9_]*)"
        ),
        "function",
    ),
    (
        re.compile(
            r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>"
        ),
        "function",
    ),
    (
        re.compile(
            r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s+)?function"
        ),
        "function",
    ),
    (
        re.compile(
            r"^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z_][A-Za-z0-9_]*)"
        ),
        "function",
    ),
    (
        re.compile(
            r"^\s*(?:pub\s+)?(?:async\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)"
        ),
        "function",
    ),
    (
        re.compile(
            r"^\s*(?:pub\s+)?(?:struct|impl|interface|type)\s+([A-Za-z_][A-Za-z0-9_]*)"
        ),
        "class",
    ),
    (
        re.compile(
            r"^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:[A-Za-z0-9_<>\[\]]+\s+)+([A-Za-z_][A-Za-z0-9_]*)\s*\([^;]*\)\s*\{"
        ),
        "method",
    ),
]


def normalize_language(file_path: str, language: str | None = None) -> str:
    """Resolve a canonical language name from explicit metadata or file extension."""
    if language and language.lower() not in {"text", "unknown", ""}:
        return language.lower()
    suffix = Path(file_path).suffix.lower()
    return EXTENSION_LANGUAGE_MAP.get(suffix, "text")


def _slice_lines(lines: list[str], start_line: int, end_line: int) -> str:
    """Extract 1-based inclusive line range [start_line, end_line] from split lines."""
    start_idx = max(0, start_line - 1)
    end_idx = min(len(lines), end_line)
    return "\n".join(lines[start_idx:end_idx])


def _split_large_block(
    lines: list[str],
    file_path: str,
    language: str,
    chunk_type: ChunkType,
    symbol_name: str | None,
    start_line: int,
    end_line: int,
    max_chunk_lines: int,
    overlap_lines: int,
) -> list[CodeChunk]:
    """Subdivide an oversized AST/structural block using sliding windows."""
    total_lines = end_line - start_line + 1
    if total_lines <= max_chunk_lines:
        text = _slice_lines(lines, start_line, end_line)
        if not text.strip():
            return []
        return [
            CodeChunk(
                file_path=file_path,
                language=language,
                chunk_type=chunk_type,
                symbol_name=symbol_name,
                start_line=start_line,
                end_line=end_line,
                content=text,
            )
        ]

    step = max(1, max_chunk_lines - overlap_lines)
    chunks: list[CodeChunk] = []
    cursor = start_line
    while cursor <= end_line:
        window_end = min(end_line, cursor + max_chunk_lines - 1)
        text = _slice_lines(lines, cursor, window_end)
        if text.strip():
            chunks.append(
                CodeChunk(
                    file_path=file_path,
                    language=language,
                    chunk_type=chunk_type,
                    symbol_name=symbol_name,
                    start_line=cursor,
                    end_line=window_end,
                    content=text,
                )
            )
        if window_end == end_line:
            break
        cursor += step
    return chunks


def _chunk_sliding_window(
    lines: list[str],
    file_path: str,
    language: str,
    max_chunk_lines: int,
    overlap_lines: int,
) -> list[CodeChunk]:
    """Line-accurate sliding window fallback for config files or unparsed languages."""
    if not lines:
        return []
    return _split_large_block(
        lines=lines,
        file_path=file_path,
        language=language,
        chunk_type="sliding_window",
        symbol_name=None,
        start_line=1,
        end_line=len(lines),
        max_chunk_lines=max_chunk_lines,
        overlap_lines=overlap_lines,
    )


def _node_start_with_decorators(node: ast.AST) -> int:
    """Include Python @decorator lines in the symbol's start line when present."""
    decorators: Iterable[ast.expr] = getattr(node, "decorator_list", []) or []
    decorator_lines = [getattr(dec, "lineno", node.lineno) for dec in decorators]
    base_line = getattr(node, "lineno", 1)
    return min([base_line, *decorator_lines])


def _chunk_python_ast(
    lines: list[str],
    content: str,
    file_path: str,
    max_chunk_lines: int,
    overlap_lines: int,
) -> list[CodeChunk]:
    """Use Python's built-in AST parser to extract functions, classes, and methods."""
    try:
        tree = ast.parse(content)
    except SyntaxError:
        return _chunk_sliding_window(lines, file_path, "python", max_chunk_lines, overlap_lines)

    chunks: list[CodeChunk] = []
    covered_lines: set[int] = set()

    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            start = _node_start_with_decorators(node)
            end = getattr(node, "end_lineno", start) or start
            covered_lines.update(range(start, end + 1))
            chunks.extend(
                _split_large_block(
                    lines=lines,
                    file_path=file_path,
                    language="python",
                    chunk_type="function",
                    symbol_name=node.name,
                    start_line=start,
                    end_line=end,
                    max_chunk_lines=max_chunk_lines,
                    overlap_lines=overlap_lines,
                )
            )
        elif isinstance(node, ast.ClassDef):
            class_start = _node_start_with_decorators(node)
            class_end = getattr(node, "end_lineno", class_start) or class_start
            covered_lines.update(range(class_start, class_end + 1))

            # Keep small/medium classes intact; break oversized classes into methods
            if (class_end - class_start + 1) <= max_chunk_lines:
                chunks.extend(
                    _split_large_block(
                        lines=lines,
                        file_path=file_path,
                        language="python",
                        chunk_type="class",
                        symbol_name=node.name,
                        start_line=class_start,
                        end_line=class_end,
                        max_chunk_lines=max_chunk_lines,
                        overlap_lines=overlap_lines,
                    )
                )
            else:
                method_lines: set[int] = set()
                for item in node.body:
                    if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                        m_start = _node_start_with_decorators(item)
                        m_end = getattr(item, "end_lineno", m_start) or m_start
                        method_lines.update(range(m_start, m_end + 1))
                        chunks.extend(
                            _split_large_block(
                                lines=lines,
                                file_path=file_path,
                                language="python",
                                chunk_type="method",
                                symbol_name=f"{node.name}.{item.name}",
                                start_line=m_start,
                                end_line=m_end,
                                max_chunk_lines=max_chunk_lines,
                                overlap_lines=overlap_lines,
                            )
                        )
                # Preserve class docstring/attributes header if present
                header_end = min(method_lines) - 1 if method_lines else class_end
                if header_end >= class_start:
                    header_text = _slice_lines(lines, class_start, header_end)
                    if header_text.strip():
                        chunks.append(
                            CodeChunk(
                                file_path=file_path,
                                language="python",
                                chunk_type="class",
                                symbol_name=node.name,
                                start_line=class_start,
                                end_line=header_end,
                                content=header_text,
                            )
                        )

    # Group contiguous module-level statements (constants, router setup, exports)
    run_start: int | None = None
    for line_no in range(1, len(lines) + 1):
        if line_no not in covered_lines and lines[line_no - 1].strip():
            if run_start is None:
                run_start = line_no
        else:
            if run_start is not None:
                chunks.extend(
                    _split_large_block(
                        lines=lines,
                        file_path=file_path,
                        language="python",
                        chunk_type="module_block",
                        symbol_name=Path(file_path).stem,
                        start_line=run_start,
                        end_line=line_no - 1,
                        max_chunk_lines=max_chunk_lines,
                        overlap_lines=overlap_lines,
                    )
                )
                run_start = None
    if run_start is not None:
        chunks.extend(
            _split_large_block(
                lines=lines,
                file_path=file_path,
                language="python",
                chunk_type="module_block",
                symbol_name=Path(file_path).stem,
                start_line=run_start,
                end_line=len(lines),
                max_chunk_lines=max_chunk_lines,
                overlap_lines=overlap_lines,
            )
        )

    chunks.sort(key=lambda item: (item.start_line, item.end_line))
    return chunks


def _match_brace_declaration(line: str) -> tuple[str, ChunkType] | None:
    """Return (symbol_name, chunk_type) if line starts a known declaration."""
    for pattern, chunk_type in _BRACE_DECL_PATTERNS:
        match = pattern.match(line)
        if match:
            return match.group(1), chunk_type
    return None


def _chunk_brace_language(
    lines: list[str],
    file_path: str,
    language: str,
    max_chunk_lines: int,
    overlap_lines: int,
) -> list[CodeChunk]:
    """Heuristic structural chunker for JS, TS, Go, Java, Rust, and C-family code."""
    chunks: list[CodeChunk] = []
    covered: set[int] = set()
    idx = 0
    total = len(lines)

    while idx < total:
        line = lines[idx]
        matched = _match_brace_declaration(line)
        if not matched:
            idx += 1
            continue

        symbol_name, chunk_type = matched
        start_line = idx + 1

        # Scan forward until the opening '{' returns to brace depth 0
        brace_depth = 0
        saw_opening_brace = False
        end_idx = idx
        while end_idx < total:
            current = lines[end_idx]
            # Strip basic single-line comments before counting braces
            code_part = current.split("//", 1)[0]
            opens = code_part.count("{")
            closes = code_part.count("}")
            if opens > 0:
                saw_opening_brace = True
            brace_depth += opens - closes

            if saw_opening_brace and brace_depth <= 0:
                break
            # Single-line arrow expression without braces (e.g. const add = (a, b) => a + b;)
            if not saw_opening_brace and end_idx > idx and current.strip() == "":
                end_idx -= 1
                break
            end_idx += 1

        end_line = min(total, end_idx + 1)
        covered.update(range(start_line, end_line + 1))
        chunks.extend(
            _split_large_block(
                lines=lines,
                file_path=file_path,
                language=language,
                chunk_type=chunk_type,
                symbol_name=symbol_name,
                start_line=start_line,
                end_line=end_line,
                max_chunk_lines=max_chunk_lines,
                overlap_lines=overlap_lines,
            )
        )
        idx = end_line

    if not chunks:
        return _chunk_sliding_window(lines, file_path, language, max_chunk_lines, overlap_lines)

    # Collect leftover top-level module code (imports, route mounts, exports)
    run_start: int | None = None
    for line_no in range(1, total + 1):
        if line_no not in covered and lines[line_no - 1].strip():
            if run_start is None:
                run_start = line_no
        else:
            if run_start is not None:
                chunks.extend(
                    _split_large_block(
                        lines=lines,
                        file_path=file_path,
                        language=language,
                        chunk_type="module_block",
                        symbol_name=Path(file_path).stem,
                        start_line=run_start,
                        end_line=line_no - 1,
                        max_chunk_lines=max_chunk_lines,
                        overlap_lines=overlap_lines,
                    )
                )
                run_start = None
    if run_start is not None:
        chunks.extend(
            _split_large_block(
                lines=lines,
                file_path=file_path,
                language=language,
                chunk_type="module_block",
                symbol_name=Path(file_path).stem,
                start_line=run_start,
                end_line=total,
                max_chunk_lines=max_chunk_lines,
                overlap_lines=overlap_lines,
            )
        )

    chunks.sort(key=lambda item: (item.start_line, item.end_line))
    return chunks


def _chunk_markdown(
    lines: list[str],
    file_path: str,
    max_chunk_lines: int,
    overlap_lines: int,
) -> list[CodeChunk]:
    """Split Markdown documents by H1/H2/H3 section headings for clean doc Q&A."""
    heading_re = re.compile(r"^(#{1,3})\s+(.+?)\s*$")
    sections: list[tuple[int, str]] = []
    for idx, line in enumerate(lines, start=1):
        match = heading_re.match(line)
        if match:
            sections.append((idx, match.group(2)))

    if not sections:
        return _chunk_sliding_window(lines, file_path, "markdown", max_chunk_lines, overlap_lines)

    chunks: list[CodeChunk] = []
    if sections[0][0] > 1:
        chunks.extend(
            _split_large_block(
                lines=lines,
                file_path=file_path,
                language="markdown",
                chunk_type="module_block",
                symbol_name="preamble",
                start_line=1,
                end_line=sections[0][0] - 1,
                max_chunk_lines=max_chunk_lines,
                overlap_lines=overlap_lines,
            )
        )

    for pos, (start_line, title) in enumerate(sections):
        end_line = sections[pos + 1][0] - 1 if pos + 1 < len(sections) else len(lines)
        chunks.extend(
            _split_large_block(
                lines=lines,
                file_path=file_path,
                language="markdown",
                chunk_type="module_block",
                symbol_name=title[:120],
                start_line=start_line,
                end_line=end_line,
                max_chunk_lines=max_chunk_lines,
                overlap_lines=overlap_lines,
            )
        )
    return chunks


def chunk_file(
    file_path: str,
    content: str,
    language: str | None = None,
    max_chunk_lines: int = 120,
    overlap_lines: int = 15,
) -> list[CodeChunk]:
    """Split a source file into line-accurate semantic chunks ready for embedding."""
    if not content or not content.strip():
        return []

    resolved_language = normalize_language(file_path, language)
    lines = content.splitlines()

    if resolved_language == "python":
        return _chunk_python_ast(lines, content, file_path, max_chunk_lines, overlap_lines)
    if resolved_language in BRACE_LANGUAGES:
        return _chunk_brace_language(
            lines, file_path, resolved_language, max_chunk_lines, overlap_lines
        )
    if resolved_language == "markdown":
        return _chunk_markdown(lines, file_path, max_chunk_lines, overlap_lines)

    return _chunk_sliding_window(lines, file_path, resolved_language, max_chunk_lines, overlap_lines)
