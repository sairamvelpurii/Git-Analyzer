"""Repository indexing endpoints for chunking, embedding, and Qdrant storage."""

from __future__ import annotations

import logging
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import get_settings
from app.core.security import verify_internal_secret
from app.models.chunk import CodeChunk
from app.models.index import IndexRequest, IndexResponse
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


@router.post("/index", response_model=IndexResponse, status_code=status.HTTP_200_OK)
def index_repository(payload: IndexRequest) -> IndexResponse:
    """Chunk files, generate embeddings, and store vectors in Qdrant for one repo."""
    settings = get_settings()
    embedder = get_embedding_provider(settings)
    store = get_vector_store(settings)

    all_chunks: list[CodeChunk] = []
    for file_item in payload.files:
        file_chunks = chunk_file(
            file_path=file_item.path,
            content=file_item.content,
            language=file_item.language,
        )
        all_chunks.extend(file_chunks)

    if not all_chunks:
        store.delete_repository_vectors(
            repository_id=payload.repository_id,
            user_id=payload.user_id,
        )
        return IndexResponse(
            repository_id=payload.repository_id,
            files_processed=len(payload.files),
            chunks_created=0,
            collection=settings.qdrant_collection_name,
        )

    texts = [_format_chunk_for_embedding(chunk) for chunk in all_chunks]
    vectors = embedder.embed_texts(texts)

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


@router.delete("/index/{repository_id}", status_code=status.HTTP_200_OK)
def delete_repository_index(
    repository_id: str,
    user_id: str = Query(..., min_length=1),
) -> dict[str, object]:
    """Delete all Qdrant vectors owned by (repository_id, user_id)."""
    settings = get_settings()
    store = get_vector_store(settings)
    try:
        store.delete_repository_vectors(repository_id=repository_id, user_id=user_id)
    except Exception as exc:
        logger.exception("Failed to delete Qdrant vectors for repository %s", repository_id)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vector store error while deleting vectors: {exc}",
        ) from exc

    return {
        "deleted": True,
        "repository_id": repository_id,
    }
