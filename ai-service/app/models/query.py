from typing import Literal
from pydantic import BaseModel, Field


class ChatHistoryMessage(BaseModel):
    """Prior conversation turn passed to preserve multi-turn follow-up context."""

    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=16000)


class QueryRequest(BaseModel):
    """Request body for POST /api/v1/query."""

    repository_id: str = Field(..., min_length=1)
    user_id: str = Field(..., min_length=1)
    repository_name: str = Field(default="repository")
    question: str = Field(..., min_length=1, max_length=2000)
    top_k: int = Field(default=6, ge=1, le=20)
    branch: str | None = Field(default=None)
    rag_mode: Literal["standard", "agentic"] = Field(default="agentic")
    history: list[ChatHistoryMessage] = Field(default_factory=list)
    llm_provider: Literal["ollama", "groq", "openrouter", "mock"] | None = None
    llm_model: str | None = None


class CitationItem(BaseModel):
    """Verified source code citation pointing directly to retrieved Qdrant chunks."""

    file_path: str
    symbol_name: str | None = None
    start_line: int = Field(..., ge=1)
    end_line: int = Field(..., ge=1)
    score: float = Field(..., ge=0.0, le=1.0)
    branch: str | None = None
    snippet: str


class QueryResponse(BaseModel):
    """Grounded RAG answer returned to Express and persisted in MongoDB messages."""

    answer: str
    citations: list[CitationItem]
    provider: str
    model: str
    latency_ms: int = Field(..., ge=0)
    agent_trace: list[str] = Field(default_factory=list)
