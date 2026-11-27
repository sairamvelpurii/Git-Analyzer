"""Automated Pull Request analyzer combining unified diff parsing, Qdrant RAG, and LLM review."""

from __future__ import annotations

import json
import logging
import re
import time
from pathlib import Path
from typing import Any

from app.core.config import Settings, get_settings
from app.models.pr import (
    AnalyzePRRequest,
    AnalyzePRResponse,
    FindingCategory,
    PRChangedFile,
    PRFinding,
    RiskLevel,
    SeverityLevel,
)
from app.prompts.pr_review import (
    PR_REVIEW_SYSTEM_PROMPT,
    annotate_unified_diff,
    build_pr_review_prompt,
)
from app.services.embeddings import EmbeddingProvider, get_embedding_provider
from app.services.llm_provider import LLMProvider, LLMProviderError, get_llm_provider
from app.services.rag_pipeline import _format_delimited_context
from app.services.retrieval import QdrantVectorStore, get_vector_store

logger = logging.getLogger(__name__)

MAX_ANALYZABLE_FILES = 12
BINARY_EXTENSIONS = {
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".ico",
    ".svg",
    ".pdf",
    ".zip",
    ".tar",
    ".gz",
    ".woff",
    ".woff2",
    ".ttf",
    ".eot",
    ".wasm",
    ".exe",
    ".dll",
    ".so",
    ".dylib",
    ".pyc",
}
IGNORED_FILENAMES = {
    "package-lock.json",
    "yarn.lock",
    "pnpm-lock.yaml",
    "poetry.lock",
    "cargo.lock",
    "go.sum",
}

ALLOWED_SEVERITIES: set[str] = {"critical", "high", "medium", "low"}
ALLOWED_CATEGORIES: set[str] = {
    "security",
    "bug",
    "performance",
    "maintainability",
    "testing",
    "style",
}
ALLOWED_RISK_LEVELS: set[str] = {"low", "medium", "high", "critical"}


def _classify_pr_files(
    files: list[PRChangedFile],
) -> tuple[list[tuple[PRChangedFile, str]], list[tuple[str, str]]]:
    """Separate code diffs worth deep LLM analysis from binaries, lockfiles, and deletions."""
    sorted_files = sorted(
        files,
        key=lambda item: (item.additions + item.deletions),
        reverse=True,
    )

    analyzable: list[tuple[PRChangedFile, str]] = []
    skipped: list[tuple[str, str]] = []

    for item in sorted_files:
        suffix = Path(item.filename).suffix.lower()
        basename = Path(item.filename).name.lower()

        if suffix in BINARY_EXTENSIONS:
            skipped.append((item.filename, "binary asset"))
            continue
        if basename in IGNORED_FILENAMES or item.filename.endswith(".min.js"):
            skipped.append((item.filename, "lockfile / generated asset"))
            continue
        if item.status == "removed":
            skipped.append((item.filename, "deleted file"))
            continue
        if not item.patch:
            skipped.append((item.filename, "patch omitted / rename only"))
            continue
        if len(analyzable) >= MAX_ANALYZABLE_FILES:
            skipped.append((item.filename, "skipped beyond max files per review budget"))
            continue

        analyzable.append((item, annotate_unified_diff(item.patch)))

    return analyzable, skipped


