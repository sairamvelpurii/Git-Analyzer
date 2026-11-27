"""Internal RAG Q&A FastAPI endpoints (`POST /api/v1/query` and `/query/stream`)."""

from __future__ import annotations

import json
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse

from app.core.security import verify_internal_secret
from app.models.query import QueryRequest, QueryResponse
from app.services.llm_provider import LLMProviderError
from app.services.rag_pipeline import RagPipeline

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1",
    tags=["rag-query"],
    dependencies=[Depends(verify_internal_secret)],
)


@router.post("/query", response_model=QueryResponse, status_code=status.HTTP_200_OK)
async def query_repository(payload: QueryRequest) -> QueryResponse:
    """Retrieve relevant repository code chunks from Qdrant and generate grounded answer."""
    pipeline = RagPipeline()
    try:
        return await pipeline.answer(payload)
    except LLMProviderError as exc:
        logger.warning("LLM provider error during RAG query: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        logger.exception("Unexpected error during RAG query for repo %s", payload.repository_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"RAG query failed: {exc}",
        ) from exc


@router.post("/query/stream")
async def stream_query_repository(payload: QueryRequest) -> StreamingResponse:
    """Server-Sent Events endpoint streaming LLM answer tokens and final citations."""
    pipeline = RagPipeline()

    async def event_stream():
        try:
            async for item in pipeline.stream_answer(payload):
                event_name = item.get("event", "token")
                yield f"event: {event_name}\ndata: {json.dumps(item)}\n\n"
        except LLMProviderError as exc:
            yield f"event: error\ndata: {json.dumps({'detail': str(exc)})}\n\n"
        except Exception as exc:
            logger.exception("Unexpected error during streaming RAG query for repo %s", payload.repository_id)
            yield f"event: error\ndata: {json.dumps({'detail': f'RAG streaming failed: {exc}'})}\n\n"

    return StreamingResponse(event_stream(), media_type="text/event-stream")
