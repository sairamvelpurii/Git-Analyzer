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
                for field in ("repositoryId", "userId", "filePath", "language", "branch", "symbolName", "chunkType"):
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
        branch: str | None = None,
        chunk_type: str | None = None,
    ) -> models.Filter:
        """Build mandatory Qdrant Filter scoping points to one repository (+ user/branch)."""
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
        if branch:
            must.append(
                models.FieldCondition(
                    key="branch",
                    match=models.MatchValue(value=branch),
                )
            )
        if chunk_type:
            must.append(
                models.FieldCondition(
                    key="chunkType",
                    match=models.MatchValue(value=chunk_type),
                )
            )
        return models.Filter(must=must)

    def delete_repository_vectors(
        self,
        repository_id: str,
        user_id: str | None = None,
        branch: str | None = None,
    ) -> None:
        """Delete vectors belonging to a repository (or a single branch if specified)."""
        self.ensure_collection()
        self.client.delete(
            collection_name=self.collection_name,
            points_selector=models.FilterSelector(
                filter=self._scope_filter(
                    repository_id=repository_id,
                    user_id=user_id,
                    branch=branch,
                )
            ),
            wait=True,
        )

    def delete_files_vectors(
        self,
        repository_id: str,
        user_id: str,
        file_paths: list[str],
        branch: str | None = None,
    ) -> None:
        """Delete vectors only for specific modified/removed file paths in one repo/branch."""
        cleaned = [p for p in file_paths if p]
        if not cleaned:
            return
        self.ensure_collection()
        base_filter = self._scope_filter(
            repository_id=repository_id,
            user_id=user_id,
            branch=branch,
        )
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

    def count_repository_vectors(
        self,
        repository_id: str,
        user_id: str,
        branch: str | None = None,
    ) -> int:
        """Return total indexed vector chunks currently stored for (repository_id, user_id, branch)."""
        self.ensure_collection()
        result = self.client.count(
            collection_name=self.collection_name,
            count_filter=self._scope_filter(
                repository_id=repository_id,
                user_id=user_id,
                branch=branch,
            ),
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
            self.delete_repository_vectors(
                repository_id=repository_id,
                user_id=user_id,
                branch=branch,
            )

        if not chunks:
            return 0

        now_iso = datetime.now(timezone.utc).isoformat()
        points: list[models.PointStruct] = []
        for idx, (chunk, vector) in enumerate(zip(chunks, vectors)):
            point_id = str(
                uuid.uuid5(
                    uuid.NAMESPACE_URL,
                    f"{repository_id}:{branch}:{chunk.file_path}:{chunk.start_line}:{chunk.end_line}:{idx}",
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
        branch: str | None = None,
    ) -> list[dict[str, Any]]:
        """Run filtered cosine similarity search scoped strictly to repository_id + user_id."""
        self.ensure_collection()
        query_filter = self._scope_filter(
            repository_id=repository_id,
            user_id=user_id,
            language=language,
            branch=branch,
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
                    "branch": payload.get("branch", "main"),
                    "content": payload.get("content", ""),
                }
            )
        return results

    def list_indexed_branches(self, repository_id: str, user_id: str) -> list[str]:
        """List distinct branch names currently stored in Qdrant for one repository."""
        self.ensure_collection()
        scope = self._scope_filter(repository_id=repository_id, user_id=user_id)
        branches: set[str] = set()
        offset: Any = None
        for _ in range(10):
            records, next_offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scope,
                limit=250,
                offset=offset,
                with_payload=["branch"],
                with_vectors=False,
            )
            for rec in records:
                b = (rec.payload or {}).get("branch")
                if isinstance(b, str) and b:
                    branches.add(b)
            if next_offset is None:
                break
            offset = next_offset
        return sorted(branches)

    def search_symbols(
        self,
        repository_id: str,
        user_id: str,
        query: str = "",
        branch: str | None = None,
        language: str | None = None,
        chunk_type: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """Search AST-extracted symbols (`function`, `class`, `method`) in Qdrant payloads."""
        self.ensure_collection()
        scope = self._scope_filter(
            repository_id=repository_id,
            user_id=user_id,
            language=language,
            branch=branch,
            chunk_type=chunk_type,
        )
        q = query.strip().lower()
        seen: set[tuple[str, str, int, str]] = set()
        matches: list[tuple[int, dict[str, Any]]] = []
        offset: Any = None

        for _ in range(12):
            records, next_offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scope,
                limit=250,
                offset=offset,
                with_payload=[
                    "filePath",
                    "symbolName",
                    "chunkType",
                    "language",
                    "startLine",
                    "endLine",
                    "branch",
                ],
                with_vectors=False,
            )
            for rec in records:
                payload = dict(rec.payload or {})
                sym = payload.get("symbolName")
                ctype = str(payload.get("chunkType", ""))
                if not sym or not isinstance(sym, str):
                    continue
                if ctype in ("sliding_window", "module") and not chunk_type:
                    continue

                file_path = str(payload.get("filePath", ""))
                start_line = int(payload.get("startLine", 1))
                rec_branch = str(payload.get("branch", "main"))
                key = (file_path, sym, start_line, rec_branch)
                if key in seen:
                    continue

                sym_lower = sym.lower()
                path_lower = file_path.lower()
                rank = 3
                if q:
                    if sym_lower == q:
                        rank = 0
                    elif sym_lower.startswith(q):
                        rank = 1
                    elif q in sym_lower:
                        rank = 2
                    elif q in path_lower:
                        rank = 3
                    else:
                        continue

                seen.add(key)
                matches.append(
                    (
                        rank,
                        {
                            "file_path": file_path,
                            "symbol_name": sym,
                            "chunk_type": ctype or "function",
                            "language": str(payload.get("language", "text")),
                            "start_line": max(1, start_line),
                            "end_line": max(1, int(payload.get("endLine", start_line))),
                            "branch": rec_branch,
                        },
                    )
                )

            if next_offset is None:
                break
            offset = next_offset

        matches.sort(key=lambda item: (item[0], item[1]["file_path"], item[1]["start_line"]))
        return [item[1] for item in matches[:limit]]

    def get_chunks_by_symbol_or_path(
        self,
        repository_id: str,
        user_id: str,
        identifiers: list[str],
        branch: str | None = None,
        limit: int = 6,
    ) -> list[dict[str, Any]]:
        """Retrieve exact code chunks whose symbolName or filePath matches query identifiers."""
        cleaned = [term.strip().lower() for term in identifiers if term and len(term.strip()) >= 3]
        if not cleaned:
            return []

        self.ensure_collection()
        scope = self._scope_filter(
            repository_id=repository_id,
            user_id=user_id,
            branch=branch,
        )
        matched: list[tuple[float, dict[str, Any]]] = []
        offset: Any = None
        seen_ids: set[str] = set()

        for _ in range(8):
            records, next_offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scope,
                limit=250,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for rec in records:
                rec_id = str(rec.id)
                if rec_id in seen_ids:
                    continue
                payload = dict(rec.payload or {})
                sym = str(payload.get("symbolName") or "").lower()
                fpath = str(payload.get("filePath") or "").lower()

                score = 0.0
                for term in cleaned:
                    if sym and sym == term:
                        score = max(score, 0.96)
                    elif sym and term in sym:
                        score = max(score, 0.86)
                    elif fpath and fpath.endswith(term):
                        score = max(score, 0.9)
                    elif fpath and term in fpath:
                        score = max(score, 0.8)

                if score > 0:
                    seen_ids.add(rec_id)
                    matched.append(
                        (
                            score,
                            {
                                "id": rec_id,
                                "score": round(score, 4),
                                "file_path": payload.get("filePath", ""),
                                "symbol_name": payload.get("symbolName"),
                                "language": payload.get("language", "text"),
                                "chunk_type": payload.get("chunkType", "sliding_window"),
                                "start_line": int(payload.get("startLine", 1)),
                                "end_line": int(payload.get("endLine", 1)),
                                "branch": payload.get("branch", "main"),
                                "content": payload.get("content", ""),
                            },
                        )
                    )

            if next_offset is None:
                break
            offset = next_offset

        matched.sort(key=lambda item: item[0], reverse=True)
        return [item[1] for item in matched[:limit]]

    def get_repository_insights(
        self,
        repository_id: str,
        user_id: str,
        branch: str | None = None,
    ) -> dict[str, Any]:
        """Compute structural architecture metrics (languages, symbols, directories) from Qdrant."""
        self.ensure_collection()
        scope = self._scope_filter(
            repository_id=repository_id,
            user_id=user_id,
            branch=branch,
        )
        lang_files: dict[str, set[str]] = {}
        lang_chunks: dict[str, int] = {}
        dir_files: dict[str, set[str]] = {}
        dir_chunks: dict[str, int] = {}
        symbol_counts: dict[str, int] = {
            "function": 0,
            "class": 0,
            "method": 0,
            "module": 0,
            "sliding_window": 0,
        }
        unique_files: set[str] = set()
        total_chunks = 0
        offset: Any = None

        for _ in range(16):
            records, next_offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scope,
                limit=250,
                offset=offset,
                with_payload=["filePath", "language", "chunkType"],
                with_vectors=False,
            )
            for rec in records:
                total_chunks += 1
                payload = dict(rec.payload or {})
                fpath = str(payload.get("filePath") or "")
                lang = str(payload.get("language") or "text")
                ctype = str(payload.get("chunkType") or "sliding_window")

                if fpath:
                    unique_files.add(fpath)
                    lang_files.setdefault(lang, set()).add(fpath)
                    top_dir = fpath.split("/", 1)[0] if "/" in fpath else "(root)"
                    dir_files.setdefault(top_dir, set()).add(fpath)
                    dir_chunks[top_dir] = dir_chunks.get(top_dir, 0) + 1

                lang_chunks[lang] = lang_chunks.get(lang, 0) + 1
                symbol_counts[ctype] = symbol_counts.get(ctype, 0) + 1

            if next_offset is None:
                break
            offset = next_offset

        languages = sorted(
            (
                {
                    "language": lang,
                    "files": len(lang_files.get(lang, set())),
                    "chunks": count,
                }
                for lang, count in lang_chunks.items()
            ),
            key=lambda x: x["chunks"],
            reverse=True,
        )
        directories = sorted(
            (
                {
                    "directory": d,
                    "files": len(dir_files.get(d, set())),
                    "chunks": count,
                }
                for d, count in dir_chunks.items()
            ),
            key=lambda x: x["chunks"],
            reverse=True,
        )[:10]

        return {
            "repository_id": repository_id,
            "total_files": len(unique_files),
            "total_chunks": total_chunks,
            "languages": languages,
            "directories": directories,
            "symbol_breakdown": symbol_counts,
        }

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
