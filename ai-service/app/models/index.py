from pydantic import BaseModel, Field


class IndexFileItem(BaseModel):
    """Source file payload forwarded by the Express BullMQ indexing worker."""

    path: str = Field(..., min_length=1)
    language: str = Field(default="text", min_length=1)
    content: str = Field(..., min_length=1)


class IndexRequest(BaseModel):
    """Request body for POST /api/v1/index."""

    repository_id: str = Field(..., min_length=1)
    user_id: str = Field(..., min_length=1)
    commit_sha: str = Field(default="0" * 40, min_length=7)
    branch: str = Field(default="main", min_length=1)
    files: list[IndexFileItem] = Field(..., min_length=1)


class IndexResponse(BaseModel):
    """Summary returned after chunking, embedding, and upserting vectors into Qdrant."""

    repository_id: str
    files_processed: int = Field(..., ge=0)
    chunks_created: int = Field(..., ge=0)
    collection: str


class IncrementalIndexRequest(BaseModel):
    """Request body for POST /api/v1/index/incremental (push webhook delta sync)."""

    repository_id: str = Field(..., min_length=1)
    user_id: str = Field(..., min_length=1)
    commit_sha: str = Field(default="0" * 40, min_length=7)
    branch: str = Field(default="main", min_length=1)
    modified_files: list[IndexFileItem] = Field(default_factory=list)
    removed_paths: list[str] = Field(default_factory=list)


class IncrementalIndexResponse(BaseModel):
    """Summary returned after incrementally updating changed/deleted repository vectors."""

    repository_id: str
    files_updated: int = Field(..., ge=0)
    files_removed: int = Field(..., ge=0)
    chunks_upserted: int = Field(..., ge=0)
    total_chunks: int = Field(..., ge=0)
    collection: str


class SymbolItem(BaseModel):
    """AST or brace-derived symbol location extracted during repository indexing."""

    file_path: str
    symbol_name: str
    chunk_type: str
    language: str
    start_line: int = Field(..., ge=1)
    end_line: int = Field(..., ge=1)
    branch: str = Field(default="main")


class SymbolSearchResponse(BaseModel):
    """Response returned by GET /api/v1/symbols."""

    repository_id: str
    query: str = ""
    total: int = Field(..., ge=0)
    symbols: list[SymbolItem]


class LanguageBreakdownItem(BaseModel):
    language: str
    files: int = Field(..., ge=0)
    chunks: int = Field(..., ge=0)


class DirectoryBreakdownItem(BaseModel):
    directory: str
    files: int = Field(..., ge=0)
    chunks: int = Field(..., ge=0)


class RepositoryInsightsResponse(BaseModel):
    """Structural codebase metrics computed from Qdrant chunk & symbol payloads."""

    repository_id: str
    total_files: int = Field(..., ge=0)
    total_chunks: int = Field(..., ge=0)
    languages: list[LanguageBreakdownItem]
    directories: list[DirectoryBreakdownItem]
    symbol_breakdown: dict[str, int]
