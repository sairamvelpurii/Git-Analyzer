"""Retrieval-Augmented Generation (RAG) pipeline for codebase Q&A."""

from __future__ import annotations

import re
import time
from collections.abc import AsyncIterator
from typing import Any

from app.core.config import Settings, get_settings
from app.models.query import CitationItem, QueryRequest, QueryResponse
from app.prompts.rag_qa import (
    RAG_SYSTEM_PROMPT,
    build_rag_user_prompt,
    sanitize_untrusted_text,
)
from app.services.embeddings import EmbeddingProvider, get_embedding_provider
from app.services.llm_provider import LLMProvider, get_llm_provider
from app.services.retrieval import QdrantVectorStore, get_vector_store

MAX_CONTEXT_CHARS = 14000  # ~3,500-4,000 tokens conservative budget for local models

_IDENTIFIER_PATTERN = re.compile(
    r"\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[A-Z][a-zA-Z0-9]{2,}|[a-z]+_[a-z0-9_]+|[A-Za-z0-9_.-]+\.(?:py|ts|tsx|js|jsx|go|java|rs))\b"
)


def _extract_code_identifiers(question: str) -> list[str]:
    """Extract likely symbol names and file references from a natural-language question."""
    stop = {"JavaScript", "TypeScript", "Python", "GitHub", "Express", "React", "Qdrant", "MongoDB"}
    found: list[str] = []
    seen: set[str] = set()
    for match in _IDENTIFIER_PATTERN.findall(question):
        if match in stop or len(match) < 3:
            continue
        low = match.lower()
        if low not in seen:
            seen.add(low)
            found.append(match)
    return found[:6]


def hybrid_rerank_hits(
    question: str,
    dense_hits: list[dict[str, Any]],
    symbol_hits: list[dict[str, Any]],
    top_k: int,
) -> list[dict[str, Any]]:
    """Fuse dense cosine matches with exact AST symbol/path traces and apply identifier boost."""
    identifiers = [ident.lower() for ident in _extract_code_identifiers(question)]
    by_id: dict[str, dict[str, Any]] = {}

    for hit in [*dense_hits, *symbol_hits]:
        key = str(
            hit.get("id")
            or f"{hit.get('file_path')}:{hit.get('start_line')}:{hit.get('end_line')}"
        )
        base_score = float(hit.get("score", 0.0))
        sym = str(hit.get("symbol_name") or "").lower()
        fpath = str(hit.get("file_path") or "").lower()

        boost = 0.0
        for ident in identifiers:
            if sym and sym == ident:
                boost = max(boost, 0.25)
            elif sym and ident in sym:
                boost = max(boost, 0.14)
            elif fpath and ident in fpath:
                boost = max(boost, 0.12)

        final_score = round(min(1.0, base_score + boost), 4)
        existing = by_id.get(key)
        if existing is None or final_score > float(existing.get("score", 0.0)):
            merged = dict(hit)
            merged["score"] = final_score
            by_id[key] = merged

    ranked = sorted(by_id.values(), key=lambda h: float(h.get("score", 0.0)), reverse=True)
    return ranked[: max(top_k, len(ranked))]


def _estimate_chars(text: str) -> int:
    return len(text)


