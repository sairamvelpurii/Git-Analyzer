from typing import Literal
from pydantic import BaseModel, Field

SeverityLevel = Literal["critical", "high", "medium", "low"]
FindingCategory = Literal[
    "security", "bug", "performance", "maintainability", "testing", "style"
]
RiskLevel = Literal["low", "medium", "high", "critical"]


class PRChangedFile(BaseModel):
    """Single modified/added file and unified diff patch from GitHub Pull Request."""

    filename: str = Field(..., min_length=1)
    status: Literal["added", "modified", "removed", "renamed"] = "modified"
    additions: int = Field(default=0, ge=0)
    deletions: int = Field(default=0, ge=0)
    patch: str | None = None


class AnalyzePRRequest(BaseModel):
    """Request body for POST /api/v1/analyze-pr."""

    repository_id: str = Field(..., min_length=1)
    user_id: str = Field(..., min_length=1)
    pr_number: int = Field(..., ge=1)
    title: str = Field(..., min_length=1)
    description: str = Field(default="")
    files: list[PRChangedFile] = Field(..., min_length=1)
    llm_provider: Literal["ollama", "groq", "openrouter", "mock"] | None = None
    llm_model: str | None = None


class PRFinding(BaseModel):
    """Individual potential finding identified during PR review."""

    severity: SeverityLevel
    category: FindingCategory
    file: str = Field(..., min_length=1)
    line: int = Field(default=1, ge=1)
    end_line: int | None = Field(default=None, ge=1)
    title: str = Field(..., min_length=1)
    description: str = Field(..., min_length=1)
    suggestion: str = Field(default="")
    confidence: float = Field(default=0.75, ge=0.0, le=1.0)


class AnalyzePRResponse(BaseModel):
    """Structured PR analysis output validated before MongoDB persistence."""

    summary: str
    overall_risk: RiskLevel = "low"
    findings: list[PRFinding] = Field(default_factory=list)
    model: str
    latency_ms: int = Field(..., ge=0)
