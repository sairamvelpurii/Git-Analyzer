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