def _deduplicate_hits(hits: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop heavily overlapping chunks from the same file to keep context diverse."""
    sorted_hits = sorted(hits, key=lambda item: float(item.get("score", 0.0)), reverse=True)
    kept: list[dict[str, Any]] = []

    for candidate in sorted_hits:
        cand_path = candidate.get("file_path", "")
        c_start = int(candidate.get("start_line", 1))
        c_end = int(candidate.get("end_line", 1))

        overlaps = False
        for existing in kept:
            if existing.get("file_path") != cand_path:
                continue
            e_start = int(existing.get("start_line", 1))
            e_end = int(existing.get("end_line", 1))
            overlap_lines = min(c_end, e_end) - max(c_start, e_start) + 1
            cand_len = max(1, c_end - c_start + 1)
            if overlap_lines > 0 and (overlap_lines / cand_len) >= 0.5:
                overlaps = True
                break

        if not overlaps:
            kept.append(candidate)

    return kept


def _format_delimited_context(
    hits: list[dict[str, Any]],
    max_chars: int = MAX_CONTEXT_CHARS,
) -> tuple[str, list[dict[str, Any]]]:
    """Wrap deduplicated code chunks in `<code_chunk>` XML blocks within token/char budget."""
    unique_hits = _deduplicate_hits(hits)
    blocks: list[str] = []
    selected: list[dict[str, Any]] = []
    used_chars = 0

    for hit in unique_hits:
        file_path = sanitize_untrusted_text(str(hit.get("file_path", "")))
        language = str(hit.get("language", "text"))
        symbol = sanitize_untrusted_text(str(hit.get("symbol_name") or "block"))
        start_line = int(hit.get("start_line", 1))
        end_line = int(hit.get("end_line", 1))
        content = sanitize_untrusted_text(str(hit.get("content", "")).rstrip())

        block = (
            f'<code_chunk file="{file_path}" lines="{start_line}-{end_line}" '
            f'language="{language}" symbol="{symbol}">\n'
            f"{content}\n"
            f"</code_chunk>"
        )
        if selected and (used_chars + _estimate_chars(block)) > max_chars:
            continue
        blocks.append(block)
        selected.append(hit)
        used_chars += _estimate_chars(block)

    if not blocks:
        return "(No matching code chunks were retrieved for this repository.)", []

    return "\n\n".join(blocks), selected


def _build_grounded_citations(selected_hits: list[dict[str, Any]]) -> list[CitationItem]:
    """Construct verified citations directly from retrieved Qdrant chunk payloads."""
    citations: list[CitationItem] = []
    for hit in selected_hits[:5]:
        raw_content = str(hit.get("content", ""))
        snippet = raw_content[:360] + ("..." if len(raw_content) > 360 else "")
        citations.append(
            CitationItem(
                file_path=str(hit.get("file_path", "")),
                symbol_name=hit.get("symbol_name"),
                start_line=max(1, int(hit.get("start_line", 1))),
                end_line=max(1, int(hit.get("end_line", 1))),
                score=max(0.0, min(1.0, float(hit.get("score", 0.0)))),
                branch=hit.get("branch"),
                snippet=snippet,
            )
        )
    return citations


class RagPipeline:
    """Orchestrates query embedding -> Qdrant filtered search -> delimited prompt -> LLM."""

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

    def _resolve_llm(self, request: QueryRequest) -> LLMProvider:
        if self._explicit_llm is not None:
            return self._explicit_llm
        return get_llm_provider(
            settings=self.settings,
            provider_override=request.llm_provider,
            model_override=request.llm_model,
        )

    def retrieve_context_with_trace(
        self, request: QueryRequest
    ) -> tuple[str, list[CitationItem], str, list[str]]:
        """Execute multi-step retrieval (`planner -> retriever -> symbol_tracer -> verifier`)."""
        trace: list[str] = ["planner", "retriever"]
        identifiers = _extract_code_identifiers(request.question)

        query_vector = self.embedder.embed_query(request.question)
        dense_hits = self.store.search(
            repository_id=request.repository_id,
            user_id=request.user_id,
            query_vector=query_vector,
            top_k=request.top_k,
            branch=request.branch,
        )

        hits = dense_hits
        if request.rag_mode == "agentic":
            top_score = max((float(h.get("score", 0.0)) for h in dense_hits), default=0.0)
            needs_symbol_trace = bool(identifiers) or top_score < 0.55 or len(dense_hits) < 2
            if needs_symbol_trace:
                trace.append("symbol_tracer")
                trace_terms = identifiers or [
                    w for w in re.findall(r"[A-Za-z0-9_]{4,}", request.question)
                ][:4]
                symbol_hits = self.store.get_chunks_by_symbol_or_path(
                    repository_id=request.repository_id,
                    user_id=request.user_id,
                    identifiers=trace_terms,
                    branch=request.branch,
                    limit=max(4, request.top_k),
                )
                hits = hybrid_rerank_hits(
                    question=request.question,
                    dense_hits=dense_hits,
                    symbol_hits=symbol_hits,
                    top_k=request.top_k,
                )

        trace.append("verifier")
        context_xml, selected = _format_delimited_context(hits)
        citations = _build_grounded_citations(selected)
        prompt = build_rag_user_prompt(
            repository_name=request.repository_name,
            question=request.question,
            context_xml=context_xml,
            history=request.history,
        )
        return prompt, citations, context_xml, trace

    def retrieve_context(
        self, request: QueryRequest
    ) -> tuple[str, list[CitationItem], str]:
        """Backwards-compatible context helper returning `(prompt, citations, context_xml)`."""
        prompt, citations, context_xml, _ = self.retrieve_context_with_trace(request)
        return prompt, citations, context_xml

    async def answer(self, request: QueryRequest) -> QueryResponse:
        """Execute full RAG Q&A round-trip and return grounded answer + citations."""
        start = time.perf_counter()
        prompt, citations, _, trace = self.retrieve_context_with_trace(request)
        llm = self._resolve_llm(request)

        if not citations:
            answer_text = (
                "I don't have enough context from the indexed repository files to answer "
                "that completely. Make sure the repository has finished indexing and contains "
                "files related to your question."
            )
        else:
            trace.append("synthesizer")
            answer_text = await llm.generate(prompt=prompt, system_prompt=RAG_SYSTEM_PROMPT)

        latency_ms = max(0, int((time.perf_counter() - start) * 1000))
        return QueryResponse(
            answer=answer_text,
            citations=citations,
            provider=llm.provider_name,
            model=llm.model_name,
            latency_ms=latency_ms,
            agent_trace=trace,
        )

    async def stream_answer(self, request: QueryRequest) -> AsyncIterator[dict[str, Any]]:
        """Yield incremental token events followed by a final citations payload."""
        start = time.perf_counter()
        prompt, citations, _, trace = self.retrieve_context_with_trace(request)
        llm = self._resolve_llm(request)

        if not citations:
            fallback = (
                "I don't have enough context from the indexed repository files to answer "
                "that completely."
            )
            yield {"event": "token", "text": fallback}
            yield {
                "event": "done",
                "citations": [],
                "provider": llm.provider_name,
                "model": llm.model_name,
                "latency_ms": max(0, int((time.perf_counter() - start) * 1000)),
                "agent_trace": trace,
            }
            return

        trace.append("synthesizer")
        async for token in llm.stream(prompt=prompt, system_prompt=RAG_SYSTEM_PROMPT):
            yield {"event": "token", "text": token}

        yield {
            "event": "done",
            "citations": [c.model_dump() for c in citations],
            "provider": llm.provider_name,
            "model": llm.model_name,
            "latency_ms": max(0, int((time.perf_counter() - start) * 1000)),
            "agent_trace": trace,
        }
