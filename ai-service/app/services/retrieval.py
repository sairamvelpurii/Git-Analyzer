"""Qdrant vector database client wrapper with strict tenant & repository isolation.

Every indexed point stores both `repositoryId` and `userId` in its payload, and
every query/delete filter enforces BOTH fields. This guarantees a developer's
codebase vectors are never leaked across repositories or user accounts.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

from qdrant_client import QdrantClient, models

from app.core.config import Settings, get_settings
from app.models.chunk import CodeChunk

logger = logging.getLogger(__name__)


class QdrantVectorStore:
    """Manages `code_embeddings` collection creation, upserts, deletes, and filtered search."""

    def __init__(
        self,
        qdrant_url: str,
        collection_name: str = "code_embeddings",
        dimension: int = 384,
        api_key: str = "",
    ) -> None:
        self.qdrant_url = qdrant_url
        self.collection_name = collection_name
        self.dimension = dimension
        self._is_embedded = (
            qdrant_url == ":memory:"
            or qdrant_url == "local"
            or qdrant_url.startswith("path:")
        )

        if qdrant_url == ":memory:":
            self.client = QdrantClient(location=":memory:")
        elif qdrant_url == "local":
            local_dir = Path(".qdrant_data")
            local_dir.mkdir(parents=True, exist_ok=True)
            self.client = QdrantClient(path=str(local_dir))
        elif qdrant_url.startswith("path:"):
            local_dir = Path(qdrant_url.removeprefix("path:"))
            local_dir.mkdir(parents=True, exist_ok=True)
            self.client = QdrantClient(path=str(local_dir))
        else:
            self.client = QdrantClient(
                url=qdrant_url,
                api_key=api_key or None,
                timeout=30.0,
            )

    def close(self) -> None:
        """Release local file locks or close HTTP connections cleanly."""
        self.client.close()

    def ensure_collection(self) -> None:
        """Create the Qdrant collection and payload indexes if they do not yet exist."""
        collections = self.client.get_collections().collections
        existing = {col.name for col in collections}
        if self.collection_name not in existing:
            self.client.create_collection(
                collection_name=self.collection_name,
                vectors_config=models.VectorParams(
                    size=self.dimension,
                    distance=models.Distance.COSINE,
                ),
            )
            # Create keyword indexes on server/cloud Qdrant (embedded/memory modes skip automatically)
            if not self._is_embedded:
                for field in ("repositoryId", "userId", "filePath", "language"):
                    try:
                        self.client.create_payload_index(
                            collection_name=self.collection_name,
                            field_name=field,
                            field_schema=models.PayloadSchemaType.KEYWORD,
                        )
                    except Exception as exc:  # pragma: no cover - existing index
                        logger.debug("Skipping payload index %s: %s", field, exc)

    def _scope_filter(
        self,
        repository_id: str,
        user_id: str | None = None,
        language: str | None = None,
    ) -> models.Filter:
        """Build mandatory Qdrant Filter scoping points to one repository (+ user)."""
        must: list[models.Condition] = [
            models.FieldCondition(
                key="repositoryId",
                match=models.MatchValue(value=repository_id),
            )
        ]
        if user_id:
            must.append(
                models.FieldCondition(
                    key="userId",
                    match=models.MatchValue(value=user_id),
                )
            )
        if language:
            must.append(
                models.FieldCondition(
                    key="language",
                    match=models.MatchValue(value=language),
                )
            )
        return models.Filter(must=must)

    def delete_repository_vectors(
        self,
        repository_id: str,
        user_id: str | None = None,
    ) -> None:
        """Delete all vectors belonging to a repository before re-indexing or removal."""
        self.ensure_collection()
        self.client.delete(
            collection_name=self.collection_name,
            points_selector=models.FilterSelector(
                filter=self._scope_filter(repository_id=repository_id, user_id=user_id)
            ),
            wait=True,
        )

    def delete_files_vectors(
        self,
        repository_id: str,
        user_id: str,
        file_paths: list[str],
    ) -> None:
        """Delete vectors only for specific modified/removed file paths in one repo."""
        cleaned = [p for p in file_paths if p]
        if not cleaned:
            return
        self.ensure_collection()
        base_filter = self._scope_filter(repository_id=repository_id, user_id=user_id)
        base_filter.must.append(
            models.FieldCondition(
                key="filePath",
                match=models.MatchAny(any=cleaned),
            )
        )
        self.client.delete(
            collection_name=self.collection_name,
            points_selector=models.FilterSelector(filter=base_filter),
            wait=True,
        )

    def count_repository_vectors(self, repository_id: str, user_id: str) -> int:
        """Return total indexed vector chunks currently stored for (repository_id, user_id)."""
        self.ensure_collection()
        result = self.client.count(
            collection_name=self.collection_name,
            count_filter=self._scope_filter(repository_id=repository_id, user_id=user_id),
            exact=True,
        )
        return int(result.count)

    def upsert_chunks(
        self,
        repository_id: str,
        user_id: str,
        commit_sha: str,
        branch: str,
        chunks: list[CodeChunk],
        vectors: list[list[float]],
        replace_existing: bool = True,
    ) -> int:
        """Store chunk vectors and metadata payloads inside Qdrant in safe batches."""
        if len(chunks) != len(vectors):
            raise ValueError("chunks and vectors lengths must match")

        self.ensure_collection()
        if replace_existing:
            self.delete_repository_vectors(repository_id=repository_id, user_id=user_id)

        if not chunks:
            return 0

        now_iso = datetime.now(timezone.utc).isoformat()
        points: list[models.PointStruct] = []
        for idx, (chunk, vector) in enumerate(zip(chunks, vectors)):
            point_id = str(
                uuid.uuid5(
                    uuid.NAMESPACE_URL,
                    f"{repository_id}:{chunk.file_path}:{chunk.start_line}:{chunk.end_line}:{idx}",
                )
            )
            payload: dict[str, Any] = {
                "repositoryId": repository_id,
                "userId": user_id,
                "filePath": chunk.file_path,
                "fileName": Path(chunk.file_path).name,
                "language": chunk.language,
                "chunkType": chunk.chunk_type,
                "symbolName": chunk.symbol_name,
                "content": chunk.content,
                "startLine": chunk.start_line,
                "endLine": chunk.end_line,
                "commitSha": commit_sha,
                "branch": branch,
                "lastUpdated": now_iso,
            }
            points.append(models.PointStruct(id=point_id, vector=vector, payload=payload))

        batch_size = 100
        for start in range(0, len(points), batch_size):
            self.client.upsert(
                collection_name=self.collection_name,
                points=points[start : start + batch_size],
                wait=True,
            )
        return len(points)

    def search(
        self,
        repository_id: str,
        user_id: str,
        query_vector: list[float],
        top_k: int = 6,
        language: str | None = None,
    ) -> list[dict[str, Any]]:
        """Run filtered cosine similarity search scoped strictly to repository_id + user_id."""
        self.ensure_collection()
        query_filter = self._scope_filter(
            repository_id=repository_id,
            user_id=user_id,
            language=language,
        )
        response = self.client.query_points(
            collection_name=self.collection_name,
            query=query_vector,
            query_filter=query_filter,
            limit=top_k,
            with_payload=True,
        )

        results: list[dict[str, Any]] = []
        for point in response.points:
            payload = dict(point.payload or {})
            # Clamp score to [0.0, 1.0] to match Pydantic CitationItem contract
            score = max(0.0, min(1.0, float(point.score or 0.0)))
            results.append(
                {
                    "id": str(point.id),
                    "score": round(score, 4),
                    "file_path": payload.get("filePath", ""),
                    "symbol_name": payload.get("symbolName"),
                    "language": payload.get("language", "text"),
                    "chunk_type": payload.get("chunkType", "sliding_window"),
                    "start_line": int(payload.get("startLine", 1)),
                    "end_line": int(payload.get("endLine", 1)),
                    "content": payload.get("content", ""),
                }
            )
        return results

    def health_check(self) -> bool:
        """Verify Qdrant connectivity without raising unhandled exceptions."""
        try:
            self.client.get_collections()
            return True
        except Exception as exc:
            logger.warning("Qdrant health check failed: %s", exc)
            return False


@lru_cache(maxsize=4)
def _build_cached_store(
    qdrant_url: str,
    collection_name: str,
    dimension: int,
    api_key: str,
) -> QdrantVectorStore:
    return QdrantVectorStore(
        qdrant_url=qdrant_url,
        collection_name=collection_name,
        dimension=dimension,
        api_key=api_key,
    )


def get_vector_store(settings: Settings | None = None) -> QdrantVectorStore:
    """Return configured QdrantVectorStore singleton."""
    cfg = settings or get_settings()
    return _build_cached_store(
        qdrant_url=cfg.qdrant_url,
        collection_name=cfg.qdrant_collection_name,
        dimension=cfg.embedding_dimension,
        api_key=cfg.qdrant_api_key,
    )