def _extract_json_object(raw_text: str) -> dict[str, Any] | None:
    """Recover a JSON object even when local models wrap it in markdown fences or prose."""
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence_match:
        cleaned = fence_match.group(1)

    start_idx = cleaned.find("{")
    end_idx = cleaned.rfind("}")
    if start_idx == -1 or end_idx <= start_idx:
        return None

    candidate = cleaned[start_idx : end_idx + 1]
    try:
        parsed = json.loads(candidate)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _parse_review_response(
    raw_text: str,
    fallback_file: str,
    model_name: str,
    latency_ms: int,
) -> AnalyzePRResponse:
    """Validate and normalize structured PR JSON, recovering gracefully on malformed output."""
    parsed = _extract_json_object(raw_text)
    if parsed is None:
        logger.warning("LLM output for PR review was not valid JSON; using fallback summary.")
        safe_excerpt = raw_text.strip()[:900] or "Review completed without structured findings."
        return AnalyzePRResponse(
            summary=f"{safe_excerpt}\n\n(Note: Model returned unstructured text instead of JSON findings.)",
            overall_risk="low",
            findings=[],
            model=model_name,
            latency_ms=latency_ms,
        )

    raw_risk = str(parsed.get("overall_risk", "low")).lower().strip()
    overall_risk: RiskLevel = raw_risk if raw_risk in ALLOWED_RISK_LEVELS else "low"  # type: ignore[assignment]

    findings: list[PRFinding] = []
    for raw_item in parsed.get("findings") or []:
        if not isinstance(raw_item, dict):
            continue
        sev = str(raw_item.get("severity", "medium")).lower().strip()
        severity: SeverityLevel = sev if sev in ALLOWED_SEVERITIES else "medium"  # type: ignore[assignment]

        cat = str(raw_item.get("category", "maintainability")).lower().strip()
        category: FindingCategory = cat if cat in ALLOWED_CATEGORIES else "maintainability"  # type: ignore[assignment]

        line_val = raw_item.get("line", 1)
        try:
            line = max(1, int(line_val))
        except (TypeError, ValueError):
            line = 1

        end_line_raw = raw_item.get("end_line")
        end_line: int | None = None
        if end_line_raw is not None:
            try:
                end_line = max(line, int(end_line_raw))
            except (TypeError, ValueError):
                end_line = None

        conf_raw = raw_item.get("confidence", 0.75)
        try:
            confidence = max(0.0, min(1.0, float(conf_raw)))
        except (TypeError, ValueError):
            confidence = 0.75

        title = str(raw_item.get("title") or "Code review observation").strip()[:200]
        description = str(
            raw_item.get("description") or "Inspect this change carefully before merging."
        ).strip()[:2000]
        suggestion = str(raw_item.get("suggestion") or "").strip()[:2000]
        file_name = str(raw_item.get("file") or fallback_file).strip()[:300] or fallback_file

        findings.append(
            PRFinding(
                severity=severity,
                category=category,
                file=file_name,
                line=line,
                end_line=end_line,
                title=title,
                description=description,
                suggestion=suggestion,
                confidence=confidence,
            )
        )

    summary = str(parsed.get("summary") or "Pull request analysis completed.").strip()
    return AnalyzePRResponse(
        summary=summary,
        overall_risk=overall_risk,
        findings=findings,
        model=model_name,
        latency_ms=latency_ms,
    )


class PRAnalyzer:
    """Coordinates Qdrant context lookup + LLM structured review generation for a PR."""

    def __init__(
        self,
        settings: Settings | None = None,
        embedder: EmbeddingProvider | None = None,
        store: QdrantVectorStore | None = None,
        llm: LLMProvider | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.embedder = embedder or get_embedding_provider(self.settings)
        self.store = store or get_vector_store(self.settings)
        self._explicit_llm = llm

    def _resolve_llm(self, request: AnalyzePRRequest) -> LLMProvider:
        if self._explicit_llm is not None:
            return self._explicit_llm
        return get_llm_provider(
            settings=self.settings,
            provider_override=request.llm_provider,
            model_override=request.llm_model,
        )

    def _gather_context(
        self,
        request: AnalyzePRRequest,
        analyzable: list[tuple[PRChangedFile, str]],
    ) -> str:
        """Retrieve existing chunks from Qdrant for modified files so reviews know surrounding code."""
        if not analyzable:
            return "(No indexed code context retrieved.)"

        combined_hits: list[dict[str, Any]] = []
        for file_item, _patch in analyzable[:5]:
            query_text = f"{file_item.filename}\n{(file_item.patch or '')[:500]}"
            vec = self.embedder.embed_query(query_text)
            hits = self.store.search(
                repository_id=request.repository_id,
                user_id=request.user_id,
                query_vector=vec,
                top_k=3,
            )
            combined_hits.extend(hits)

        context_xml, _ = _format_delimited_context(combined_hits, max_chars=8000)
        return context_xml

    async def analyze(self, request: AnalyzePRRequest) -> AnalyzePRResponse:
        """Inspect a PR's diffs against repository context and produce structured findings."""
        start = time.perf_counter()
        llm = self._resolve_llm(request)
        analyzable, skipped = _classify_pr_files(request.files)

        if not analyzable:
            latency_ms = max(0, int((time.perf_counter() - start) * 1000))
            skipped_desc = ", ".join(name for name, _ in skipped[:5])
            return AnalyzePRResponse(
                summary=(
                    f"Pull Request #{request.pr_number} contains no analyzable source-code diffs "
                    f"(only skipped/binary/lockfile/deleted entries: {skipped_desc or 'none'})."
                ),
                overall_risk="low",
                findings=[],
                model=llm.model_name,
                latency_ms=latency_ms,
            )

        context_xml = self._gather_context(request, analyzable)
        prompt = build_pr_review_prompt(
            pr_number=request.pr_number,
            title=request.title,
            description=request.description,
            analyzable_files=analyzable,
            skipped_files=skipped,
            context_xml=context_xml,
        )

        raw_output = await llm.generate(
            prompt=prompt,
            system_prompt=PR_REVIEW_SYSTEM_PROMPT,
            temperature=0.1,
            max_tokens=3000,
        )
        if not raw_output.strip():
            raise LLMProviderError(
                f"LLM provider '{llm.provider_name}' ({llm.model_name}) returned an empty response."
            )
        latency_ms = max(0, int((time.perf_counter() - start) * 1000))
        fallback_file = analyzable[0][0].filename
        return _parse_review_response(raw_output, fallback_file, llm.model_name, latency_ms)
