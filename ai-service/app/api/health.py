"""Health check endpoints for container orchestration and Express service probes."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.config import get_settings
from app.services.retrieval import get_vector_store

router = APIRouter(tags=["health"])


def _build_health_payload() -> dict[str, object]:
    settings = get_settings()
    store = get_vector_store(settings)
    qdrant_ok = store.health_check()
    return {
        "status": "ok" if qdrant_ok else "degraded",
        "service": "git-analyzer-ai-service",
        "qdrant_connected": qdrant_ok,
        "collection": settings.qdrant_collection_name,
        "embedding_provider": settings.embedding_provider,
        "embedding_model": settings.embedding_model,
        "llm_provider": settings.llm_provider,
        "llm_model": settings.llm_model,
    }


@router.get("/health")
def root_health() -> dict[str, object]:
    """Container health check endpoint."""
    return _build_health_payload()


@router.get("/api/v1/health")
def api_health() -> dict[str, object]:
    """Internal API v1 health check consumed by the Node.js Express backend."""
    return _build_health_payload()
