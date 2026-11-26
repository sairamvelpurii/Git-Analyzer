"""Internal Pull Request analysis endpoint (`POST /api/v1/analyze-pr`)."""

from __future__ import annotations

import logging
from fastapi import APIRouter, Depends, HTTPException, status

from app.core.security import verify_internal_secret
from app.models.pr import AnalyzePRRequest, AnalyzePRResponse
from app.services.llm_provider import LLMProviderError
from app.services.pr_analyzer import PRAnalyzer

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1",
    tags=["pr-review"],
    dependencies=[Depends(verify_internal_secret)],
)


@router.post("/analyze-pr", response_model=AnalyzePRResponse, status_code=status.HTTP_200_OK)
async def analyze_pull_request(payload: AnalyzePRRequest) -> AnalyzePRResponse:
    """Analyze Pull Request file patches enriched with Qdrant codebase context."""
    analyzer = PRAnalyzer()
    try:
        return await analyzer.analyze(payload)
    except LLMProviderError as exc:
        logger.warning("LLM provider unavailable during PR review: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("PR analysis failed for PR #%s", payload.pr_number)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"PR analysis failed: {exc}",
        ) from exc
