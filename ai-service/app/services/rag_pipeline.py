"""Retrieval-Augmented Generation (RAG) pipeline for codebase Q&A."""

from __future__ import annotations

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

    def retrieve_context(
        self, request: QueryRequest
    ) -> tuple[str, list[CitationItem], str]:
        """Embed user query, retrieve repo+user-scoped Qdrant hits, and assemble prompt."""
        query_vector = self.embedder.embed_query(request.question)
        hits = self.store.search(
            repository_id=request.repository_id,
            user_id=request.user_id,
            query_vector=query_vector,
            top_k=request.top_k,
            branch=request.branch,
        )
        context_xml, selected = _format_delimited_context(hits)
        citations = _build_grounded_citations(selected)
        prompt = build_rag_user_prompt(
            repository_name=request.repository_name,
            question=request.question,
            context_xml=context_xml,
            history=request.history,
        )
        return prompt, citations, context_xml

    async def answer(self, request: QueryRequest) -> QueryResponse:
        """Execute full RAG Q&A round-trip and return grounded answer + citations."""
        start = time.perf_counter()
        prompt, citations, _ = self.retrieve_context(request)
        llm = self._resolve_llm(request)

        if not citations:
            answer_text = (
                "I don't have enough context from the indexed repository files to answer "
                "that completely. Make sure the repository has finished indexing and contains "
                "files related to your question."
            )
        else:
            answer_text = await llm.generate(prompt=prompt, system_prompt=RAG_SYSTEM_PROMPT)

        latency_ms = max(0, int((time.perf_counter() - start) * 1000))
        return QueryResponse(
            answer=answer_text,
            citations=citations,
            provider=llm.provider_name,
            model=llm.model_name,
            latency_ms=latency_ms,
        )

    async def stream_answer(self, request: QueryRequest) -> AsyncIterator[dict[str, Any]]:
        """Yield incremental token events followed by a final citations payload."""
        start = time.perf_counter()
        prompt, citations, _ = self.retrieve_context(request)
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
            }
            return

        async for token in llm.stream(prompt=prompt, system_prompt=RAG_SYSTEM_PROMPT):
            yield {"event": "token", "text": token}

        yield {
            "event": "done",
            "citations": [c.model_dump() for c in citations],
            "provider": llm.provider_name,
            "model": llm.model_name,
            "latency_ms": max(0, int((time.perf_counter() - start) * 1000)),
        }
