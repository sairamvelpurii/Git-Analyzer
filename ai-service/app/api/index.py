"""Repository indexing endpoints for chunking, embedding, and Qdrant storage."""

from __future__ import annotations

import logging
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import Settings, get_settings
from app.core.security import verify_internal_secret
from app.models.chunk import CodeChunk
from app.models.index import (
    IncrementalIndexRequest,
    IncrementalIndexResponse,
    IndexFileItem,
    IndexRequest,
    IndexResponse,
    RepositoryInsightsResponse,
    SymbolItem,
    SymbolSearchResponse,
)
from app.services.chunker import chunk_file
from app.services.embeddings import get_embedding_provider
from app.services.retrieval import get_vector_store

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1",
    tags=["indexing"],
    dependencies=[Depends(verify_internal_secret)],
)


def _format_chunk_for_embedding(chunk: CodeChunk) -> str:
    """Prefix chunk code with path/symbol metadata to boost symbol-name retrieval."""
    symbol = chunk.symbol_name or "module"
    return (
        f"File: {chunk.file_path}\n"
        f"Language: {chunk.language}\n"
        f"Symbol ({chunk.chunk_type}): {symbol}\n\n"
        f"{chunk.content}"
    )


def _chunk_and_embed_files(
    files: list[IndexFileItem],
    settings: Settings,
) -> tuple[list[CodeChunk], list[list[float]]]:
    """Chunk source files cleanly and batch-compute embeddings using configured provider."""
    all_chunks: list[CodeChunk] = []
    for file_item in files:
        all_chunks.extend(
            chunk_file(
                file_path=file_item.path,
                content=file_item.content,
                language=file_item.language,
            )
        )
    if not all_chunks:
        return [], []
    embedder = get_embedding_provider(settings)
    vectors = embedder.embed_texts([_format_chunk_for_embedding(chunk) for chunk in all_chunks])
    return all_chunks, vectors


@router.post("/index", response_model=IndexResponse, status_code=status.HTTP_200_OK)
def index_repository(payload: IndexRequest) -> IndexResponse:
    """Chunk files, generate embeddings, and replace all vectors for one repo."""
    settings = get_settings()
    store = get_vector_store(settings)
    all_chunks, vectors = _chunk_and_embed_files(payload.files, settings)

    if not all_chunks:
        store.delete_repository_vectors(
            repository_id=payload.repository_id,
            user_id=payload.user_id,
            branch=payload.branch,
        )
        return IndexResponse(
            repository_id=payload.repository_id,
            files_processed=len(payload.files),
            chunks_created=0,
            collection=settings.qdrant_collection_name,
        )

    try:
        stored_count = store.upsert_chunks(
            repository_id=payload.repository_id,
            user_id=payload.user_id,
            commit_sha=payload.commit_sha,
            branch=payload.branch,
            chunks=all_chunks,
            vectors=vectors,
            replace_existing=True,
        )
    except Exception as exc:
        logger.exception("Failed to store repository %s vectors in Qdrant", payload.repository_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error during indexing: {exc}",
        ) from exc

    return IndexResponse(
        repository_id=payload.repository_id,
        files_processed=len(payload.files),
        chunks_created=stored_count,
        collection=settings.qdrant_collection_name,
    )


@router.post(
    "/index/incremental",
    response_model=IncrementalIndexResponse,
    status_code=status.HTTP_200_OK,
)
def incremental_index_repository(payload: IncrementalIndexRequest) -> IncrementalIndexResponse:
    """Incrementally remove stale paths and re-embed only modified/added files."""
    settings = get_settings()
    store = get_vector_store(settings)

    paths_to_clear = list(
        dict.fromkeys(
            [*payload.removed_paths, *(item.path for item in payload.modified_files)]
        )
    )

    try:
        store.delete_files_vectors(
            repository_id=payload.repository_id,
            user_id=payload.user_id,
            file_paths=paths_to_clear,
            branch=payload.branch,
        )
        all_chunks, vectors = _chunk_and_embed_files(payload.modified_files, settings)
        upserted = 0
        if all_chunks:
            upserted = store.upsert_chunks(
                repository_id=payload.repository_id,
                user_id=payload.user_id,
                commit_sha=payload.commit_sha,
                branch=payload.branch,
                chunks=all_chunks,
                vectors=vectors,
                replace_existing=False,
            )
        total_chunks = store.count_repository_vectors(
            repository_id=payload.repository_id,
            user_id=payload.user_id,
        )
    except Exception as exc:
        logger.exception(
            "Incremental Qdrant update failed for repository %s",
            payload.repository_id,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error during incremental indexing: {exc}",
        ) from exc

    return IncrementalIndexResponse(
        repository_id=payload.repository_id,
        files_updated=len(payload.modified_files),
        files_removed=len(payload.removed_paths),
        chunks_upserted=upserted,
        total_chunks=total_chunks,
        collection=settings.qdrant_collection_name,
    )


