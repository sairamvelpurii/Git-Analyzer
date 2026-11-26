"""FastAPI entry point for the Git-Analyzer Python AI Service."""

from __future__ import annotations

import logging
from fastapi import FastAPI

from app.api.health import router as health_router
from app.api.index import router as index_router
from app.api.pr_review import router as pr_review_router
from app.api.query import router as query_router
from app.core.config import get_settings

settings = get_settings()
logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)


def create_app() -> FastAPI:
    """Construct the FastAPI application with internal AI routes."""
    application = FastAPI(
        title="Git-Analyzer AI Service",
        version="0.1.0",
        description="Code chunking, embeddings, Qdrant RAG retrieval, and PR review engine.",
    )
    application.include_router(health_router)
    application.include_router(index_router)
    application.include_router(query_router)
    application.include_router(pr_review_router)
    return application


app = create_app()
