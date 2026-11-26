from typing import Literal
from pydantic import BaseModel, Field

ChunkType = Literal["function", "class", "method", "module_block", "sliding_window"]


class CodeChunk(BaseModel):
    """Represents one syntactically meaningful slice of source code."""

    file_path: str = Field(..., min_length=1)
    language: str = Field(..., min_length=1)
    chunk_type: ChunkType
    symbol_name: str | None = None
    start_line: int = Field(..., ge=1)
    end_line: int = Field(..., ge=1)
    content: str = Field(..., min_length=1)