@router.get("/symbols", response_model=SymbolSearchResponse, status_code=status.HTTP_200_OK)
def search_repository_symbols(
    repository_id: str = Query(..., min_length=1),
    user_id: str = Query(..., min_length=1),
    q: str = Query(default="", max_length=200),
    branch: str | None = Query(default=None),
    language: str | None = Query(default=None),
    chunk_type: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
) -> SymbolSearchResponse:
    """List or filter AST/brace-extracted symbols stored in Qdrant for one repository."""
    settings = get_settings()
    store = get_vector_store(settings)
    try:
        items = store.search_symbols(
            repository_id=repository_id,
            user_id=user_id,
            query=q,
            branch=branch,
            language=language,
            chunk_type=chunk_type,
            limit=limit,
        )
    except Exception as exc:
        logger.exception("Failed to search symbols for repository %s", repository_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error while searching symbols: {exc}",
        ) from exc

    return SymbolSearchResponse(
        repository_id=repository_id,
        query=q,
        total=len(items),
        symbols=[SymbolItem(**item) for item in items],
    )


@router.get("/index/{repository_id}/branches", status_code=status.HTTP_200_OK)
def list_repository_indexed_branches(
    repository_id: str,
    user_id: str = Query(..., min_length=1),
) -> dict[str, object]:
    """List distinct branches indexed in Qdrant for (repository_id, user_id)."""
    settings = get_settings()
    store = get_vector_store(settings)
    try:
        branches = store.list_indexed_branches(
            repository_id=repository_id,
            user_id=user_id,
        )
    except Exception as exc:
        logger.exception("Failed to list indexed branches for %s", repository_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error while listing branches: {exc}",
        ) from exc

    return {
        "repository_id": repository_id,
        "branches": branches,
    }


@router.get(
    "/index/{repository_id}/insights",
    response_model=RepositoryInsightsResponse,
    status_code=status.HTTP_200_OK,
)
def get_repository_insights(
    repository_id: str,
    user_id: str = Query(..., min_length=1),
    branch: str | None = Query(default=None),
) -> RepositoryInsightsResponse:
    """Return directory, language, and symbol breakdowns for one repository."""
    settings = get_settings()
    store = get_vector_store(settings)
    try:
        stats = store.get_repository_insights(
            repository_id=repository_id,
            user_id=user_id,
            branch=branch,
        )
    except Exception as exc:
        logger.exception("Failed to compute Qdrant insights for %s", repository_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error while computing insights: {exc}",
        ) from exc

    return RepositoryInsightsResponse(**stats)


@router.delete("/index/{repository_id}", status_code=status.HTTP_200_OK)
def delete_repository_index(
    repository_id: str,
    user_id: str = Query(..., min_length=1),
    branch: str | None = Query(default=None),
) -> dict[str, object]:
    """Delete Qdrant vectors owned by (repository_id, user_id), optionally scoped to one branch."""
    settings = get_settings()
    store = get_vector_store(settings)
    try:
        store.delete_repository_vectors(
            repository_id=repository_id,
            user_id=user_id,
            branch=branch,
        )
    except Exception as exc:
        logger.exception("Failed to delete Qdrant vectors for repository %s", repository_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error while deleting vectors: {exc}",
        ) from exc

    return {
        "deleted": True,
        "repository_id": repository_id,
        "branch": branch,
    }
